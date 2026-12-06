package io.puth.client.portal;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The response to a request of a browser.
 */
public final class PortalResponse {
    private final int status;
    private final Map<String, List<String>> headers = new LinkedHashMap<>();
    private final byte[] body;
    private final String failureReason;
    private final String failureMessage;

    private PortalResponse(int status, byte[] body, String failureReason, String failureMessage) {
        this.status = status;
        this.body = body == null ? new byte[0] : body;
        this.failureReason = failureReason;
        this.failureMessage = failureMessage;
    }

    public static PortalResponse of(int status, Map<String, List<String>> headers, byte[] body) {
        PortalResponse response = new PortalResponse(status, body, null, null);
        headers.forEach((name, values) -> {
            // The pseudo headers of HTTP/2, like ":status".
            if (name != null && !name.startsWith(":")) {
                response.headers.put(name, new ArrayList<>(values));
            }
        });

        return response;
    }

    public static PortalResponse of(int status, String contentType, String body) {
        return new PortalResponse(status, body.getBytes(StandardCharsets.UTF_8), null, null).header("Content-Type", contentType);
    }

    public static PortalResponse html(String body) {
        return of(200, "text/html; charset=utf-8", body);
    }

    public static PortalResponse text(String body) {
        return of(200, "text/plain; charset=utf-8", body);
    }

    public static PortalResponse status(int status) {
        return new PortalResponse(status, null, null, null);
    }

    public static PortalResponse redirect(String location) {
        return status(303).header("Location", location);
    }

    /**
     * No response: the request fails in the browser like one that never reached a server. The reason is one of
     * Chrome's, like Failed, TimedOut or ConnectionRefused.
     */
    public static PortalResponse failure(String reason, String message) {
        return new PortalResponse(0, null, reason, message);
    }

    /** Adds a header. A header that is set several times, like Set-Cookie, is sent as often. */
    public PortalResponse header(String name, String value) {
        headers.computeIfAbsent(name, key -> new ArrayList<>()).add(value);

        return this;
    }

    public int status() {
        return status;
    }

    public Map<String, List<String>> headers() {
        return headers;
    }

    public byte[] body() {
        return body;
    }

    public boolean isFailure() {
        return failureReason != null;
    }

    public String failureReason() {
        return failureReason;
    }

    public String failureMessage() {
        return failureMessage;
    }
}
