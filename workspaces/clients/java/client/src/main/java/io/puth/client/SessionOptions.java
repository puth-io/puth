package io.puth.client;

import io.puth.client.portal.PortalHandler;

import java.util.HashMap;
import java.util.Map;

/**
 * The options of a {@link Session}.
 */
public final class SessionOptions {
    String instance;
    String name;
    String group;
    boolean snapshot = true;
    String portalUrl;
    PortalHandler handler;
    boolean concurrent;
    final Map<String, Object> context = new HashMap<>();
    BrowserOptions browser = new BrowserOptions();

    /** The URL of the Puth instance. It is PUTH_INSTANCE_URL by default, or http://127.0.0.1:7345. */
    public SessionOptions instance(String url) {
        this.instance = url;
        return this;
    }

    /** The name of the test, which the GUI shows. */
    public SessionOptions name(String name) {
        this.name = name;
        return this;
    }

    /** What the GUI groups the test by, like its class. */
    public SessionOptions group(String group) {
        this.group = group;
        return this;
    }

    /** Whether the instance records the test for the GUI. On by default. */
    public SessionOptions snapshot(boolean snapshot) {
        this.snapshot = snapshot;
        return this;
    }

    /**
     * Answers the requests of the browsers to the URL with the handler, inside the test, and resolves paths like
     * visit("/login") against the URL.
     */
    public SessionOptions portal(String url, PortalHandler handler) {
        this.portalUrl = url.replaceAll("/+$", "");
        this.handler = handler;
        return this;
    }

    /**
     * Answers every request of the portal on a thread of its own, at any time, instead of on the thread of the
     * test while it is inside a call on a browser. A test needs it when a page must be answered while the test
     * does something else. In return what is bound to the thread of the test, like its transaction, is not the one
     * of a handler.
     */
    public SessionOptions concurrent() {
        this.concurrent = true;
        return this;
    }

    /** A further option of the context, as the server names it, like "frames". */
    public SessionOptions context(String key, Object value) {
        context.put(key, value);
        return this;
    }

    /** The options that every browser of the session starts with. */
    public SessionOptions browser(BrowserOptions options) {
        this.browser = new BrowserOptions().with(options);
        return this;
    }

    public SessionOptions copy() {
        SessionOptions copy = new SessionOptions();
        copy.instance = instance;
        copy.name = name;
        copy.group = group;
        copy.snapshot = snapshot;
        copy.portalUrl = portalUrl;
        copy.handler = handler;
        copy.concurrent = concurrent;
        copy.context.putAll(context);
        copy.browser = new BrowserOptions().with(browser);

        return copy;
    }
}
