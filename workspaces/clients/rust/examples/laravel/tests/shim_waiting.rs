//! Waiting for what a page does a moment later. The waiting page changes 200ms after "Start" is pressed.

mod support;

use laravel::testing::prelude::*;
use puth::Browser;
use support::browser;

/// A browser on the waiting page, before and after its changes were started.
async fn waiting(started: bool) -> Browser {
    let browser = browser().await;
    browser.visit("/shim/waiting").await;
    if started {
        browser.press("Start").await;
    }

    browser
}

#[puth::test]
async fn elements_are_waited_for(_app: Application) {
    waiting(true).await.wait_for("#late").assert_see_in("#late", "Arrived").await;
    waiting(true).await.wait_for_with("#late", Some(700)).await;
    waiting(true).await.wait_until_missing("#early").assert_not_present("#early").await;
    waiting(true).await.wait_until_missing_with("#fading", Some(700)).assert_present("#fading").await;
    waiting(true).await.wait_for_not_present("#early").await;
    waiting(true).await.wait_for_not_present_with("#early", json!({ "timeout": 700 })).await;
    waiting(true).await.wait_for_link("Late link").await;
    waiting(true).await.wait_for_link_with("Late", Some(700)).await;
    waiting(true).await.wait_for_input("late_input").await;
    waiting(true).await.wait_for_input_with("late_input", Some(700)).await;

    let browser = waiting(false).await;
    fails!(browser.wait_for("#late"), "Waited 750ms for selector [#late]");
    fails!(browser.wait_for_with("#late", Some(100)), "Waited 100ms for selector [#late]");
    fails!(browser.wait_until_missing("#early"), "Waited 750ms for selector [#early]");
    fails!(browser.wait_until_missing_with("#early", Some(100)), "Waited 100ms for selector [#early]");
    fails!(browser.wait_for_not_present("#fading"), "");
    fails!(browser.wait_for_not_present_with("#fading", json!({ "timeout": 100 })), "");
    fails!(browser.wait_for_link("Late link"), "Did not see expected link [Late link] within [body].");
    fails!(browser.wait_for_link_with("Late link", Some(100)), "Did not see expected link");
    fails!(browser.wait_for_input("late_input"), "Waited 750ms for selector");
    fails!(browser.wait_for_input_with("late_input", Some(100)), "Waited 100ms for selector");
}

#[puth::test]
async fn text_is_waited_for(_app: Application) {
    waiting(true).await.wait_for_text("Arrived").await;
    waiting(true).await.wait_for_text_with(["Arrived", "Done"], Some(700), false).await;
    waiting(true).await.wait_for_text_with("arrived", None, true).await;
    waiting(true).await.wait_for_text_in("#status", "Done").await;
    waiting(true).await.wait_for_text_in_with("#status", "done", Some(700), true).await;
    waiting(true).await.wait_until_missing_text("Leaving soon").await;
    waiting(true).await.wait_until_missing_text_with("leaving soon", Some(700), true).await;
    waiting(true).await.wait_until_missing_text_in("#status", "Waiting").await;
    waiting(true).await.wait_until_missing_text_in_with("#status", "waiting", Some(700), true).await;

    let browser = waiting(false).await;
    fails!(browser.wait_for_text("Arrived"), r#"Waited 750ms for text "Arrived" in selector [body]"#);
    fails!(browser.wait_for_text_with("waiting", Some(100), false), r#"Waited 100ms for text "waiting""#);
    fails!(browser.wait_for_text_in("#status", "Done"), r#"Waited 750ms for text "Done" in selector [body #status]"#);
    // The timeout also covers finding #status, which can take longer than 100ms on a busy machine.
    fails!(browser.wait_for_text_in_with("#status", "waiting", Some(400), false), r#"Waited 400ms for text "waiting""#);
    fails!(browser.wait_until_missing_text("Leaving soon"), r#"Waited 750ms for text "Leaving soon""#);
    fails!(browser.wait_until_missing_text_with("leaving soon", Some(100), true), r#"Waited 100ms for text "leaving soon""#);
    fails!(browser.wait_until_missing_text_in("#status", "Waiting"), r#"Waited 750ms for text "Waiting" in selector [body #status]"#);
    fails!(browser.wait_until_missing_text_in_with("#status", "waiting", Some(400), true), r#"Waited 400ms for text "waiting""#);
}

#[puth::test]
async fn events_are_waited_for(_app: Application) {
    // Without a target the event is waited for on the prefix of the resolver, the body.
    waiting(true).await.wait_for_event("pinged").assert_see("Arrived").await;
    waiting(true).await.wait_for_event_with("ready-now", "window", None).assert_see("Arrived").await;
    waiting(true).await.wait_for_event_with("pinged", "#emitter", Some(700)).assert_see("Arrived").await;

    let browser = waiting(false).await;
    fails!(browser.wait_for_event_with("ready-now", "document", Some(100)), "Waited 100ms for event [ready-now]");
    fails!(browser.wait_for_event_with("pinged", "#emitter", None), "Waited 750ms for event [pinged]");
    fails!(browser.wait_for_event("pinged"), "Waited 750ms for event [pinged]");

}

#[puth::test]
async fn conditions_are_waited_for(_app: Application) {
    waiting(true).await.wait_until("window.ready === true").assert_see("Arrived").await;
    waiting(true).await.wait_until_with("(state) => document.querySelector('#status').dataset.state === state", json!(["done"]), Some("never done"), json!({ "timeout": 700 })).await;
    waiting(true).await.wait_until_attribute("#status", "innerText", "Done", "the status is never done").await;
    waiting(true).await.wait_until_attribute_with("#status", "innerText", json!(["Done", "Finished"]), "never", json!({ "timeout": 700 })).await;
    waiting(true).await.wait_until_enabled("#slow").assert_enabled("#slow").await;
    waiting(true).await.wait_until_enabled_with("#slow", json!({ "timeout": 700 })).await;
    waiting(true).await.wait_until_disabled("#fast").assert_disabled("#fast").await;
    waiting(true).await.wait_until_disabled_with("#fast", json!({ "timeout": 700 })).await;

    let browser = waiting(false).await;
    fails!(browser.wait_until_with("window.ready === true", json!([]), None, json!({ "timeout": 100 })), "Failed to wait for function to be truthy");
    fails!(browser.wait_until_with("window.ready === true", json!([]), Some("never ready"), json!({ "timeout": 100 })), "never ready");
    // The timeout also covers finding the element, which can take longer than 100ms on a busy machine.
    fails!(browser.wait_until_attribute_with("#status", "innerText", "Done", "never done", json!({ "timeout": 400 })), "never done");
    fails!(browser.wait_until_enabled_with("#slow", json!({ "timeout": 400 })), "for element to be enabled");
    fails!(browser.wait_until_disabled_with("#fast", json!({ "timeout": 400 })), "for element to be disabled");
    fails!(browser.wait_until_enabled_with("#missing", json!({ "timeout": 100 })), "Waited 100ms for selector [#missing]");
}
