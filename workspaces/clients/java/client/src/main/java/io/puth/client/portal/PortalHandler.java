package io.puth.client.portal;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Locale;
import java.util.function.Supplier;

/**
 * Answers a request of a browser inside the test. The rules of the portal are in {@code io.puth.client.Portal}.
 */
@FunctionalInterface
public interface PortalHandler {
    PortalResponse handle(PortalRequest request) throws Exception;

    /**
     * Sends every request to a server that the test started, like one on a random port. A server that cannot be
     * reached fails the request in the browser.
     */
    static PortalHandler forward(Supplier<URI> server) {
        HttpClient http = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(5))
                .build();

        return request -> {
            String base = server.get().toString().replaceAll("/+$", "");
            String query = request.query() == null ? "" : "?" + request.query();

            HttpRequest.Builder forwarded = HttpRequest.newBuilder(URI.create(base + request.path() + query))
                    .timeout(Duration.ofSeconds(30))
                    .method(request.method(), request.body().length == 0
                            ? HttpRequest.BodyPublishers.noBody()
                            : HttpRequest.BodyPublishers.ofByteArray(request.body()));
            request.headers().forEach((name, values) -> {
                // What the HTTP client sets itself.
                String lower = name.toLowerCase(Locale.ROOT);
                if (lower.equals("host") || lower.equals("content-length") || lower.equals("connection") || lower.equals("upgrade")) {
                    return;
                }
                values.forEach(value -> forwarded.header(name, value));
            });

            try {
                HttpResponse<byte[]> response = http.send(forwarded.build(), HttpResponse.BodyHandlers.ofByteArray());

                return PortalResponse.of(response.statusCode(), response.headers().map(), response.body());
            } catch (java.net.http.HttpTimeoutException e) {
                return PortalResponse.failure("TimedOut", String.valueOf(e.getMessage()));
            } catch (java.net.ConnectException e) {
                return PortalResponse.failure("ConnectionRefused", String.valueOf(e.getMessage()));
            } catch (java.net.UnknownHostException e) {
                return PortalResponse.failure("NameNotResolved", String.valueOf(e.getMessage()));
            }
        };
    }

    /** Sends every request to the server at the URL. */
    static PortalHandler forward(URI server) {
        return forward(() -> server);
    }
}
