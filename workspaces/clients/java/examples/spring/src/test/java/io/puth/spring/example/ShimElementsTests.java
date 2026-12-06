package io.puth.spring.example;

import io.puth.client.RemoteObject;
import io.puth.client.Session;
import io.puth.client.remote.Browser;
import io.puth.spring.PuthTest;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;

import java.util.Arrays;
import java.util.Map;

import static io.puth.spring.example.Shim.fails;
import static io.puth.spring.example.Shim.field;
import static io.puth.spring.example.Shim.number;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Reading and asserting what a page shows, selectors, cookies and the window. */
@SpringBootTest
@AutoConfigureMockMvc
@PuthTest(timeout = 750)
class ShimElementsTests {
    @Test
    void text_and_attributes_are_read(Browser browser) {
        browser.visit("/shim/elements");

        assertEquals("Hello World", browser.text("#greeting"));
        assertEquals("A box", browser.attribute("#box", "title"));
        assertEquals(false, browser.attribute("#box", "hidden"));
        assertNull(browser.attribute("#box", "unknown"), "an unknown attribute");

        fails(() -> browser.text("#missing"), "for selector [body #missing]");
        fails(() -> browser.attribute("#missing", "title"), "for selector [body #missing]");
    }

    @Test
    void text_is_asserted(Browser browser) {
        browser.visit("/shim/elements")
                .assertSee("Hello World")
                .assertSee("hello world", true)
                .assertDontSee("Hidden text")
                .assertDontSee("hello world", false)
                .assertSeeIn("#list", "Two")
                .assertSeeIn("#list", "two", true)
                .assertDontSeeIn("#list", "Four")
                .assertDontSeeIn("#list", "two", false)
                .assertTextIs("#greeting", "Hello World")
                .assertTextIs("#greeting", "  Hello \n World ")
                .assertSeeAnythingIn("#list")
                .assertSeeNothingIn("#empty")
                .assertCount("#list li", 3)
                .assertCount("#list span", 0);

        fails(() -> browser.assertSee("Goodbye"), "Did not see expected text [Goodbye] within element []");
        fails(() -> browser.assertSee("hello world", false), "Did not see expected text [hello world]");
        fails(() -> browser.assertDontSee("Hello World"), "Saw unexpected text [Hello World] within element []");
        fails(() -> browser.assertDontSee("hello world", true), "Saw unexpected text [hello world]");
        fails(() -> browser.assertSeeIn("#list", "Four"), "Did not see expected text [Four] within element [#list]");
        fails(() -> browser.assertSeeIn("#list", "two", false), "Did not see expected text [two] within element [#list]");
        fails(() -> browser.assertDontSeeIn("#list", "Two"), "Saw unexpected text [Two] within element [#list]");
        fails(() -> browser.assertDontSeeIn("#list", "two", true), "Saw unexpected text [two] within element [#list]");
        fails(() -> browser.assertTextIs("#greeting", "Hello"), "Expected text [Hello] in element [#greeting], but found [Hello World]");
        fails(() -> browser.assertSeeAnythingIn("#empty"), "within element [#empty]");
        fails(() -> browser.assertSeeNothingIn("#list"), "within element [#list]");
        fails(() -> browser.assertCount("#list li", 2), "Expected [2] elements matching selector [#list li], but found [3]");
        fails(() -> browser.assertSeeIn("#missing", "Two"), "for selector [body #missing]");
    }

    @Test
    void links_are_asserted(Browser browser) {
        browser.visit("/shim/elements")
                // A link is seen by a part of its text, as in Dusk.
                .assertSeeLink("Forms")
                .assertSeeLink("New")
                .assertSeeLink("Home", "#home-link", Map.of("timeout", 2000))
                .assertDontSeeLink("Missing")
                .assertDontSeeLink("/shim/forms")
                .assertDontSeeLink("Forms", "#home-link", Map.of("timeout", 2000));

        fails(() -> browser.assertSeeLink("Missing"), "Did not see expected link [Missing] within [body].");
        fails(() -> browser.assertSeeLink("Forms", "#home-link", Map.of("timeout", 100)), "Did not see expected link [Forms]");
        fails(() -> browser.assertDontSeeLink("Forms"), "Saw unexpected link [Forms] within [body].");
        fails(() -> browser.assertDontSeeLink("Home", "#home-link", Map.of("timeout", 100)), "Saw unexpected link [Home]");
    }

    @Test
    void attributes_are_asserted(Browser browser) {
        browser.visit("/shim/elements")
                .assertAttribute("#box", "title", "A box")
                .assertAttributeMissing("#box", "lang")
                .assertAttributeContains("#box", "class", "primary")
                .assertAttributeDoesntContain("#box", "class", "secondary")
                .assertAriaAttribute("#box", "expanded", "true")
                .assertDataAttribute("#box", "state", "open");

        fails(() -> browser.assertAttribute("#box", "title", "Another"), "Did not see expected attribute [title] within element [#box]");
        fails(() -> browser.assertAttributeMissing("#box", "title"), "Saw unexpected attribute [title] within element [#box]");
        fails(() -> browser.assertAttributeContains("#box", "class", "secondary"), "Attribute 'class' does not contain [secondary]");
        fails(() -> browser.assertAttributeDoesntContain("#box", "class", "primary"), "Attribute 'class' contains [primary]");
        fails(() -> browser.assertAriaAttribute("#box", "expanded", "false"), "Did not see expected attribute [aria-expanded]");
        fails(() -> browser.assertDataAttribute("#box", "state", "closed"), "Did not see expected attribute [data-state]");
    }

