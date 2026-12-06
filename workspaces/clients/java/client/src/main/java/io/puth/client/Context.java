package io.puth.client;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.logging.Logger;

/**
 * A context on a Puth instance, which the browsers of a test belong to. A test usually has it through a
 * {@link Session}, which also ends it.
 */
public class Context extends io.puth.client.remote.Context {
    private static final Logger logger = Logger.getLogger(Context.class.getName());
    private static final ObjectMapper objectMapper = new ObjectMapper();

    private final String baseUrl;
    private final HttpClient client;
    private final boolean debug;
    private final AtomicInteger assertionCount = new AtomicInteger();
    // Set by the session of the context. Null without a portal, and once the session ends.
    volatile Portal portal;

    /**
     * Creates a context on the Puth instance at the given URL.
     */
    public static Context create(String baseUrl) {
        return create(baseUrl, Map.of());
    }

    /**
     * Creates a context on the Puth instance at the given URL.
     */
    public static Context create(String baseUrl, Map<String, Object> options) {
        return new Context(baseUrl, options);
    }

    public Context(String baseUrl, Map<String, Object> options) {
        super(null, null, null, null, null);
        this.baseUrl = baseUrl.replaceAll("/+$", "");
        this.debug = Boolean.TRUE.equals(options.get("debug"));
        this.client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        this.context = this;

        Map<String, Object> created = json(request("POST", "/context", options), "The context could not be created");
        this.id = (String) created.get("id");
        this.type = (String) created.get("type");
        this.represents = (String) created.get("represents");
    }

    /**
     * Returns how many assertions passed on the server for this context. JUnit has no assertion count of its own;
     * {@link io.puth.client.junit.PuthExtension} reports this as the "puth.assertions" report entry.
     */
    public int getAssertionCount() {
        return assertionCount.get();
    }

    void addToAssertionCount(int count) {
        assertionCount.addAndGet(count);
    }

    /** The capabilities of the instance, as its /health names them. */
    @SuppressWarnings("unchecked")
    List<String> capabilities() {
        Object capabilities = json(request("GET", "/health", null), "The health of the instance could not be read").get("capabilities");

        return capabilities instanceof List ? (List<String>) capabilities : List.of();
    }

    /** Calls a function of an object on the instance. */
    Object call(RemoteObject on, String function, Object[] parameters) {
        List<Object> serialized = new ArrayList<>();
        for (Object parameter : parameters) {
            serialized.add(parameter instanceof RemoteObject ? ((RemoteObject) parameter).serialize() : parameter);
        }

        // A path that a browser visits belongs to the application behind the portal.
        Portal portal = this.portal;
        if (portal != null && "Browser".equals(on.getRepresents()) && "visit".equals(function)
                && !serialized.isEmpty() && serialized.get(0) instanceof String && ((String) serialized.get(0)).startsWith("/")) {
            serialized.set(0, portal.url + serialized.get(0));
        }

        Map<String, Object> packet = new HashMap<>();
        packet.put("context", serialize());
        packet.put("type", on.getType());
        packet.put("id", on.getId());
        packet.put("function", function);
        packet.put("parameters", serialized);

        String step = label(function, parameters);
        if (debug) {
            logger.info("[" + on.getRepresents() + "] call: " + step);
        }

        return on.parse(request("PATCH", "/context/call", packet), step);
    }

    Object get(RemoteObject on, String property) {
        Map<String, Object> packet = new HashMap<>();
        packet.put("context", serialize());
        packet.put("type", on.getType());
        packet.put("id", on.getId());
        packet.put("property", property);

        return on.parse(request("PATCH", "/context/get", packet), on.getRepresents() + "." + property);
    }

    /**
     * Sends a request to the instance. While the instance works on it, the portal answers the requests of the
     * browser on the thread that called, see Portal.
     */
    private HttpResponse<byte[]> request(String method, String path, Object body) {
        HttpRequest request;
        try {
            HttpRequest.Builder builder = HttpRequest.newBuilder(new URI(baseUrl + path)).header("Content-Type", "application/json");
            request = (body == null
                    ? builder.GET()
                    : builder.method(method, HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))).build();
        } catch (Exception e) {
            throw new PuthException("The call can't be sent to " + baseUrl + path + ": " + e.getMessage(), e);
        }

        Portal portal = this.portal;
        try {
            if (portal == null || portal.concurrent) {
                return client.send(request, HttpResponse.BodyHandlers.ofByteArray());
            }

            CompletableFuture<HttpResponse<byte[]>> response = client.sendAsync(request, HttpResponse.BodyHandlers.ofByteArray());
            response.whenComplete((result, error) -> portal.wake());
            while (!response.isDone()) {
                portal.answerNext();
            }

            return response.get();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new PuthException("The call was interrupted.", e);
        } catch (ExecutionException | java.io.IOException e) {
            throw new PuthException("Could not reach the Puth instance at " + baseUrl + ".", e instanceof ExecutionException ? e.getCause() : e);
        }
    }

    private Map<String, Object> json(HttpResponse<byte[]> response, String otherwise) {
        if (response.statusCode() != 200) {
            throw new PuthException(otherwise + ": the Puth instance answered " + response.statusCode() + " " + new String(response.body()).trim());
        }
        try {
            return objectMapper.readValue(response.body(), new TypeReference<>() {});
        } catch (Exception e) {
            throw new PuthException(otherwise + ": the Puth instance answered with something that is not understood.", e);
        }
    }

    // A call as the test wrote it, with long parameters like HTML cut off.
    static String label(String function, Object[] parameters) {
        List<String> shown = new ArrayList<>();
        for (Object parameter : parameters) {
            String encoded;
            try {
                encoded = objectMapper.writeValueAsString(parameter instanceof RemoteObject ? parameter.toString() : parameter);
            } catch (Exception e) {
                encoded = String.valueOf(parameter);
            }
            shown.add(encoded.length() > 80 ? encoded.substring(0, 80) + "…" : encoded);
        }
        // Parameters that were left out are sent as their defaults, which the test did not write.
        while (!shown.isEmpty() && (shown.get(shown.size() - 1).equals("null") || shown.get(shown.size() - 1).equals("{}"))) {
            shown.remove(shown.size() - 1);
        }

        return function + "(" + String.join(", ", shown) + ")";
    }

    public boolean isDebug() {
        return debug;
    }

    public String getBaseUrl() {
        return baseUrl;
    }

    HttpClient client() {
        return client;
    }
}
