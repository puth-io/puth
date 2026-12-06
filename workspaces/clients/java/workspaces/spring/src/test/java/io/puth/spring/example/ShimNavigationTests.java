package io.puth.spring.example;

import io.puth.client.PuthException;
import io.puth.client.Session;
import io.puth.client.remote.Browser;
import io.puth.spring.PuthTest;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;

import java.net.URI;
import java.util.Map;

import static io.puth.spring.example.Shim.fails;
import static io.puth.spring.example.Shim.field;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Navigation, the URL, pages and frames. */
@SpringBootTest
@AutoConfigureMockMvc
@PuthTest(timeout = 750)
class ShimNavigationTests {
    @Test
    void visit_opens_a_url(Browser browser) {
        browser.visit("/shim/elements").assertPathIs("/shim/elements");
        browser.blank();
        assertEquals("about:blank", browser.url());

        fails(() -> browser.visit("http://127.0.0.1:1/"), "net::ERR_");
    }

    @Test
    void the_content_of_a_page_is_set(Browser browser) {
        browser.setContent("<title>Set</title><h1>Content</h1>").assertTitle("Set").assertSee("Content");
        browser.setContent("<h1>Again</h1>", Map.of("waitUntil", "load")).assertSee("Again").assertDontSee("Content");

        fails(() -> browser.setContent("<h1>Never</h1>", Map.of("waitUntil", "never")), "");
    }

    @Test
    void the_history_is_walked(Browser browser) {
        browser.visit("/shim/elements").visit("/shim/forms").back().assertPathIs("/shim/elements");
        browser.forward().assertPathIs("/shim/forms");
        browser.back(Map.of("waitUntil", "load")).assertPathIs("/shim/elements");
        browser.forward(Map.of("waitUntil", "load")).assertPathIs("/shim/forms");

        browser.type("name", "Changed").assertInputValue("name", "Changed").refresh().assertInputValue("name", "Ada");
        browser.type("name", "Changed").refresh(Map.of("waitUntil", "load")).assertInputValue("name", "Ada");
    }

    @Test
    void the_parts_of_the_url_are_read(Browser browser, Session session) {
        String url = Shim.url(session);
        URI parsed = URI.create(url);
        String scheme = parsed.getScheme();
        String host = parsed.getHost();
        String port = parsed.getPort() == -1 ? "80" : String.valueOf(parsed.getPort());

        browser.visit("/shim/elements?page=2");

        assertEquals(url + "/shim/elements?page=2", browser.url());
        assertEquals(scheme, browser.scheme());
        assertEquals(host, browser.host());
        assertEquals(port, browser.port());
        assertEquals("/shim/elements", browser.path());
        assertEquals("Elements", browser.title());
        assertTrue(browser.content().contains("<h1>Elements</h1>"), "the content has the heading");

        browser.assertSchemeIs(scheme).assertSchemeIsNot("ftp").assertHostIs(host).assertHostIsNot("example.com");
        browser.assertPortIs(port).assertPortIsNot("1");

        fails(() -> browser.assertSchemeIs("ftp"), "does not equal expected scheme [ftp]");
        fails(() -> browser.assertSchemeIsNot(scheme), "should not equal the actual value");
        fails(() -> browser.assertHostIs("example.com"), "does not equal expected host [example.com]");
        fails(() -> browser.assertHostIsNot(host), "should not equal the actual value");
        fails(() -> browser.assertPortIs("1"), "does not equal expected port [1]");
        fails(() -> browser.assertPortIsNot(port), "should not equal the actual value");
    }

    @Test
    void the_title_and_the_url_are_asserted(Browser browser, Session session) {
        String url = Shim.url(session);

        browser.visit("/shim/elements")
                .assertTitle("Elements")
                .assertTitleContains("lement")
                .assertUrlIs("/shim/elements")
                .assertUrlIs(url + "/shim/elements")
                .assertUrlIs("/shim/elements", Map.of("timeout", 2000));

        fails(() -> browser.assertTitle("Forms"), "Expected title [Forms] does not equal actual title [Elements]");
        fails(() -> browser.assertTitleContains("Forms"), "Did not see expected value [Forms] within title");
        fails(() -> browser.assertUrlIs("/shim/forms"), "does not equal expected URL [/shim/forms]");
        fails(() -> browser.assertUrlIs("/shim/forms", Map.of("timeout", 100)), "does not equal expected URL");
    }

