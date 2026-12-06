package io.puth.spring;

import io.puth.client.portal.PortalRequest;
import io.puth.client.portal.PortalResponse;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MockMvcPortalHandlerTest {
    private final MockMvcPortalHandler handler = new MockMvcPortalHandler(MockMvcBuilders.standaloneSetup(new EchoController()).build());

    @Test
    void passes_the_body_and_the_query_to_mock_mvc() {
        PortalResponse response = handler.handle(request("POST", "/echo?x=1", "hello"));

        assertEquals(200, response.status());
        assertEquals("1 hello", body(response));
    }

    @Test
    void decodes_query_parameters_like_a_servlet_container() {
        assertEquals("browser tests a&b", body(handler.handle(request("GET", "/search?q=browser+tests&tag=a%26b", ""))));
    }

    @Test
    void serves_the_url_of_the_portal_itself_as_the_root_path() {
        assertEquals("home", body(handler.handle(request("GET", "", ""))));
    }

    @Test
    void passes_characters_that_a_uri_refuses() {
        assertEquals("{braces}", body(handler.handle(request("GET", "/named/{braces}", ""))));
    }

    @Test
    void answers_an_exception_of_the_application_like_a_server() {
        PortalResponse response = handler.handle(request("GET", "/broken", ""));

        assertEquals(500, response.status());
        assertTrue(body(response).contains("the controller is broken"), body(response));
    }

    private static PortalRequest request(String method, String path, String body) {
        return new PortalRequest("browser", method, "http://localhost" + path,
                Map.of("Content-Type", List.of("text/plain")), body.getBytes(StandardCharsets.UTF_8));
    }

    private static String body(PortalResponse response) {
        return new String(response.body(), StandardCharsets.UTF_8);
    }

    @RestController
    static class EchoController {
        @GetMapping("/")
        String home() {
            return "home";
        }

        @GetMapping("/search")
        String search(@RequestParam("q") String query, @RequestParam("tag") String tag) {
            return query + " " + tag;
        }

        @GetMapping("/named/{name}")
        String named(@PathVariable("name") String name) {
            return name;
        }

        @GetMapping("/broken")
        String broken() {
            throw new IllegalStateException("the controller is broken");
        }

        @PostMapping("/echo")
        String echo(@RequestParam("x") String x, @RequestBody String body) {
            return x + " " + body;
        }
    }
}
