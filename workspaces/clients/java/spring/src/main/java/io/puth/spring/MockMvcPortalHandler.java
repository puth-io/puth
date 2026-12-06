package io.puth.spring;

import io.puth.client.portal.PortalHandler;
import io.puth.client.portal.PortalRequest;
import io.puth.client.portal.PortalResponse;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Answers the requests of a browser with MockMvc, so the application needs no server.
 *
 * An exception that the application did not handle is answered with a 500 and its stack trace, as a server would,
 * because MockMvc throws it instead. An Error, like a failed assertion of a mock, is thrown on.
 */
public final class MockMvcPortalHandler implements PortalHandler {
    private final MockMvc mockMvc;

    public MockMvcPortalHandler(MockMvc mockMvc) {
        this.mockMvc = mockMvc;
    }

    @Override
    public PortalResponse handle(PortalRequest request) {
        // A URI, not a URI template, so braces in paths are passed as they are. Query parameters are decoded like
        // a servlet container does, where "+" is a space.
        MockHttpServletRequestBuilder builder = MockMvcRequestBuilders.request(HttpMethod.valueOf(request.method()), URI.create(encoded(request.path())));
        queryParameters(request.query()).forEach(parameter -> builder.queryParam(parameter.getKey(), parameter.getValue()));
        request.headers().forEach((name, values) -> {
            if (!name.equalsIgnoreCase("content-length")) {
                values.forEach(value -> builder.header(name, value));
            }
        });
        if (request.body().length > 0) {
            builder.content(request.body());
        }

        MockHttpServletResponse response;
        try {
            response = mockMvc.perform(builder).andReturn().getResponse();
        } catch (Exception e) {
            StringWriter trace = new StringWriter();
            e.printStackTrace(new PrintWriter(trace));

            return PortalResponse.of(500, "text/plain; charset=utf-8", trace.toString());
        }

        Map<String, List<String>> headers = new LinkedHashMap<>();
        for (String name : response.getHeaderNames()) {
            headers.put(name, new ArrayList<>(response.getHeaders(name)));
        }

        return PortalResponse.of(response.getStatus(), headers, response.getContentAsByteArray());
    }

    // What java.net.URI refuses in a path that a browser sent.
    private static String encoded(String path) {
        StringBuilder encoded = new StringBuilder();
        for (char character : path.toCharArray()) {
            if ("{}|\\^`\"<> ".indexOf(character) >= 0) {
                encoded.append('%').append(Integer.toHexString(character).toUpperCase());
            } else {
                encoded.append(character);
            }
        }

        return encoded.toString();
    }

    static List<Map.Entry<String, String>> queryParameters(String rawQuery) {
        List<Map.Entry<String, String>> parameters = new ArrayList<>();
        if (rawQuery == null || rawQuery.isEmpty()) {
            return parameters;
        }
        for (String pair : rawQuery.split("&")) {
            if (pair.isEmpty()) {
                continue;
            }
            int separator = pair.indexOf('=');
            String name = separator < 0 ? pair : pair.substring(0, separator);
            String value = separator < 0 ? "" : pair.substring(separator + 1);
            parameters.add(Map.entry(decoded(name), decoded(value)));
        }

        return parameters;
    }

    private static String decoded(String value) {
        try {
            return URLDecoder.decode(value, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
            // A lone "%", which a container passes on as it is.
            return value;
        }
    }
}
