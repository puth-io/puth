package io.puth.spring.example;

import io.puth.client.remote.Browser;
import io.puth.spring.PuthTest;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;

import java.util.Map;

import static io.puth.spring.example.Shim.fails;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

/** Waiting for what a page does a moment later. The waiting page changes 200ms after "Start" is pressed. */
@SpringBootTest
@AutoConfigureMockMvc
@PuthTest(timeout = 750)
class ShimWaitingTests {
    @Test
    void elements_are_waited_for(Browser browser) {
        page(browser, true).waitFor("#late").assertSeeIn("#late", "Arrived");
        page(browser, true).waitFor("#late", 700);
        page(browser, true).waitUntilMissing("#early").assertNotPresent("#early");
        page(browser, true).waitUntilMissing("#fading", 700).assertPresent("#fading");
        page(browser, true).waitForNotPresent("#early");
        page(browser, true).waitForNotPresent("#early", Map.of("timeout", 700));
        page(browser, true).waitForLink("Late link");
        page(browser, true).waitForLink("Late", 700);
        page(browser, true).waitForInput("late_input");
        page(browser, true).waitForInput("late_input", 700);

        page(browser, false);
        fails(() -> browser.waitFor("#late"), "Waited 750ms for selector [#late]");
        fails(() -> browser.waitFor("#late", 100), "Waited 100ms for selector [#late]");
        fails(() -> browser.waitUntilMissing("#early"), "Waited 750ms for selector [#early]");
        fails(() -> browser.waitUntilMissing("#early", 100), "Waited 100ms for selector [#early]");
        fails(() -> browser.waitForNotPresent("#fading"), "");
        fails(() -> browser.waitForNotPresent("#fading", Map.of("timeout", 100)), "");
        fails(() -> browser.waitForLink("Late link"), "Did not see expected link [Late link] within [body].");
        fails(() -> browser.waitForLink("Late link", 100), "Did not see expected link");
        fails(() -> browser.waitForInput("late_input"), "Waited 750ms for selector");
        fails(() -> browser.waitForInput("late_input", 100), "Waited 100ms for selector");
    }

    @Test
    void text_is_waited_for(Browser browser) {
        page(browser, true).waitForText("Arrived");
        page(browser, true).waitForText(new String[]{"Arrived", "Done"}, 700, false);
        page(browser, true).waitForText("arrived", null, true);
        page(browser, true).waitForTextIn("#status", "Done");
        page(browser, true).waitForTextIn("#status", "done", 700, true);
        page(browser, true).waitUntilMissingText("Leaving soon");
        page(browser, true).waitUntilMissingText("leaving soon", 700, true);
        page(browser, true).waitUntilMissingTextIn("#status", "Waiting");
        page(browser, true).waitUntilMissingTextIn("#status", "waiting", 700, true);

        page(browser, false);
        fails(() -> browser.waitForText("Arrived"), "Waited 750ms for text \"Arrived\" in selector [body]");
        fails(() -> browser.waitForText("waiting", 100, false), "Waited 100ms for text \"waiting\"");
        fails(() -> browser.waitForTextIn("#status", "Done"), "Waited 750ms for text \"Done\" in selector [body #status]");
        // The timeout also covers finding #status, which can take longer than 100ms on a busy machine.
        fails(() -> browser.waitForTextIn("#status", "waiting", 400, false), "Waited 400ms for text \"waiting\"");
        fails(() -> browser.waitUntilMissingText("Leaving soon"), "Waited 750ms for text \"Leaving soon\"");
        fails(() -> browser.waitUntilMissingText("leaving soon", 100, true), "Waited 100ms for text \"leaving soon\"");
        fails(() -> browser.waitUntilMissingTextIn("#status", "Waiting"), "Waited 750ms for text \"Waiting\" in selector [body #status]");
        fails(() -> browser.waitUntilMissingTextIn("#status", "waiting", 400, true), "Waited 400ms for text \"waiting\"");
    }

    @Test
    void events_are_waited_for(Browser browser) {
        // Without a target the event is waited for on the prefix of the resolver, the body.
        page(browser, true).waitForEvent("pinged").assertSee("Arrived");
        page(browser, true).waitForEvent("ready-now", "window", null).assertSee("Arrived");
        page(browser, true).waitForEvent("pinged", "#emitter", 700).assertSee("Arrived");

        page(browser, false);
        fails(() -> browser.waitForEvent("ready-now", "document", 100), "Waited 100ms for event [ready-now]");
        fails(() -> browser.waitForEvent("pinged", "#emitter", null), "Waited 750ms for event [pinged]");
        fails(() -> browser.waitForEvent("pinged"), "Waited 750ms for event [pinged]");
    }

    @Test
    void conditions_are_waited_for(Browser browser) {
        page(browser, true).waitUntil("window.ready === true").assertSee("Arrived");
        page(browser, true).waitUntil("(state) => document.querySelector('#status').dataset.state === state", new Object[]{"done"}, "never done", Map.of("timeout", 700));
        page(browser, true).waitUntilAttribute("#status", "innerText", "Done", "the status is never done");
        page(browser, true).waitUntilAttribute("#status", "innerText", new String[]{"Done", "Finished"}, "never", Map.of("timeout", 700));
        page(browser, true).waitUntilEnabled("#slow").assertEnabled("#slow");
        page(browser, true).waitUntilEnabled("#slow", Map.of("timeout", 700));
        page(browser, true).waitUntilDisabled("#fast").assertDisabled("#fast");
        page(browser, true).waitUntilDisabled("#fast", Map.of("timeout", 700));

        page(browser, false);
        fails(() -> browser.waitUntil("window.ready === true", new Object[]{}, null, Map.of("timeout", 100)), "Failed to wait for function to be truthy");
        fails(() -> browser.waitUntil("window.ready === true", new Object[]{}, "never ready", Map.of("timeout", 100)), "never ready");
        // The timeout also covers finding the element, which can take longer than 100ms on a busy machine.
        fails(() -> browser.waitUntilAttribute("#status", "innerText", "Done", "never done", Map.of("timeout", 400)), "never done");
        fails(() -> browser.waitUntilEnabled("#slow", Map.of("timeout", 400)), "for element to be enabled");
        fails(() -> browser.waitUntilDisabled("#fast", Map.of("timeout", 400)), "for element to be disabled");
        fails(() -> browser.waitUntilEnabled("#missing", Map.of("timeout", 100)), "Waited 100ms for selector [#missing]");
    }

    // What the waits for elements are made of on the server: it takes the selector as it is, without the prefix of
    // the resolver. The Go and Rust clients leave it out, so it is only tested here.
    @Test
    void a_state_of_an_element_is_waited_for(Browser browser) {
        assertNotNull(page(browser, true)._waitFor("#late"));
        assertNotNull(page(browser, true)._waitFor("#late", Map.of("state", "visible", "timeout", 700)));
        assertNull(page(browser, true)._waitFor("#early", Map.of("state", "missing")));

        page(browser, false);
        fails(() -> browser._waitFor("#late"), "Waited 750ms for selector [#late]");
        fails(() -> browser._waitFor("#late", Map.of("timeout", 100)), "Waited 100ms for selector [#late]");
    }

    // Opens the waiting page again, with or without starting its changes.
    private static Browser page(Browser browser, boolean started) {
        browser.visit("/shim/waiting");
        if (started) {
            browser.press("Start");
        }

        return browser;
    }
}
