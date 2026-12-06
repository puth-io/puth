package io.puth.spring.example;

import io.puth.client.remote.Browser;
import io.puth.spring.PuthTest;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;

import static io.puth.spring.example.Shim.fails;

/** Alerts, confirmations and prompts. */
@SpringBootTest
@AutoConfigureMockMvc
@PuthTest(timeout = 750)
class ShimDialogsTests {
    @Test
    void dialogs_are_answered(Browser browser) {
        browser.visit("/shim/dialogs")
                .press("Alert")
                .waitForDialog()
                .assertDialogOpened("Saved!")
                .acceptDialog()
                .assertSeeIn("#result", "Alert closed")
                .press("Confirm")
                .assertDialogOpened("Are you sure?")
                .acceptDialog()
                .assertSeeIn("#result", "Confirmed: true")
                .press("Confirm")
                .dismissDialog()
                .assertSeeIn("#result", "Confirmed: false")
                .press("Prompt")
                .typeInDialog("A")
                .typeInDialog("da")
                .acceptDialog()
                .assertSeeIn("#result", "Prompted: Ada")
                .press("Prompt")
                .acceptDialog("Grace")
                .assertSeeIn("#result", "Prompted: Grace")
                .press("Prompt")
                .dismissDialog()
                .assertSeeIn("#result", "Prompted: null");

        fails(() -> browser.press("Alert").assertDialogOpened("Deleted!"), "Expected dialog message [Deleted!] does not equal actual message [Saved!]");
        browser.acceptDialog(null).assertSeeIn("#result", "Alert closed");
    }
}
