package io.puth.client.junit;

import io.puth.client.BrowserOptions;
import io.puth.client.Context;
import io.puth.client.Session;
import io.puth.client.portal.PortalResponse;
import io.puth.client.remote.Browser;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInfo;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.junit.platform.launcher.core.LauncherFactory;
import org.junit.platform.launcher.listeners.SummaryGeneratingListener;
import org.junit.platform.launcher.listeners.TestExecutionSummary;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.platform.engine.discovery.DiscoverySelectors.selectClass;
import static org.junit.platform.launcher.core.LauncherDiscoveryRequestBuilder.request;

@ExtendWith(PuthExtension.class)
class PuthExtensionTest {
    // The ids of the contexts of the tests that Cases ran, by the name of the test method.
    static final Map<String, String> CONTEXTS = new ConcurrentHashMap<>();

    @Test
    void starts_a_browser_for_the_test(Browser browser) {
        browser.setContent("<title>Form</title><p>Hello World</p>").assertSee("Hello World");

        assertEquals(1280, browser.evaluate("window.innerWidth"));
    }

    @Test
    void starts_every_browser_in_the_session_of_the_test(Browser first, Browser second, Session session, Context context) {
        assertNotSame(first, second);
        assertNotEquals(first.getId(), second.getId());
        assertSame(context, session.context());

        Browser phone = session.browser(new BrowserOptions().viewport(390, 844));
        assertEquals(390, phone.evaluate("window.innerWidth"));
    }

    @Test
    void names_groups_and_marks_the_context_of_a_test() throws Exception {
        SummaryGeneratingListener listener = new SummaryGeneratingListener();
        LauncherFactory.create().execute(request().selectors(selectClass(Cases.class)).build(), listener);
        TestExecutionSummary summary = listener.getSummary();

        assertEquals(2, summary.getTestsSucceededCount());
        assertEquals(1, summary.getTestsFailedCount());

        Map<String, Object> passed = listed("passes");
        assertEquals("passes", passed.get("name"));
        assertEquals(Cases.class.getName(), passed.get("group"));
        assertNotEquals("failed", passed.get("status"));

        assertEquals("failed", listed("fails").get("status"));
    }

    private static Map<String, Object> listed(String test) throws Exception {
        // In another package, so it is read by its name.
        Class<?> instance = Class.forName("io.puth.Instance");
        java.lang.reflect.Method listed = instance.getDeclaredMethod("listed", String.class);
        listed.setAccessible(true);

        @SuppressWarnings("unchecked")
        Map<String, Object> context = (Map<String, Object>) listed.invoke(null, CONTEXTS.get(test));

        return context;
    }

    /** Run by names_groups_and_marks_the_context_of_a_test, not by the build: one of them fails on purpose. */
    static class Cases {
        @RegisterExtension
        PuthExtension puth = PuthExtension.create()
                .viewport(500, 600)
                // Added to the options before it.
                .browser(new BrowserOptions().timeout(200))
                .portal("http://app.test", request -> PortalResponse.html("<p>You asked for " + request.path() + "</p>"));

        @Test
        void passes(Browser browser, TestInfo test) {
            CONTEXTS.put("passes", contextOf(browser));

            browser.visit("/hello").assertSee("You asked for /hello");
            assertEquals(500, browser.evaluate("window.innerWidth"));
        }

        @Test
        void fails(Browser browser, Context context) {
            CONTEXTS.put("fails", context.getId());

            browser.visit("/").assertSee("Goodbye");
        }

        @Test
        void does_not_reach_the_instance_without_a_parameter() {
        }

        private static String contextOf(Browser browser) {
            // The browser keeps the context that it was started in.
            try {
                java.lang.reflect.Field context = io.puth.client.RemoteObject.class.getDeclaredField("context");
                context.setAccessible(true);

                return ((Context) context.get(browser)).getId();
            } catch (ReflectiveOperationException e) {
                throw new IllegalStateException(e);
            }
        }
    }
}
