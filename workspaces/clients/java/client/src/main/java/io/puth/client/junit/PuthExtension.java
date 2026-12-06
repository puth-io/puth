package io.puth.client.junit;

import io.puth.client.BrowserOptions;
import io.puth.client.Context;
import io.puth.client.Session;
import io.puth.client.SessionOptions;
import io.puth.client.portal.PortalHandler;
import io.puth.client.remote.Browser;
import org.junit.jupiter.api.extension.AfterEachCallback;
import org.junit.jupiter.api.extension.ExtensionContext;
import org.junit.jupiter.api.extension.ParameterContext;
import org.junit.jupiter.api.extension.ParameterResolver;

/**
 * Puth for JUnit Jupiter: every {@link Browser} parameter of a test is a browser of its own, started for the test
 * and closed when it ends.
 *
 * <pre>{@code
 * @ExtendWith(PuthExtension.class)
 * class HomePageTest {
 *     @Test
 *     void loads(Browser browser) {
 *         browser.visit("https://example.com").assertSee("Example Domain");
 *     }
 * }
 * }</pre>
 *
 * Rules:
 * - A test has one {@link Session}, however many browsers it starts. The first parameter of Puth starts it, so a
 *   test without one never reaches the instance. A {@code Session} parameter starts further browsers with options.
 * - The session is named after the test and grouped by its class. When the test ends it is marked as failed if
 *   the test failed, and destroyed.
 * - Options are set on an instance that the test class registers with {@code @RegisterExtension}.
 */
public class PuthExtension implements ParameterResolver, AfterEachCallback {
    private static final ExtensionContext.Namespace NAMESPACE = ExtensionContext.Namespace.create(PuthExtension.class);

    private final SessionOptions options = new SessionOptions();
    private BrowserOptions browser = new BrowserOptions();

    /** An extension to set options on, for a field with {@code @RegisterExtension}. */
    public static PuthExtension create() {
        return new PuthExtension();
    }

    /** The URL of the Puth instance. It is PUTH_INSTANCE_URL by default, or http://127.0.0.1:7345. */
    public PuthExtension instance(String url) {
        options.instance(url);
        return this;
    }

    /** Whether the instance records the tests for the GUI. On by default. */
    public PuthExtension snapshot(boolean snapshot) {
        options.snapshot(snapshot);
        return this;
    }

    /** Answers the requests of the browsers to the URL with the handler, inside the test. */
    public PuthExtension portal(String url, PortalHandler handler) {
        options.portal(url, handler);
        return this;
    }

    /** Answers every request of the portal on a thread of its own, see {@link SessionOptions#concurrent()}. */
    public PuthExtension concurrent() {
        options.concurrent();
        return this;
    }

    /** The size of the page of every browser in pixels, 1280x720 by default. */
    public PuthExtension viewport(int width, int height) {
        browser.viewport(width, height);
        return this;
    }

    /** How long a call waits for what it needs, in milliseconds. 3000 by default. */
    public PuthExtension timeout(int milliseconds) {
        browser.timeout(milliseconds);
        return this;
    }

    /** Options that every browser starts with, after the ones that were set before. */
    public PuthExtension browser(BrowserOptions options) {
        browser = browser.with(options);
        return this;
    }

    /** A further option of the context, as the server names it, like "frames". */
    public PuthExtension context(String key, Object value) {
        options.context(key, value);
        return this;
    }

    /** The options of the session of a test. An integration overrides it to add what it knows of the test. */
    protected SessionOptions options(ExtensionContext context) {
        return options.copy()
                .browser(browser)
                .name(name(context))
                .group(context.getRequiredTestClass().getName());
    }

    // The display name of a test that has none of its own is its method with the types of its parameters, which
    // say nothing about the test.
    private static String name(ExtensionContext context) {
        String name = context.getDisplayName();
        String method = context.getTestMethod().map(java.lang.reflect.Method::getName).orElse(null);

        return method != null && name.startsWith(method + "(") && name.endsWith(")") ? method : name;
    }

    @Override
    public boolean supportsParameter(ParameterContext parameter, ExtensionContext context) {
        Class<?> type = parameter.getParameter().getType();

        return type == Browser.class || type == Session.class || type == Context.class;
    }

    @Override
    public Object resolveParameter(ParameterContext parameter, ExtensionContext context) {
        Class<?> type = parameter.getParameter().getType();
        Session session = session(context);

        if (type == Session.class) {
            return session;
        }

        return type == Context.class ? session.context() : session.browser();
    }

    @Override
    public void afterEach(ExtensionContext context) {
        Session session = context.getStore(NAMESPACE).remove(Session.class, Session.class);
        if (session == null) {
            return;
        }

        context.publishReportEntry("puth.assertions", String.valueOf(session.context().getAssertionCount()));
        session.end(context.getExecutionException().isPresent());
    }

    private Session session(ExtensionContext context) {
        ExtensionContext.Store store = context.getStore(NAMESPACE);
        Session session = store.get(Session.class, Session.class);
        if (session == null) {
            session = Session.start(options(context));
            store.put(Session.class, session);
        }

        return session;
    }
}
