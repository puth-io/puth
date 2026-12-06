package io.puth;

import io.puth.client.BrowserOptions;
import io.puth.client.Session;
import io.puth.client.SessionOptions;
import io.puth.client.portal.PortalHandler;
import io.puth.client.portal.PortalRequest;
import io.puth.client.portal.PortalResponse;
import io.puth.client.remote.Browser;
import org.junit.jupiter.api.Test;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PortalTest {
    // No server listens here: the test answers what the browser asks of it.
    static final String APP = "http://app.test";

    /** An application that keeps a name in a cookie, counts its ticks and says who asked on which thread. */
    static class Application implements PortalHandler {
        final AtomicInteger ticks = new AtomicInteger();
        final Set<Thread> threads = ConcurrentHashMap.newKeySet();
        // Called for /hook, like a mock that a test puts in place of a service.
        Runnable hook = () -> {};

        @Override
        public PortalResponse handle(PortalRequest request) {
            threads.add(Thread.currentThread());

            if (request.method().equals("POST") && request.path().equals("/name")) {
                String name = URLDecoder.decode(request.bodyAsString().substring("name=".length()), StandardCharsets.UTF_8);

                return PortalResponse.redirect("/")
                        .header("Set-Cookie", "name=" + name + "; Path=/")
                        .header("Set-Cookie", "saved=yes; Path=/");
            }
            switch (request.path()) {
                case "/tick":
                    return PortalResponse.text(String.valueOf(ticks.incrementAndGet()));
                case "/hook":
                    hook.run();
                    return PortalResponse.text("The hook returned");
                case "/bytes": {
                    byte[] body = request.body();
                    byte[] reversed = new byte[body.length];
                    for (int index = 0; index < body.length; index++) {
                        reversed[index] = body[body.length - 1 - index];
                    }
                    return PortalResponse.of(200, java.util.Map.of("Content-Type", List.of("application/octet-stream")), reversed);
                }
                case "/polling":
                    return PortalResponse.html("""
                            <p id="ticks">none</p><script>
                                setInterval(() => fetch('/tick').then(
                                    async (response) => document.getElementById('ticks').textContent = 'ticks ' + await response.text(),
                                    () => document.getElementById('ticks').textContent = 'failed',
                                ), 50)
                            </script>""");
                default:
                    Matcher cookie = Pattern.compile("(?:^|; )name=([^;]*)").matcher(String.valueOf(request.header("Cookie")));
                    String name = cookie.find() ? cookie.group(1) : "nobody";

                    return PortalResponse.html("<p>Hello " + name + "</p><p>Host " + request.header("Host") + "</p>"
                            + "<p>Path " + request.path() + (request.query() == null ? "" : "?" + request.query()) + "</p>"
                            + "<p>Browser " + request.browserId() + "</p>"
                            + "<form method=\"post\" action=\"/name\"><input name=\"name\"><button>Save</button></form>");
            }
        }
    }

    @Test
    void answers_the_browser_on_the_thread_of_the_test() {
        Application application = new Application();
        try (Session session = Session.start(new SessionOptions().portal(APP, application))) {
            Browser browser = session.browser();

            browser.visit("/hello?from=test")
                    .assertSee("Host app.test")
                    .assertSee("Path /hello?from=test")
                    .assertSee("Browser " + browser.getId())
                    // A form with a body, a redirect and two cookies of one response.
                    .type("name", "Taylor")
                    .press("Save")
                    .assertSee("Hello Taylor")
                    .assertCookieValue("saved", "yes");

            assertEquals(Set.of(Thread.currentThread()), application.threads);
            assertEquals(APP, session.portalUrl());
        }
    }

    @Test
    void gives_every_browser_its_own_cookies() {
        try (Session session = Session.start(new SessionOptions().portal(APP, new Application()))) {
            Browser first = session.browser();
            Browser second = session.browser();

            first.visit("/").type("name", "Taylor").press("Save").assertSee("Hello Taylor");
            second.visit("/").assertSee("Hello nobody").assertSee("Browser " + second.getId());
        }
    }

    @Test
    void answers_every_browser_with_its_own_handler() {
        try (Session session = Session.start(new SessionOptions().portal(APP, request -> PortalResponse.html("<p>First</p>")))) {
            Browser first = session.browser();
            Browser second = session.browser(new BrowserOptions().portal(request -> PortalResponse.html("<p>Second</p>")));

            first.visit("/").assertSee("First");
            second.visit("/").assertSee("Second");
            // A page of a browser is answered like the browser.
            first.clone().visit("/again").assertSee("First");
        }
    }

    // What Mockito and AssertJ do on a call that the test did not expect.
    @Test
    void lets_a_handler_fail_the_call_that_it_answers() {
        Application application = new Application();
        application.hook = () -> {
            throw new AssertionError("unexpected call to the mock");
        };

        try (Session session = Session.start(new SessionOptions().portal(APP, application))) {
            Browser browser = session.browser();

            AssertionError thrown = assertThrows(AssertionError.class, () -> browser.visit("/hook"));
            assertEquals("unexpected call to the mock", thrown.getMessage());
        }
    }

    @Test
    void answers_only_while_the_test_is_inside_a_call() throws Exception {
        Application application = new Application();
        try (Session session = Session.start(new SessionOptions().portal(APP, application))) {
            Browser browser = session.browser().visit("/polling");

            // Outside of a call nothing is answered, so the test and its handlers never run at once.
            int before = application.ticks.get();
            Thread.sleep(300);
            assertEquals(before, application.ticks.get());

            browser.pause(300);
            assertNotEquals(before, application.ticks.get());
            browser.waitForText("ticks");
        }
    }

    @Test
    void answers_at_any_time_when_it_is_concurrent() throws Exception {
        Application application = new Application();
        try (Session session = Session.start(new SessionOptions().portal(APP, application).concurrent())) {
            session.browser().visit("/polling");

            int before = application.ticks.get();
            Thread.sleep(500);

            assertNotEquals(before, application.ticks.get());
            assertTrue(!application.threads.contains(Thread.currentThread()), "a handler ran on the thread of the test");
        }
    }

    @Test
    void throws_what_a_concurrent_handler_threw_when_the_session_ends() {
        Application application = new Application();
        IllegalStateException unexpected = new IllegalStateException("the mock was not expected to be called");
        application.hook = () -> {
            throw unexpected;
        };
        Session session = Session.start(new SessionOptions().portal(APP, application).concurrent());

        Browser browser = session.browser().visit("/");
        assertEquals("failed", browser.evaluate("fetch('/hook').then(() => 'answered', () => 'failed')"));

        assertSame(unexpected, assertThrows(IllegalStateException.class, () -> session.end(false)));
    }

    @Test
    void passes_bodies_as_bytes_in_both_directions() {
        try (Session session = Session.start(new SessionOptions().portal(APP, new Application()))) {
            Browser browser = session.browser().visit("/");

            Object reversed = browser.evaluate("""
                    fetch('/bytes', {method: 'POST', body: new Uint8Array([0, 255, 128, 10])})
                        .then(response => response.arrayBuffer())
                        .then(buffer => [...new Uint8Array(buffer)])""");

            assertArrayEquals(new Object[]{10, 128, 255, 0}, (Object[]) reversed);
        }
    }

    @Test
    void forwards_to_a_server_that_the_test_started() throws Exception {
        com.sun.net.httpserver.HttpServer server = com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/echo", exchange -> {
            byte[] reply = (exchange.getRequestURI().getQuery() + " " + new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8))
                    .getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, reply.length);
            exchange.getResponseBody().write(reply);
            exchange.close();
        });
        server.start();
        try {
            PortalHandler forward = PortalHandler.forward(java.net.URI.create("http://127.0.0.1:" + server.getAddress().getPort()));
            PortalRequest request = new PortalRequest("browser", "post", APP + "/echo?x={1}#fragment",
                    java.util.Map.of("Content-Type", List.of("text/plain"), "Host", List.of("app.test")), "name=Ada".getBytes(StandardCharsets.UTF_8));

            assertEquals("/echo", request.path());
            assertEquals("x={1}", request.query());

            PortalRequest plain = new PortalRequest("browser", "POST", APP + "/echo?x=1", request.headers(), request.body());
            PortalResponse response = forward.handle(plain);
            assertEquals(200, response.status());
            assertEquals("x=1 name=Ada", new String(response.body(), StandardCharsets.UTF_8));
        } finally {
            server.stop(0);
        }

        PortalResponse unreachable = PortalHandler.forward(java.net.URI.create("http://127.0.0.1:1")).handle(
                new PortalRequest("browser", "GET", APP, java.util.Map.of(), new byte[0]));
        assertTrue(unreachable.isFailure());
        assertEquals("ConnectionRefused", unreachable.failureReason());
    }
}
