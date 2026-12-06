package io.puth;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Map;

/** What the instance says about the contexts of tests. */
final class Instance {
    private Instance() {
    }

    /** What the instance lists for a context, also after it was destroyed. */
    static Map<String, Object> listed(String id) throws Exception {
        HttpResponse<String> response = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build().send(
                HttpRequest.newBuilder(URI.create(BaseTest.instance().replaceAll("/+$", "") + "/contexts")).build(),
                HttpResponse.BodyHandlers.ofString());
        List<Map<String, Object>> contexts = new ObjectMapper().readValue(response.body(), new TypeReference<>() {});

        return contexts.stream().filter(context -> id.equals(context.get("id"))).findFirst().orElseThrow();
    }
}