    @Test
    void presence_and_visibility_are_asserted(Browser browser) {
        browser.visit("/shim/elements")
                .assertVisible("#box")
                .assertVisible("#box", Map.of("timeout", 2000))
                .assertMissing("#nowhere")
                // As in Dusk, an element that is in the page but not displayed is missing.
                .assertMissing("#hidden")
                .assertMissing("#nowhere", Map.of("timeout", 2000))
                .assertPresent("#hidden")
                .assertPresent("#box", Map.of("timeout", 2000))
                .assertNotPresent("#nowhere")
                .assertNotPresent("#nowhere", Map.of("timeout", 2000));

        fails(() -> browser.assertVisible("#hidden"), "for selector [body #hidden]");
        fails(() -> browser.assertVisible("#hidden", Map.of("timeout", 100)), "Waited 100ms for selector [body #hidden]");
        fails(() -> browser.assertMissing("#box"), "Saw unexpected element [#box]");
        fails(() -> browser.assertMissing("#box", Map.of("timeout", 100)), "Saw unexpected element [#box]");
        fails(() -> browser.assertPresent("#nowhere"), "for selector [body #nowhere]");
        fails(() -> browser.assertPresent("#nowhere", Map.of("timeout", 100)), "Waited 100ms for selector [body #nowhere]");
        fails(() -> browser.assertNotPresent("#hidden"), "");
        fails(() -> browser.assertNotPresent("#hidden", Map.of("timeout", 100)), "");
    }

    @Test
    void selectors_are_resolved(Browser browser) {
        browser.visit("/shim/elements");

        assertEquals("body #box", browser.resolver("#box"));
        assertEquals("body [puth=\"marked\"]", browser.resolver("@marked"));
        assertEquals("Marked", browser.text("@marked"));
        assertEquals("Scoped note", browser.text(".note"));

        browser.setResolverPrefix("#scoped").assertCount(".note", 1);
        assertEquals("#scoped .note", browser.resolver(".note"));
        fails(() -> browser.text("#box"), "for selector [#scoped #box]");

        browser.setResolverPrefix("body").setResolverPageElements(Map.of("@title", "h1")).assertSeeIn("@title", "Elements");
        assertEquals("body h1", browser.resolver("@title"));

        fails(() -> browser.resolver("li[]"), "can not end with");
    }

    @Test
    void timeouts_are_changed(Browser browser) {
        browser.visit("/shim/elements");

        fails(() -> browser.setTimeout(150).waitFor("#nowhere"), "Waited 150ms");
        fails(() -> browser.setTimeoutMultiplier(10).waitFor("#nowhere", 20), "Waited 200ms");
    }

    @Test
    void the_page_is_scrolled(Browser browser) {
        browser.visit("/shim/elements");

        assertEquals(0, number(browser.evaluate("window.scrollY")), "the page starts scrolled");
        Map<String, Object> point = browser.clickablePoint("#box");
        assertTrue(number(point.get("x")) > 0 && number(point.get("y")) > 0, () -> "the point is " + point);
        Map<String, Object> offset = browser.clickablePoint("#box", Map.of("x", 1, "y", 1));
        assertTrue(number(offset.get("x")) < number(point.get("x")), () -> "the point with an offset is " + offset + ", without " + point);

        assertTrue(number(browser.scrollIntoView("#far").evaluate("window.scrollY")) > 1000, "the page is scrolled with #far in view");
        assertEquals(true, browser.scrollTo("#greeting").evaluate("window.scrollY < 1000"), "the page was scrolled back to #greeting");
        assertTrue(number(browser.scrollTo("#far").evaluate("window.scrollY")) > 1000, "the page is scrolled at #far");

        fails(() -> browser.scrollIntoView("#nowhere"), "for selector [body #nowhere]");
        fails(() -> browser.scrollTo("#nowhere"), "for selector [body #nowhere]");
        fails(() -> browser.clickablePoint("#nowhere"), "for selector [body #nowhere]");
        fails(() -> browser.clickablePoint("#hidden"), "");
    }

