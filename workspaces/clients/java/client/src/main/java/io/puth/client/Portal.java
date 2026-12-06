package io.puth.client;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.puth.client.portal.PortalHandler;
import io.puth.client.portal.PortalRequest;
import io.puth.client.portal.PortalResponse;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * The portal lets the test answer the requests of its browsers, so the application under test needs no server and
 * shares its state with the test.
 *
 * Rules:
 * - The instance sends every request of a browser to the URL of the portal over one socket, as it happens, and
 *   takes the responses in any order. The thread of the socket only moves the requests into a queue. It never runs
 *   a handler.
 * - By default a handler runs on the thread of the test: every call of the client waits for the instance in a loop
 *   that also answers what is queued (Context.send). So a handler runs one at a time and only while the test is
 *   inside a call on a browser, and the test and its handlers never run at once. What is bound to the thread of
 *   the test, like its transaction and its security context, is the one of the handler too, and an exception of a
 *   handler is one of the call.
 * - With concurrent() every request is answered on a thread of its own, at any time. An exception of a handler
 *   fails the request in the browser, and the end of the session throws the first one.
 * - The URL belongs to the session of the test, the handler to the browser. A request is routed by the id of the
 *   browser that the instance names on it, which is also the one of the tabs and frames of that browser.
 * - A request that the browser gave up on before its handler ran is dropped, and so is the response of one that
 *   it gave up on meanwhile.
 *
 * Messages are JSON text frames, see workspaces/puth/src/utils/PortalSocket.ts:
 *
 *   server -> client  { type: 'ready' }
 *   server -> client  { type: 'request', request }
 *   server -> client  { type: 'cancel', psuri }
 *   client -> server  { type: 'response', response }
 */
final class Portal implements WebSocket.Listener {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    // Wakes a call that waits for the queue once the instance answered it.
    static final Object WAKE = new Object();

    private static final class Queued {
        final String psuri;
        final PortalRequest request;

        Queued(String psuri, PortalRequest request) {
            this.psuri = psuri;
            this.request = request;
        }
    }

    final String url;
    final boolean concurrent;
    /** The exceptions of handlers that ran with concurrent(). */
    final List<Throwable> errors = Collections.synchronizedList(new ArrayList<>());

    private final LinkedBlockingQueue<Object> queue = new LinkedBlockingQueue<>();
    private final Map<String, PortalHandler> handlers = new ConcurrentHashMap<>();
    private final Set<String> pending = ConcurrentHashMap.newKeySet();
    private final CompletableFuture<Void> ready = new CompletableFuture<>();
    private final StringBuilder partial = new StringBuilder();
    private final Object sending = new Object();
    private final ExecutorService executor;
    private WebSocket socket;

    private Portal(String url, boolean concurrent) {
        this.url = url;
        this.concurrent = concurrent;
        this.executor = concurrent ? Executors.newCachedThreadPool(runnable -> {
            Thread thread = new Thread(runnable, "puth-portal");
            thread.setDaemon(true);
            return thread;
        }) : null;
    }

