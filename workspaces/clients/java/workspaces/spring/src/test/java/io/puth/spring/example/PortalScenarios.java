package io.puth.spring.example;

import io.puth.client.remote.Browser;
import org.junit.jupiter.api.Test;

/**
 * Browser tests that reach the application only through portal. Subclasses
 * choose how portal requests are answered: MockMvc or a running server.
 */
abstract class PortalScenarios {
    @Test
    void shows_the_home_page(Browser browser) {
        browser.visit("/")
                .assertSee("Spring Boot Example Home");
    }

    @Test
    void follows_links(Browser browser) {
        browser.visit("/pages")
                .clickLink("Contact form")
                .assertPathIs("/pages/form");
    }

    @Test
    void submits_a_form(Browser browser) {
        browser.visit("/pages/form")
                .type("#name", "Ada <Lovelace>")
                .press("Send")
                .assertSee("Hello, Ada <Lovelace>");
    }

    @Test
    void keeps_the_query_string(Browser browser) {
        browser.visit("/pages/search?q=browser+tests")
                .assertSee("Results for browser tests");
    }

    @Test
    void sends_json_bodies_from_scripts(Browser browser) {
        browser.visit("/pages/script")
                .assertSee("Echo: {\"name\":\"Ada\"}");
    }

    @Test
    void gives_every_browser_its_own_session(Browser first, Browser second) {
        first.visit("/pages/form").type("#name", "Ada").press("Send").assertSee("Hello, Ada");
        second.visit("/pages").assertDontSee("Hello, Ada");
    }
}