    @Test
    void the_window_is_sized(Browser browser) {
        browser.visit("/shim/elements").disableFitOnFailure().enableFitOnFailure();

        assertEquals(Map.of("width", 1280, "height", 720), browser.viewport());
        assertEquals(Map.of("width", 800, "height", 600), browser.resize(800, 600).viewport());
        assertTrue(number(browser.fitContent().viewport().get("height")) > 3000, "the viewport that fits the content is higher");

        Map<String, Object> bounds = browser.setBounds(Map.of("width", 900, "height", 700)).bounds();
        assertEquals(900, number(bounds.get("width")));
        assertEquals(700, number(bounds.get("height")));
        Map<String, Object> moved = browser.move(40, 30).bounds();
        assertEquals(40, number(moved.get("left")));
        assertEquals(30, number(moved.get("top")));
        assertNotEquals(900, number(browser.maximize().bounds().get("width")), "the width of the maximized window");

        Browser frame = browser.withinIframe("#frame");
        fails(() -> frame.viewport(), "Calling [viewport] on an iframe is not supported");
        fails(() -> frame.resize(1, 1), "Calling [resize] on an iframe is not supported");
        fails(() -> frame.bounds(), "Calling [bounds] on an iframe is not supported");
        fails(() -> frame.setBounds(Map.of()), "Calling [setBounds] on an iframe is not supported");
        fails(() -> frame.move(1, 1), "Calling [move] on an iframe is not supported");
        fails(() -> frame.maximize(), "Calling [maximize] on an iframe is not supported");
    }

    @Test
    void a_screenshot_is_taken(Browser browser) {
        browser.visit("/shim/elements");

        byte[] png = browser.screenshot();
        assertArrayEquals(new byte[]{(byte) 0x89, 'P', 'N', 'G'}, Arrays.copyOf(png, 4), "the start of the screenshot");
        byte[] jpeg = browser.screenshot(Map.of("type", "jpeg"));
        assertArrayEquals(new byte[]{(byte) 0xff, (byte) 0xd8}, Arrays.copyOf(jpeg, 2), "the start of the JPEG");

        fails(() -> browser.screenshot(Map.of("type", "bmp")), "");
        fails(() -> browser.withinIframe("#frame").screenshot(), "Calling [screenshot] on a frame");
    }

    @Test
    void cookies_are_set_read_and_deleted(Browser browser, Session session) {
        String url = Shim.url(session);
        browser.visit("/shim/elements");

        browser.setCookie(new Object[]{Map.of("name", "theme", "value", "dark", "url", url), Map.of("name", "lang", "value", "en", "url", url)})
                .assertHasCookie("theme")
                .assertCookieValue("theme", "dark")
                .assertCookieMissing("currency");
        assertEquals("dark", field(browser.getCookieByName("theme"), "value"));
        assertNull(browser.getCookieByName("currency"), "a cookie that was not set");

        fails(() -> browser.assertHasCookie("currency"), "Did not find expected cookie [currency]");
        fails(() -> browser.assertCookieMissing("theme"), "Found unexpected cookie [theme]");
        fails(() -> browser.assertCookieValue("theme", "light"), "but expected [light]");

        browser.deleteCookie("theme").assertCookieMissing("theme").assertHasCookie("lang");
        browser.deleteCookie(new Object[]{Map.of("name", "lang")}).assertCookieMissing("lang");

        Browser frame = browser.withinIframe("#frame");
        fails(() -> frame.setCookie(new Object[]{}), "on a frame is currently not supported");
        fails(() -> frame.deleteCookie("lang"), "on a frame is currently not supported");
        fails(() -> frame.getCookieByName("lang"), "on a frame is currently not supported");
    }

    // The Go and Rust clients have no elements, so the methods below are only tested here.
    @Test
    void elements_are_found(Browser browser) {
        browser.visit("/shim/elements");

        assertNotNull(browser.find("#box"));
        assertNotNull(browser.find("#box", Map.of("timeout", 700)));
        assertEquals(3, browser.findAll("#list li").length);
        assertEquals(3, browser.findAll("#list li", Map.of("timeout", 700)).length);
        assertEquals(3, browser.findOrFail("#list li").length);
        assertEquals(2, browser.findOrFail(new String[]{"#box", "#greeting"}, Map.of("timeout", 700)).length);
        RemoteObject box = browser.firstOrFail("#box");
        assertEquals("A box", box.getPropertyValue("title"));
        assertEquals("P", browser.firstOrFail(new String[]{"#greeting", "#box"}, Map.of("timeout", 700)).getPropertyValue("tagName"));

        fails(() -> browser.find("#nowhere"), "Waited 750ms for selector [body #nowhere]");
        fails(() -> browser.find("#nowhere", Map.of("timeout", 100)), "Waited 100ms for selector [body #nowhere]");
        fails(() -> browser.findAll("#nowhere"), "Waited 750ms for selector [body #nowhere]");
        fails(() -> browser.findAll("#nowhere", Map.of("timeout", 100)), "Waited 100ms for selector [body #nowhere]");
        fails(() -> browser.findOrFail("#nowhere"), "for selector [body #nowhere]");
        fails(() -> browser.findOrFail("#nowhere", Map.of("timeout", 100)), "Waited 100ms");
        fails(() -> browser.firstOrFail("#nowhere"), "for selector [body #nowhere]");
        fails(() -> browser.firstOrFail("#nowhere", Map.of("timeout", 100)), "Waited 100ms");
    }
}
