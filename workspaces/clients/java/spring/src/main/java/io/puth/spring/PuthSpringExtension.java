package io.puth.spring;

import io.puth.client.BrowserOptions;
import io.puth.client.SessionOptions;
import io.puth.client.junit.PuthExtension;
import io.puth.client.portal.PortalHandler;
import org.junit.jupiter.api.extension.ExtensionContext;
import org.junit.platform.commons.support.AnnotationSupport;
import org.springframework.context.ApplicationContext;
import org.springframework.test.context.junit.jupiter.SpringExtension;
import org.springframework.test.web.servlet.MockMvc;

import java.net.URI;

/**
 * The extension behind {@link PuthTest}. It finds how the application of the test is reached: through its MockMvc,
 * or over HTTP when the test started a server.
 */
public class PuthSpringExtension extends PuthExtension {
    @Override
    protected SessionOptions options(ExtensionContext context) {
        SessionOptions options = super.options(context);

        PuthTest annotation = AnnotationSupport.findAnnotation(context.getRequiredTestClass(), PuthTest.class)
                .orElseThrow(() -> new IllegalStateException("PuthSpringExtension is registered by @PuthTest, which "
                        + context.getRequiredTestClass().getName() + " does not have."));
        if (!annotation.instance().isEmpty()) {
            options.instance(annotation.instance());
        }
        options.snapshot(annotation.snapshot());
        if (annotation.concurrent()) {
            options.concurrent();
        }

        BrowserOptions browser = new BrowserOptions();
        if (annotation.viewport().length == 2) {
            browser.viewport(annotation.viewport()[0], annotation.viewport()[1]);
        } else if (annotation.viewport().length != 0) {
            throw new IllegalStateException("The viewport of @PuthTest is a width and a height.");
        }
        if (annotation.timeout() > 0) {
            browser.timeout(annotation.timeout());
        }

        return options.browser(browser).portal(annotation.portal(), handler(SpringExtension.getApplicationContext(context)));
    }

    private static PortalHandler handler(ApplicationContext application) {
        MockMvc mockMvc = application.getBeanProvider(MockMvc.class).getIfAvailable();
        if (mockMvc != null) {
            return new MockMvcPortalHandler(mockMvc);
        }

        // Set by a test that started a server, like @SpringBootTest(webEnvironment = RANDOM_PORT).
        String port = application.getEnvironment().getProperty("local.server.port");
        if (port != null) {
            return PortalHandler.forward(URI.create("http://localhost:" + port));
        }

        throw new IllegalStateException("@PuthTest found no way to reach the application: add @AutoConfigureMockMvc "
                + "to the test, or start a server with @SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT).");
    }
}
