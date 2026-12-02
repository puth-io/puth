//! Navigation, the URL, pages and frames.

mod support;

use std::time::{Duration, Instant};

use laravel::testing::prelude::*;
use support::browser;

#[puth::test]
async fn visit_opens_a_url(_app: Application) {
    let browser = browser().await;

    browser.visit("/shim/elements").assert_path_is("/shim/elements").await;
    browser.blank().await;
    assert_eq!(browser.url().await, "about:blank");

    fails!(browser.visit("http://127.0.0.1:1/"), "net::ERR_");
}

#[puth::test]
async fn the_content_of_a_page_is_set(_app: Application) {
    let browser = browser().await;

    browser.set_content("<title>Set</title><h1>Content</h1>").assert_title("Set").assert_see("Content").await;
    browser.set_content_with("<h1>Again</h1>", json!({ "waitUntil": "load" })).assert_see("Again").assert_dont_see("Content").await;

    fails!(browser.set_content_with("<h1>Never</h1>", json!({ "waitUntil": "never" })), "");
}

#[puth::test]
async fn the_history_is_walked(_app: Application) {
    let browser = browser().await;

    browser.visit("/shim/elements").visit("/shim/forms").back().assert_path_is("/shim/elements").await;
    browser.forward().assert_path_is("/shim/forms").await;
    browser.back_with(json!({ "waitUntil": "load" })).assert_path_is("/shim/elements").await;
    browser.forward_with(json!({ "waitUntil": "load" })).assert_path_is("/shim/forms").await;

    browser.type_("name", "Changed").assert_input_value("name", "Changed").refresh().assert_input_value("name", "Taylor").await;
    browser.type_("name", "Changed").refresh_with(json!({ "waitUntil": "load" })).assert_input_value("name", "Taylor").await;
}

#[puth::test]
async fn the_parts_of_the_url_are_read(app: Application) {
    let browser = browser().await;
    let url = app.config().app.url.trim_end_matches('/').to_owned();
    let (scheme, authority) = url.split_once("://").unwrap();
    let (host, port) = authority.split_once(':').unwrap_or((authority, "80"));

    browser.visit("/shim/elements?page=2").await;

    assert_eq!(browser.url().await, format!("{url}/shim/elements?page=2"));
    assert_eq!(browser.scheme().await, scheme);
    assert_eq!(browser.host().await, host);
    assert_eq!(browser.port().await, port);
    assert_eq!(browser.path().await, "/shim/elements");
    assert_eq!(browser.title().await, "Elements - Puth");
    assert!(browser.content().await.contains("<h1>Elements</h1>"));

    browser.assert_scheme_is(scheme).assert_scheme_is_not("ftp").assert_host_is(host).assert_host_is_not("example.com").await;
    browser.assert_port_is(port).assert_port_is_not("1").await;

    fails!(browser.assert_scheme_is("ftp"), "does not equal expected scheme [ftp]");
    fails!(browser.assert_scheme_is_not(scheme), "should not equal the actual value");
    fails!(browser.assert_host_is("example.com"), "does not equal expected host [example.com]");
    fails!(browser.assert_host_is_not(host), "should not equal the actual value");
    fails!(browser.assert_port_is("1"), "does not equal expected port [1]");
    fails!(browser.assert_port_is_not(port), "should not equal the actual value");
}

#[puth::test]
async fn the_title_and_the_url_are_asserted(app: Application) {
    let browser = browser().await;
    let url = app.config().app.url.trim_end_matches('/').to_owned();

    browser
        .visit("/shim/elements")
        .assert_title("Elements - Puth")
        .assert_title_contains("Elements")
        .assert_url_is("/shim/elements")
        .assert_url_is(format!("{url}/shim/elements"))
        .assert_url_is_with("/shim/elements", json!({ "timeout": 100 }))
        .await;

    fails!(browser.assert_title("Forms"), "Expected title [Forms] does not equal actual title [Elements - Puth]");
    fails!(browser.assert_title_contains("Forms"), "Did not see expected value [Forms] within title");
    fails!(browser.assert_url_is("/shim/forms"), "does not equal expected URL [/shim/forms]");
    fails!(browser.assert_url_is_with("/shim/forms", json!({ "timeout": 100 })), "does not equal expected URL");
}

#[puth::test]
async fn the_path_is_asserted(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/elements")
        .assert_path_is("/shim/elements")
        .assert_path_is("/shim/*")
        .assert_path_is_not("/shim/forms")
        .assert_path_begins_with("/shim")
        .assert_path_ends_with("/elements")
        .assert_path_contains("im/el")
        .await;

    fails!(browser.assert_path_is("/shim/forms"), "does not equal expected path [/shim/forms]");
    fails!(browser.assert_path_is_not("/shim/elements"), "should not equal the actual value");
    fails!(browser.assert_path_begins_with("/forms"), "does not begin with expected path [/forms]");
    fails!(browser.assert_path_ends_with("/forms"), "does not end with expected path [/forms]");
    fails!(browser.assert_path_contains("forms"), "does not contain the expected string [forms]");
}

