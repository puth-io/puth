package io.puth.spring.example;

import io.puth.client.PuthException;
import io.puth.client.Session;
import org.junit.jupiter.api.function.Executable;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.fail;

/**
 * For the tests of the browser methods, which each call a method once so that it passes and once so that it fails.
 * Their browsers have a short timeout, so that a call that is meant to fail does so quickly.
 */
final class Shim {
    private Shim() {
    }

    /**
     * The call has to fail, with the given text in its message:
     *
     * <pre>{@code
     * fails(() -> browser.click("#missing"), "for selector");
     * }</pre>
     *
     * An assertion that does not hold is an AssertionError and a call that the instance can't run a PuthException.
     * Anything else, like a ClassCastException of the client, is not the failure that was asked for.
     */
    static void fails(Executable call, String message) {
        Throwable thrown = null;
        try {
            call.execute();
        } catch (AssertionError | PuthException e) {
            thrown = e;
        } catch (Throwable e) {
            fail("the call failed with something else than an assertion or a PuthException", e);
        }

        if (thrown == null) {
            fail("the call should have failed with \"" + message + "\"");
        } else if (thrown.getMessage() == null || !thrown.getMessage().contains(message)) {
            fail("the call failed without \"" + message + "\": " + thrown.getMessage(), thrown);
        }
    }

    /** The URL of the application of the test, without a slash at the end. */
    static String url(Session session) {
        return session.portalUrl().replaceAll("/+$", "");
    }

    /** A field of an object that the instance returned. */
    static Object field(Object value, String name) {
        return assertInstanceOf(Map.class, value, () -> value + " is not an object with \"" + name + "\"").get(name);
    }

    static double number(Object value) {
        return assertInstanceOf(Number.class, value, () -> value + " is not a number").doubleValue();
    }

    /** A list that the instance returned. It is an array when all of its items are scalars, and a List otherwise. */
    static List<?> list(Object value) {
        return value instanceof Object[] ? Arrays.asList((Object[]) value) : assertInstanceOf(List.class, value, () -> value + " is not a list");
    }
}