    @Test
    void the_path_is_asserted(Browser browser) {
        browser.visit("/shim/elements")
                .assertPathIs("/shim/elements")
                .assertPathIs("/shim/*")
                .assertPathIsNot("/shim/forms")
                .assertPathBeginsWith("/shim")
                .assertPathEndsWith("/elements")
                .assertPathContains("im/el");

        fails(() -> browser.assertPathIs("/shim/forms"), "does not equal expected path [/shim/forms]");
        fails(() -> browser.assertPathIsNot("/shim/elements"), "should not equal the actual value");
        fails(() -> browser.assertPathBeginsWith("/forms"), "does not begin with expected path [/forms]");
        fails(() -> browser.assertPathEndsWith("/forms"), "does not end with expected path [/forms]");
        fails(() -> browser.assertPathContains("forms"), "does not contain the expected string [forms]");
    }

    @Test
    void the_query_string_and_the_fragment_are_asserted(Browser browser) {
        browser.visit("/shim/elements?page=2&sort=name#details")
                .assertQueryStringHas("page")
                .assertQueryStringHas("sort", "name")
                .assertQueryStringHas("sort", null)
                .assertQueryStringMissing("filter")
                .assertFragmentIs("details")
                .assertFragmentIs("det*")
                .assertFragmentBeginsWith("det")
                .assertFragmentIsNot("summary");

        fails(() -> browser.assertQueryStringHas("filter"), "Did not see expected query string parameter [filter]");
        fails(() -> browser.assertQueryStringHas("page", "3"), "had value [2], but expected [3]");
        fails(() -> browser.assertQueryStringMissing("page"), "Found unexpected query string parameter [page]");
        fails(() -> browser.assertFragmentIs("summary"), "does not equal expected fragment [summary]");
        fails(() -> browser.assertFragmentBeginsWith("sum"), "does not begin with expected fragment [sum]");
        fails(() -> browser.assertFragmentIsNot("details"), "Actual fragment [details]");
    }

    @Test
    void a_change_of_the_location_is_waited_for(Browser browser) {
        browser.visit("/shim/waiting").press("Go").waitForLocation("/shim/elements").assertQueryStringHas("from");
        browser.visit("/shim/waiting").press("Go").waitForLocation("/shim/elements", 700);

        fails(() -> browser.waitForLocation("/shim/forms"), "does not equal expected URL [/shim/forms]");
        fails(() -> browser.waitForLocation("/shim/forms", 100), "does not equal expected URL [/shim/forms]");
    }

    @Test
    void pages_are_listed_and_switched_to(Browser browser) {
        browser.visit("/shim/elements").click("#new-tab");
        Object[] pages = browser.openPages();
        while (pages.length != 2 || "".equals(field(pages[1], "title"))) {
            browser.pause(50);
            pages = browser.openPages();
        }
        assertEquals(Map.of("index", 0, "url", browser.url(), "title", "Elements"), pages[0]);

        // The page that the page opened is answered by the application too.
        assertEquals("Frame", field(pages[1], "title"));
        Browser second = browser.onPage(1);
        second.assertPathIs("/shim/frame").assertSee("Inside the frame").visit("/shim/forms").assertTitle("Forms");
        assertTrue(second.isPage(), "the second page is a page");
        browser.assertPathIs("/shim/elements");

        fails(() -> browser.onPage(5), "There is no open page with index [5]");
    }

