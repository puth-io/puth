package io.puth.client;

import io.puth.client.remote.Browser;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * A session is the context of one test on the instance, with the browsers of the test.
 *
 * Rules:
 * - {@link #start} creates the context, {@link #browser} starts a browser in it and {@link #end} marks it as
 *   failed when the test failed and destroys it. {@link io.puth.client.junit.PuthExtension} does all three.
 * - Every browser has a session of its own in Chrome, a viewport of 1280x720 and the timeouts of the server
 *   unless its options say otherwise.
 * - With a portal, a path like "/login" that a browser visits is resolved against the URL of the portal. Its rules
 *   are in Portal.
 */
public final class Session implements AutoCloseable {
    private static final List<String> PORTAL_CAPABILITIES = List.of("portal-socket", "portal-browser-id");

    private final Context context;
    private final SessionOptions options;
    private final Portal portal;
    private boolean ended;

    private Session(Context context, SessionOptions options, Portal portal) {
        this.context = context;
        this.options = options;
        this.portal = portal;
    }

    public static Session start() {
        return start(new SessionOptions());
    }

    /** Starts the session of a test. End it with {@link #end}. */
    public static Session start(SessionOptions given) {
        SessionOptions options = given.copy();
        String instance = options.instance;
        if (instance == null || instance.isEmpty()) {
            instance = System.getenv().getOrDefault("PUTH_INSTANCE_URL", "http://127.0.0.1:7345");
        }

        Map<String, Object> create = new HashMap<>(options.context);
        create.putIfAbsent("snapshot", options.snapshot);
        if (options.name != null) {
            Map<String, Object> test = new HashMap<>();
            test.put("name", options.name);
            if (options.group != null) {
                test.put("group", options.group);
            }
            create.putIfAbsent("test", test);
        }
        if (options.group != null) {
            create.putIfAbsent("group", options.group);
        }
        if (options.portalUrl != null) {
            create.put("portal", true);
            create.put("supports", Map.of("portal", Map.of("urlPrefixes", List.of(options.portalUrl))));
        }

        Context context = Context.create(instance, create);
        if (options.portalUrl == null) {
            return new Session(context, options, null);
        }

        try {
            List<String> capabilities = context.capabilities();
            if (!capabilities.containsAll(PORTAL_CAPABILITIES)) {
                throw new PuthException("The portal needs a newer Puth instance: " + instance + " lacks one of the capabilities "
                        + String.join(", ", PORTAL_CAPABILITIES) + ".");
            }
            Portal portal = Portal.connect(context.client(), context.getBaseUrl(), context.getId(), options.portalUrl, options.concurrent);
            context.portal = portal;

            return new Session(context, options, portal);
        } catch (RuntimeException e) {
            // The context exists already, so it is ended like one of a test.
            try {
                context.destroy();
            } catch (RuntimeException ignored) {
            }
            throw e;
        }
    }

    /** The context of the test on the instance, for what a browser does not have, like handoff(browser). */
    public Context context() {
        return context;
    }

    /** The URL of the portal, which paths are resolved against, or null. */
    public String portalUrl() {
        return portal == null ? null : portal.url;
    }

    /** Starts a browser. */
    public Browser browser() {
        return browser(null);
    }

    /** Starts a browser. Its options come after those of the session. */
    public Browser browser(BrowserOptions given) {
        BrowserOptions merged = options.browser.with(given);
        merged.launch.putIfAbsent("defaultViewport", Map.of("width", 1280, "height", 720));

        Browser browser = context.createBrowserShim(merged.launch, merged.shim);
        if (portal != null) {
            portal.handle(browser.getId(), merged.handler != null ? merged.handler : options.handler);
        }

        return browser;
    }

    /**
     * Ends the session: marks the context as failed when the test failed, and destroys it. Throws the first
     * exception of a concurrent portal handler, unless the test failed already.
     */
    public void end(boolean failed) {
        if (ended) {
            return;
        }
        ended = true;

        // No request of a browser is answered anymore, so these calls don't go through the portal.
        context.portal = null;
        try {
            boolean handlerFailed = portal != null && !portal.errors.isEmpty();
            if (failed || handlerFailed) {
                context.testFailed();
            }
            context.destroy();
            if (!failed && handlerFailed) {
                Throwable error = portal.errors.get(0);
                if (error instanceof Error) {
                    throw (Error) error;
                }
                throw error instanceof RuntimeException ? (RuntimeException) error : new PuthException("A portal handler threw: " + error, error);
            }
        } finally {
            if (portal != null) {
                portal.close();
            }
        }
    }

    /** Ends the session of a test that did not fail. */
    @Override
    public void close() {
        end(false);
    }
}
