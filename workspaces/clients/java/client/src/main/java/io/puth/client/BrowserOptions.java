package io.puth.client;

import io.puth.client.portal.PortalHandler;

import java.util.HashMap;
import java.util.Map;

/**
 * The options of a browser. What is not set keeps the default of the session, and then of the server.
 */
public final class BrowserOptions {
    final Map<String, Object> launch = new HashMap<>();
    final Map<String, Object> shim = new HashMap<>();
    PortalHandler handler;

    /** The size of the page in pixels, 1280x720 by default. */
    public BrowserOptions viewport(int width, int height) {
        return launch("defaultViewport", Map.of("width", width, "height", height));
    }

    /** Whether the browser runs without a window. On by default. */
    public BrowserOptions headless(boolean headless) {
        return launch("headless", headless);
    }

    /** How long a call waits for what it needs, like an element or a text, in milliseconds. 3000 by default. */
    public BrowserOptions timeout(int milliseconds) {
        return shim("timeout", milliseconds);
    }

    /** What a timeout that is passed to a call is multiplied with to get milliseconds. 1 by default. */
    public BrowserOptions timeoutMultiplier(int multiplier) {
        return shim("timeoutMultiplier", multiplier);
    }

    /** The selector that every selector of a call is searched in. It is body by default. */
    public BrowserOptions resolverPrefix(String selector) {
        // The server replaces the resolver as a whole, so this repeats its other defaults.
        return shim("resolver", Map.of("prefix", selector, "finder", "puth", "elements", Map.of()));
    }

    /** Whether the window grows to the size of the page before the screenshot of a failed test. On by default. */
    public BrowserOptions fitOnFailure(boolean fit) {
        return shim("fitOnFailure", fit);
    }

    /** Whether a call waits until its element can be used, for example until nothing covers it. On by default. */
    public BrowserOptions actionability(boolean actionability) {
        return shim("actionability", actionability);
    }

    /** The handler that answers this browser instead of the one of the session. */
    public BrowserOptions portal(PortalHandler handler) {
        this.handler = handler;
        return this;
    }

    /** A launch option of the browser, as Puppeteer names it. */
    public BrowserOptions launch(String key, Object value) {
        launch.put(key, value);
        return this;
    }

    /** An option of the Browser, as the server names it. */
    public BrowserOptions shim(String key, Object value) {
        shim.put(key, value);
        return this;
    }

    /** A copy of these options, with those of the other set after them. */
    public BrowserOptions with(BrowserOptions other) {
        BrowserOptions merged = new BrowserOptions();
        merged.launch.putAll(launch);
        merged.shim.putAll(shim);
        merged.handler = handler;
        if (other != null) {
            merged.launch.putAll(other.launch);
            merged.shim.putAll(other.shim);
            if (other.handler != null) {
                merged.handler = other.handler;
            }
        }

        return merged;
    }
}
