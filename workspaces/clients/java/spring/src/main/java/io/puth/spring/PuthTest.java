package io.puth.spring;

import org.junit.jupiter.api.extension.ExtendWith;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Inherited;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Browser tests for a Spring Boot test: every {@code Browser} parameter of a test is a browser whose requests to
 * the application are answered inside the test.
 *
 * <pre>{@code
 * @SpringBootTest
 * @AutoConfigureMockMvc
 * @PuthTest
 * class HomePageTest {
 *     @Test
 *     void loads(Browser browser) {
 *         browser.visit("/").assertSee("Welcome");
 *     }
 * }
 * }</pre>
 *
 * The requests are answered by the MockMvc of the test if it has one, and otherwise sent to the server that
 * {@code @SpringBootTest(webEnvironment = RANDOM_PORT)} started. The rules are those of
 * {@link io.puth.client.junit.PuthExtension}.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Documented
@Inherited
@ExtendWith(PuthSpringExtension.class)
public @interface PuthTest {
    /**
     * The URL of the application for the browser. Its requests to this URL are answered inside the test, and paths
     * like visit("/login") are resolved against it. Nothing has to listen there.
     */
    String portal() default "http://localhost";

    /** The URL of the Puth instance. It is PUTH_INSTANCE_URL by default, or http://127.0.0.1:7345. */
    String instance() default "";

    /** Whether the instance records the tests for the GUI. */
    boolean snapshot() default true;

    /** The width and height of the page of every browser in pixels, 1280x720 by default. */
    int[] viewport() default {};

    /** How long a call waits for what it needs, in milliseconds. 0 keeps the default of the server, 3000. */
    int timeout() default 0;

    /**
     * Answers every request on a thread of its own, at any time, instead of on the thread of the test while it is
     * inside a call on a browser. What is bound to the thread of the test, like its transaction, is then not the
     * one of the request.
     */
    boolean concurrent() default false;
}
