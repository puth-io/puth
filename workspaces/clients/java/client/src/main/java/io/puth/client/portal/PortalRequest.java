package io.puth.client.portal;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * A request of a browser to the URL of the portal.
 */
public final class PortalRequest {
    private final String browserId;
    private final String method;
    private final String url;
    private final Map<String, List<String>> headers;
    private final byte[] body;

    public PortalRequest(String browserId, String method, String url, Map<String, List<String>> headers, byte[] body) {
        this.browserId = browserId;
        this.method = method.toUpperCase(Locale.ROOT);
        this.url = url;
        this.headers = headers;
        this.body = body;
    }

    /** The id of the browser that sent the request, which is the {@code getId()} of the Browser. */
    public String browserId() {
        return browserId;
    }

    public String method() {
        return method;
    }

    /** The absolute URL, as the browser sent it. */
    public String url() {
        return url;
    }

    /** The path as the browser sent it, not decoded. It is "/" for the URL of the portal itself. */
    public String path() {
        String rest = afterAuthority();
        int end = rest.indexOf('?');
        String path = end < 0 ? rest : rest.substring(0, end);

        return path.isEmpty() ? "/" : path;
    }

    /** The query as the browser sent it, not decoded and without the "?", or null. */
    public String query() {
        String rest = afterAuthority();
        int start = rest.indexOf('?');

        return start < 0 ? null : rest.substring(start + 1);
    }

    /** The headers, by their name as the browser sent it. */
    public Map<String, List<String>> headers() {
        return headers;
    }

    /** The first value of a header, whatever the case of its name, or null. */
    public String header(String name) {
        for (Map.Entry<String, List<String>> header : headers.entrySet()) {
            if (header.getKey().equalsIgnoreCase(name) && !header.getValue().isEmpty()) {
                return header.getValue().get(0);
            }
        }

        return null;
    }

    public byte[] body() {
        return body;
    }

    public String bodyAsString() {
        return new String(body, StandardCharsets.UTF_8);
    }

    // Read by hand, because a browser sends characters in a URL that java.net.URI refuses, like braces.
    private String afterAuthority() {
        int scheme = url.indexOf("://");
        int start = url.indexOf('/', scheme < 0 ? 0 : scheme + 3);
        int fragment = url.indexOf('#');
        String withoutFragment = fragment < 0 ? url : url.substring(0, fragment);
        if (start < 0 || start > withoutFragment.length()) {
            int query = withoutFragment.indexOf('?');

            return query < 0 ? "" : withoutFragment.substring(query);
        }

        return withoutFragment.substring(start);
    }

    @Override
    public String toString() {
        return method + " " + url;
    }
}
