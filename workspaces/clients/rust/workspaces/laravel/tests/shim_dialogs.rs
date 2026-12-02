//! Alerts, confirmations and prompts.

mod support;

use laravel::testing::prelude::*;
use support::browser;

#[puth::test]
async fn dialogs_are_answered(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/dialogs")
        .press("Alert")
        .wait_for_dialog()
        .assert_dialog_opened("Saved!")
        .accept_dialog()
        .assert_see_in("#result", "Alert closed")
        .press("Confirm")
        .assert_dialog_opened("Are you sure?")
        .accept_dialog()
        .assert_see_in("#result", "Confirmed: true")
        .press("Confirm")
        .dismiss_dialog()
        .assert_see_in("#result", "Confirmed: false")
        .press("Prompt")
        .type_in_dialog("Tay")
        .type_in_dialog("lor")
        .accept_dialog()
        .assert_see_in("#result", "Prompted: Taylor")
        .press("Prompt")
        .accept_dialog_with(Some("Abigail"))
        .assert_see_in("#result", "Prompted: Abigail")
        .press("Prompt")
        .dismiss_dialog()
        .assert_see_in("#result", "Prompted: null")
        .await;

    fails!(browser.press("Alert").assert_dialog_opened("Deleted!"), "Expected dialog message [Deleted!] does not equal actual message [Saved!]");
    browser.accept_dialog_with(None).assert_see_in("#result", "Alert closed").await;
}
