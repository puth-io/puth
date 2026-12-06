package io.puth;

import io.puth.client.BrowserOptions;
import io.puth.client.PuthException;
import io.puth.client.Session;
import io.puth.client.SessionOptions;
import io.puth.client.remote.Browser;
import org.junit.jupiter.api.Test;
import org.opentest4j.AssertionFailedError;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The session without a test framework, as any framework can use it. */
class SessionTest {
    static final String FORM = """
            <title>Form</title><input id="name" value="Ada"><input type="checkbox" name="terms" value="yes">
            <select name="size"><option value="s">Small</option><option value="l">Large</option></select>
            <p id="greeting">Hello World</p>""";

    @Test
    void starts_browsers_that_chain_their_steps() {
        try (Session session = Session.start(new SessionOptions().name("chains"))) {
            Browser browser = session.browser();

            assertSame(browser, browser.setContent(FORM).assertSee("Hello World").type("#name", "Grace").assertInputValue("#name", "Grace"));
            assertEquals("Form", browser.title());
            assertEquals("Second", session.browser().setContent("<h1>Second</h1>").text("h1"));
        }
    }

    @Test
    void starts_browsers_with_their_options_after_those_of_the_session() {
        SessionOptions options = new SessionOptions().browser(new BrowserOptions().viewport(500, 600).timeout(200));
        try (Session session = Session.start(options)) {
            Browser first = session.browser();
            Browser second = session.browser(new BrowserOptions().viewport(700, 600));

            assertEquals(500, first.evaluate("window.innerWidth"));
            assertEquals(700, second.evaluate("window.innerWidth"));

            // The timeout of 200 ms is the one of this wait.
            long started = System.currentTimeMillis();
            assertThrows(AssertionFailedError.class, () -> second.setContent(FORM).waitFor("#missing"));
            assertTrue(System.currentTimeMillis() - started < 2000);
        }
    }

    @Test
    void starts_browsers_at_1280x720() {
        try (Session session = Session.start()) {
            assertArrayEquals(new Object[]{1280, 720}, (Object[]) session.browser().evaluate("[window.innerWidth, window.innerHeight]"));
        }
    }

    @Test
    void names_the_step_that_failed() {
        try (Session session = Session.start(new SessionOptions().browser(new BrowserOptions().timeout(200)))) {
            Browser browser = session.browser().setContent(FORM);

            AssertionFailedError expectation = assertThrows(AssertionFailedError.class, () -> browser.assertSee("Goodbye").type("#name", "Skipped"));
            // A parameter that the test left out is shown with the default that was sent for it.
            assertTrue(expectation.getMessage().startsWith("assertSee(\"Goodbye\", false) failed: Did not see expected text [Goodbye]"), expectation.getMessage());
            // The step after the failure did not run.
            browser.assertInputValue("#name", "Ada");

            // A call that the instance cannot run, here because a page has no such option.
            PuthException unknown = assertThrows(PuthException.class, () -> browser.evaluate("(() => { throw new Error('thrown in the page') })()"));
            assertTrue(unknown.getStep().startsWith("evaluate("), unknown.getStep());
            assertTrue(unknown.getMessage().contains("thrown in the page"), unknown.getMessage());
        }
    }

    @Test
    void returns_a_screenshot_as_bytes() {
        try (Session session = Session.start()) {
            byte[] screenshot = (byte[]) session.browser().setContent("<h1>Screenshot</h1>").screenshot();

            assertArrayEquals(new byte[]{(byte) 0x89, 'P', 'N', 'G'}, java.util.Arrays.copyOf(screenshot, 4));
        }
    }

    @Test
    void sends_a_parameter_that_is_null_in_its_place() {
        try (Session session = Session.start()) {
            Browser browser = session.browser().setContent(FORM);

            // The second parameter is the timeout, the third ignores the case.
            browser.waitForText("hello world", null, true);
        }
    }

    @Test
    void names_and_groups_its_context_and_marks_it_as_failed() throws Exception {
        Session session = Session.start(new SessionOptions().name("a failing test").group("SessionTest"));
        session.browser().setContent(FORM);

        session.end(true);
        // Ending twice does nothing.
        session.end(false);

        Map<String, Object> context = Instance.listed(session.context().getId());
        assertEquals("a failing test", context.get("name"));
        assertEquals("SessionTest", context.get("group"));
        assertEquals("failed", context.get("status"));
    }

    @Test
    void passes_further_options_to_the_context() throws Exception {
        Session session = Session.start(new SessionOptions().name("named").context("test", Map.of("name", "renamed")).context("group", "further"));
        session.end(false);

        Map<String, Object> context = Instance.listed(session.context().getId());
        assertEquals("renamed", context.get("name"));
        assertEquals("further", context.get("group"));
    }

    @Test
    void has_the_context_of_the_test() {
        try (Session session = Session.start()) {
            Browser browser = session.browser().setContent(FORM);

            session.context().enableFrames();
            session.context().disableFrames();
            assertEquals("Form", browser.title());
        }
    }

    @Test
    void says_that_the_instance_could_not_be_reached() {
        PuthException unreachable = assertThrows(PuthException.class, () -> Session.start(new SessionOptions().instance("http://127.0.0.1:1")));

        assertEquals("Could not reach the Puth instance at http://127.0.0.1:1.", unreachable.getMessage());
    }
}