#[puth::test]
async fn the_query_string_and_the_fragment_are_asserted(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/elements?page=2&sort=name#details")
        .assert_query_string_has("page")
        .assert_query_string_has_with("sort", Some("name"))
        .assert_query_string_has_with("sort", None)
        .assert_query_string_missing("filter")
        .assert_fragment_is("details")
        .assert_fragment_is("det*")
        .assert_fragment_begins_with("det")
        .assert_fragment_is_not("summary")
        .await;

    fails!(browser.assert_query_string_has("filter"), "Did not see expected query string parameter [filter]");
    fails!(browser.assert_query_string_has_with("page", Some("3")), "had value [2], but expected [3]");
    fails!(browser.assert_query_string_missing("page"), "Found unexpected query string parameter [page]");
    fails!(browser.assert_fragment_is("summary"), "does not equal expected fragment [summary]");
    fails!(browser.assert_fragment_begins_with("sum"), "does not begin with expected fragment [sum]");
    fails!(browser.assert_fragment_is_not("details"), "Actual fragment [details]");
}

#[puth::test]
async fn a_change_of_the_location_is_waited_for(_app: Application) {
    let browser = browser().await;

    browser.visit("/shim/waiting").press("Go").wait_for_location("/shim/elements").assert_query_string_has("from").await;
    browser.visit("/shim/waiting").press("Go").wait_for_location_with("/shim/elements", Some(700)).await;

    fails!(browser.wait_for_location("/shim/forms"), "does not equal expected URL [/shim/forms]");
    fails!(browser.wait_for_location_with("/shim/forms", Some(100)), "does not equal expected URL [/shim/forms]");
}

#[puth::test]
async fn pages_are_listed_and_switched_to(_app: Application) {
    let browser = browser().await;

    browser.visit("/shim/elements").click("#new-tab").await;
    let pages = loop {
        let pages = browser.open_pages().await;
        if pages.as_array().is_some_and(|pages| pages.len() == 2) {
            break pages;
        }
        browser.pause(50).await;
    };
    assert_eq!(pages[0], json!({ "index": 0, "url": browser.url().await, "title": "Elements - Puth" }));

    // A page that the page opened is not answered by the application: the portal is attached to a new page some
    // time after it was created, which its first request and a visit right after it can both be ahead of.
    let second = browser.on_page(1).await;
    second.set_content("<h1>Second page</h1>").assert_see("Second page").await;
    assert!(second.is_page().await);
    browser.assert_path_is("/shim/elements").assert_dont_see("Second page").await;

    fails!(browser.on_page(5), "There is no open page with index [5]");
}

#[puth::test]
async fn a_frame_is_a_browser_of_its_own(_app: Application) {
    let browser = browser().await;

    let frame = browser.visit("/shim/elements").within_iframe("#frame").await;
    frame.assert_see("Inside the frame").assert_input_value("inner", "Framed").assert_dont_see("Elements").await;
    assert!(!frame.is_page().await);
    assert!(browser.is_page().await);

    fails!(browser.within_iframe("#box"), "has no frame attached");
    fails!(browser.within_iframe("#missing"), "for selector [body #missing]");
    fails!(frame.refresh(), "Calling [refresh] on an iframe is not supported");
    fails!(frame.back(), "Calling [back] on an iframe is not supported");
    fails!(frame.forward(), "Calling [forward] on an iframe is not supported");
}

#[puth::test]
async fn a_clone_is_the_same_page(_app: Application) {
    let browser = browser().await;

    let clone = browser.visit("/shim/forms").clone_browser().await;
    clone.type_("name", "Abigail").await;

    browser.assert_input_value("name", "Abigail").await;
}

#[puth::test]
async fn scripts_run_in_the_page(_app: Application) {
    let browser = browser().await;
    browser.visit("/shim/elements").await;

    assert_eq!(browser.evaluate("document.title").await, "Elements - Puth");
    assert_eq!(browser.evaluate(["1 + 1", "2 + 2"]).await, json!([2, 4]));
    assert_eq!(browser.evaluate_with("(a, b) => a + b", [1, 2]).await, 3);
    browser.assert_script("document.querySelectorAll('li').length === 3").assert_script_with("document.title", "Elements - Puth").await;
    browser.assert_source_has("<h1>Elements</h1>").assert_source_missing("<h1>Forms</h1>").await;

    fails!(browser.evaluate("(() => { throw new Error('boom') })()"), "boom");
    fails!(browser.evaluate_with("() => { throw new Error('boom') }", json!([])), "boom");
    fails!(browser.assert_script("1 === 2"), "JavaScript expression [1 === 2] mismatched");
    fails!(browser.assert_script_with("document.title", "Forms"), "JavaScript expression [document.title] mismatched");
    fails!(browser.assert_source_has("<h1>Forms</h1>"), "Did not find expected source code");
    fails!(browser.assert_source_missing("<h1>Elements</h1>"), "Found unexpected source code");
}

#[puth::test]
async fn a_pause_waits_and_quit_ends_the_browser(_app: Application) {
    let browser = browser().await;
    browser.visit("/shim/elements").await;

    let started = Instant::now();
    browser.pause(300).await;
    assert!(started.elapsed() >= Duration::from_millis(300));

    browser.quit().await;
    assert!(browser.title().result().await.is_err());
}