    static Portal connect(HttpClient client, String instance, String contextId, String url, boolean concurrent) {
        Portal portal = new Portal(url, concurrent);
        String address = "ws" + instance.substring("http".length()) + "/portal/socket?context="
                + URLEncoder.encode(contextId, StandardCharsets.UTF_8);

        try {
            portal.socket = client.newWebSocketBuilder().buildAsync(URI.create(address), portal).get(10, TimeUnit.SECONDS);
            // The instance sends its requests here from its first message on.
            portal.ready.get(10, TimeUnit.SECONDS);
        } catch (Exception e) {
            if (e instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            throw new PuthException("The portal socket could not be connected to " + address + ".", e);
        }

        return portal;
    }

    void handle(String browserId, PortalHandler handler) {
        handlers.put(browserId, handler);
    }

    /** Called when the instance answered a call, so that the call stops waiting for requests. */
    void wake() {
        queue.add(WAKE);
    }

    /**
     * Answers the next queued request on the calling thread, or waits a moment for one. Returns once a request was
     * answered, the call was woken or the moment passed.
     */
    void answerNext() throws InterruptedException {
        Object next = queue.poll(50, TimeUnit.MILLISECONDS);
        if (next instanceof Queued) {
            answer((Queued) next);
        }
    }

    /** Stops answering: closes the socket and waits for the handlers that still run. */
    void close() {
        pending.clear();
        queue.clear();
        if (socket != null) {
            try {
                socket.sendClose(WebSocket.NORMAL_CLOSURE, "").get(2, TimeUnit.SECONDS);
            } catch (Exception ignored) {
                // The instance closed it already.
            }
            socket.abort();
        }
        if (executor != null) {
            executor.shutdown();
            try {
                executor.awaitTermination(30, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
    }

    @Override
    public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
        partial.append(data);
        if (last) {
            String message = partial.toString();
            partial.setLength(0);
            try {
                receive(message);
            } catch (Exception ignored) {
                // A message that is not understood is not for this client.
            }
        }
        webSocket.request(1);

        return null;
    }

    @Override
    public void onError(WebSocket webSocket, Throwable error) {
        ready.completeExceptionally(error);
    }

    @Override
    public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
        ready.completeExceptionally(new IllegalStateException("The portal socket was closed by the instance."));

        return null;
    }

    @SuppressWarnings("unchecked")
    private void receive(String data) throws Exception {
        Map<String, Object> message = MAPPER.readValue(data, new TypeReference<>() {});
        Object type = message.get("type");

        if ("ready".equals(type)) {
            ready.complete(null);
        } else if ("request".equals(type) && message.get("request") instanceof Map) {
            Map<String, Object> request = (Map<String, Object>) message.get("request");
            String psuri = String.valueOf(request.get("psuri"));
            Object data64 = request.get("data");
            String url = String.valueOf(request.get("url"));
            Map<String, List<String>> headers = headers(request.get("headers"));
            // As a server receives it. The instance leaves the host out, which is the one of the URL.
            if (headers.keySet().stream().noneMatch(name -> name.equalsIgnoreCase("host")) && url.contains("://")) {
                String authority = url.substring(url.indexOf("://") + 3).split("[/?#]", 2)[0];
                headers.put("Host", List.of(authority));
            }
            Queued queued = new Queued(psuri, new PortalRequest(
                    request.get("browser") == null ? null : String.valueOf(request.get("browser")),
                    String.valueOf(request.getOrDefault("method", "GET")),
                    url,
                    headers,
                    data64 == null || String.valueOf(data64).isEmpty() ? new byte[0] : Base64.getDecoder().decode(String.valueOf(data64))));

            pending.add(psuri);
            if (concurrent) {
                executor.execute(() -> answer(queued));
            } else {
                queue.add(queued);
            }
        } else if ("cancel".equals(type)) {
            // The browser gave up on the request, so its response would go nowhere.
            pending.remove(String.valueOf(message.get("psuri")));
        }
    }

    private void answer(Queued queued) {
        if (!pending.contains(queued.psuri)) {
            return;
        }

        PortalHandler handler = queued.request.browserId() == null ? null : handlers.get(queued.request.browserId());
        Throwable thrown = null;
        PortalResponse response;
        try {
            response = handler == null
                    ? PortalResponse.failure("Failed", "No handler answers the browser [" + queued.request.browserId() + "] of this request.")
                    : handler.handle(queued.request);
            if (response == null) {
                throw new IllegalStateException("The portal handler returned null for " + queued.request + ".");
            }
        } catch (Throwable t) {
            thrown = t;
            response = PortalResponse.failure("Failed", "The portal handler threw: " + t);
        }

        if (pending.remove(queued.psuri)) {
            send(queued.psuri, response);
        }
        if (thrown == null) {
            return;
        }
        if (concurrent) {
            errors.add(thrown);
        } else if (thrown instanceof RuntimeException) {
            throw (RuntimeException) thrown;
        } else if (thrown instanceof Error) {
            throw (Error) thrown;
        } else {
            throw new PuthException("The portal handler threw while it answered " + queued.request + ": " + thrown, thrown);
        }
    }

    private void send(String psuri, PortalResponse response) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", "PortalResponse");
        body.put("psuri", psuri);
        if (response.isFailure()) {
            body.put("error", Map.of("reason", response.failureReason(), "message", String.valueOf(response.failureMessage())));
        } else {
            body.put("status", response.status());
            body.put("headers", response.headers());
            body.put("body", Base64.getEncoder().encodeToString(response.body()));
        }

        try {
            String message = MAPPER.writeValueAsString(Map.of("type", "response", "response", body));
            // The socket takes one message at a time.
            synchronized (sending) {
                socket.sendText(message, true).get(30, TimeUnit.SECONDS);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (Exception ignored) {
            // A socket that closed has failed the request in the browser already.
        }
    }

    private static Map<String, List<String>> headers(Object raw) {
        Map<String, List<String>> headers = new LinkedHashMap<>();
        if (raw instanceof Map<?, ?>) {
            ((Map<?, ?>) raw).forEach((name, value) -> {
                if (name == null || value == null) {
                    return;
                }
                List<String> values = new ArrayList<>();
                if (value instanceof List<?>) {
                    ((List<?>) value).forEach(single -> values.add(String.valueOf(single)));
                } else {
                    values.add(String.valueOf(value));
                }
                headers.put(String.valueOf(name), values);
            });
        }

        return headers;
    }
}