    @Test
    void a_frame_is_a_browser_of_its_own(Browser browser) {
        Browser frame = browser.visit("/shim/elements").withinIframe("#frame");
        frame.assertSee("Inside the frame").assertInputValue("inner", "Framed").assertDontSee("Elements");
        assertFalse(frame.isPage(), "the frame is a page");
        assertTrue(browser.isPage(), "the browser is a page");

        fails(() -> browser.withinIframe("#box"), "has no frame attached");
        fails(() -> browser.withinIframe("#missing"), "for selector [body #missing]");
        fails(() -> frame.refresh(), "Calling [refresh] on an iframe is not supported");
        fails(() -> frame.back(), "Calling [back] on an iframe is not supported");
        fails(() -> frame.forward(), "Calling [forward] on an iframe is not supported");
    }

    @Test
    void a_clone_is_the_same_page(Browser browser) {
        Browser clone = browser.visit("/shim/forms").clone();
        clone.type("name", "Grace");

        browser.assertInputValue("name", "Grace");
    }

    @Test
    void scripts_run_in_the_page(Browser browser) {
        browser.visit("/shim/elements");

        assertEquals("Elements", browser.evaluate("document.title"));
        assertArrayEquals(new Object[]{2, 4}, browser.evaluate(new String[]{"1 + 1", "2 + 2"}));
        assertEquals(3, browser.evaluate("(a, b) => a + b", new Object[]{1, 2}));
        browser.assertScript("document.querySelectorAll('li').length === 3").assertScript("document.title", "Elements");
        browser.assertSourceHas("<h1>Elements</h1>").assertSourceMissing("<h1>Forms</h1>");

        fails(() -> browser.evaluate("(() => { throw new Error('boom') })()"), "boom");
        fails(() -> browser.evaluate("() => { throw new Error('boom') }", new Object[]{}), "boom");
        fails(() -> browser.assertScript("1 === 2"), "JavaScript expression [1 === 2] mismatched");
        fails(() -> browser.assertScript("document.title", "Forms"), "JavaScript expression [document.title] mismatched");
        fails(() -> browser.assertSourceHas("<h1>Forms</h1>"), "Did not find expected source code");
        fails(() -> browser.assertSourceMissing("<h1>Elements</h1>"), "Found unexpected source code");
    }

    @Test
    void a_pause_waits_and_quit_ends_the_browser(Browser browser) {
        browser.visit("/shim/elements");

        long started = System.nanoTime();
        browser.pause(300);
        long paused = (System.nanoTime() - started) / 1_000_000;
        assertTrue(paused >= 300, () -> "the pause took " + paused + "ms");

        browser.quit();
        assertThrows(PuthException.class, () -> browser.title(), "a browser that quit still has a title");
    }

    // What the assertions about the location are made of on the server. The Go and Rust clients leave them out, so
    // they are only tested here.
    @Test
    void a_property_of_the_location_is_asserted(Browser browser) {
        browser.visit("/shim/elements?page=2#details");

        browser._assertLocationProperty("pathname", "/shim/elements");
        browser._assertLocationProperty("pathname", "/shim/forms", false);
        // The last parameter is how many characters are cut off the end of the property.
        browser._assertLocationProperty("pathname", "/shim/element", true, 1);
        browser._assertQueryStringParameter("page");
        browser._assertQueryStringParameter("page", "2");
        // Without a match the parameter has to be missing.
        browser._assertQueryStringParameter("filter", null, false);

        fails(() -> browser._assertLocationProperty("pathname", "/shim/forms"), "Waiting failed: 750ms exceeded");
        fails(() -> browser._assertLocationProperty("pathname", "/shim/elements", false), "Waiting failed: 750ms exceeded");
        fails(() -> browser._assertLocationProperty("pathname", "/shim/elements", true, 1), "Waiting failed: 750ms exceeded");
        fails(() -> browser._assertQueryStringParameter("filter"), "Did not see expected query string parameter [filter]");
        fails(() -> browser._assertQueryStringParameter("page", "3"), "Waiting failed: 750ms exceeded");
        fails(() -> browser._assertQueryStringParameter("page", null, false), "Found unexpected query string parameter [page]");
    }
}
