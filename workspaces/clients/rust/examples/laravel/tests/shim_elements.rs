//! Reading and asserting what a page shows, selectors, cookies and the window.

mod support;

use laravel::testing::prelude::*;
use support::browser;

#[puth::test]
async fn text_and_attributes_are_read(_app: Application) {
    let browser = browser().await;
    browser.visit("/shim/elements").await;

    assert_eq!(browser.text("#greeting").await, "Hello World");
    assert_eq!(browser.attribute("#box", "title").await, "A box");
    assert_eq!(browser.attribute("#box", "hidden").await, false);
    assert!(browser.attribute("#box", "unknown").await.is_null());

    fails!(browser.text("#missing"), "for selector [body #missing]");
    fails!(browser.attribute("#missing", "title"), "for selector [body #missing]");
}

#[puth::test]
async fn text_is_asserted(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/elements")
        .assert_see("Hello World")
        .assert_see_with("hello world", true)
        .assert_dont_see("Hidden text")
        .assert_dont_see_with("hello world", false)
        .assert_see_in("#list", "Two")
        .assert_see_in_with("#list", "two", true)
        .assert_dont_see_in("#list", "Four")
        .assert_dont_see_in_with("#list", "two", false)
        .assert_text_is("#greeting", "Hello World")
        .assert_text_is("#greeting", "  Hello \n World ")
        .assert_see_anything_in("#list")
        .assert_see_nothing_in("#empty")
        .assert_count("#list li", 3)
        .assert_count("#list span", 0)
        .await;

    fails!(browser.assert_see("Goodbye"), "Did not see expected text [Goodbye] within element []");
    fails!(browser.assert_see_with("hello world", false), "Did not see expected text [hello world]");
    fails!(browser.assert_dont_see("Hello World"), "Saw unexpected text [Hello World] within element []");
    fails!(browser.assert_dont_see_with("hello world", true), "Saw unexpected text [hello world]");
    fails!(browser.assert_see_in("#list", "Four"), "Did not see expected text [Four] within element [#list]");
    fails!(browser.assert_see_in_with("#list", "two", false), "Did not see expected text [two] within element [#list]");
    fails!(browser.assert_dont_see_in("#list", "Two"), "Saw unexpected text [Two] within element [#list]");
    fails!(browser.assert_dont_see_in_with("#list", "two", true), "Saw unexpected text [two] within element [#list]");
    fails!(browser.assert_text_is("#greeting", "Hello"), "Expected text [Hello] in element [#greeting], but found [Hello World]");
    fails!(browser.assert_see_anything_in("#empty"), "within element [#empty]");
    fails!(browser.assert_see_nothing_in("#list"), "within element [#list]");
    fails!(browser.assert_count("#list li", 2), "Expected [2] elements matching selector [#list li], but found [3]");
    fails!(browser.assert_see_in("#missing", "Two"), "for selector [body #missing]");
}

#[puth::test]
async fn links_are_asserted(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/elements")
        // A link is seen by a part of its text, as in Dusk.
        .assert_see_link("Forms")
        .assert_see_link("New")
        .assert_see_link_with("Home", "#home-link", json!({ "timeout": 2000 }))
        .assert_dont_see_link("Missing")
        .assert_dont_see_link("/shim/forms")
        .assert_dont_see_link_with("Forms", "#home-link", json!({ "timeout": 2000 }))
        .await;

    fails!(browser.assert_see_link("Missing"), "Did not see expected link [Missing] within [body].");
    fails!(browser.assert_see_link_with("Forms", "#home-link", json!({ "timeout": 100 })), "Did not see expected link [Forms]");
    fails!(browser.assert_dont_see_link("Forms"), "Saw unexpected link [Forms] within [body].");
    fails!(browser.assert_dont_see_link_with("Home", "#home-link", json!({ "timeout": 100 })), "Saw unexpected link [Home]");
}

#[puth::test]
async fn attributes_are_asserted(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/elements")
        .assert_attribute("#box", "title", "A box")
        .assert_attribute_missing("#box", "lang")
        .assert_attribute_contains("#box", "class", "primary")
        .assert_attribute_doesnt_contain("#box", "class", "secondary")
        .assert_aria_attribute("#box", "expanded", "true")
        .assert_data_attribute("#box", "state", "open")
        .await;

    fails!(browser.assert_attribute("#box", "title", "Another"), "Did not see expected attribute [title] within element [#box]");
    fails!(browser.assert_attribute_missing("#box", "title"), "Saw unexpected attribute [title] within element [#box]");
    fails!(browser.assert_attribute_contains("#box", "class", "secondary"), "Attribute 'class' does not contain [secondary]");
    fails!(browser.assert_attribute_doesnt_contain("#box", "class", "primary"), "Attribute 'class' contains [primary]");
    fails!(browser.assert_aria_attribute("#box", "expanded", "false"), "Did not see expected attribute [aria-expanded]");
    fails!(browser.assert_data_attribute("#box", "state", "closed"), "Did not see expected attribute [data-state]");
}

#[puth::test]
async fn presence_and_visibility_are_asserted(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/elements")
        .assert_visible("#box")
        .assert_visible_with("#box", json!({ "timeout": 2000 }))
        .assert_missing("#nowhere")
        // As in Dusk, an element that is in the page but not displayed is missing.
        .assert_missing("#hidden")
        .assert_missing_with("#nowhere", json!({ "timeout": 2000 }))
        .assert_present("#hidden")
        .assert_present_with("#box", json!({ "timeout": 2000 }))
        .assert_not_present("#nowhere")
        .assert_not_present_with("#nowhere", json!({ "timeout": 2000 }))
        .await;

    fails!(browser.assert_visible("#hidden"), "for selector [body #hidden]");
    fails!(browser.assert_visible_with("#hidden", json!({ "timeout": 100 })), "Waited 100ms for selector [body #hidden]");
    fails!(browser.assert_missing("#box"), "Saw unexpected element [#box]");
    fails!(browser.assert_missing_with("#box", json!({ "timeout": 100 })), "Saw unexpected element [#box]");
    fails!(browser.assert_present("#nowhere"), "for selector [body #nowhere]");
    fails!(browser.assert_present_with("#nowhere", json!({ "timeout": 100 })), "Waited 100ms for selector [body #nowhere]");
    fails!(browser.assert_not_present("#hidden"), "");
    fails!(browser.assert_not_present_with("#hidden", json!({ "timeout": 100 })), "");
}

#[puth::test]
async fn selectors_are_resolved(_app: Application) {
    let browser = browser().await;
    browser.visit("/shim/elements").await;

    assert_eq!(browser.resolver("#box").await, "body #box");
    assert_eq!(browser.resolver("@marked").await, r#"body [puth="marked"]"#);
    assert_eq!(browser.text("@marked").await, "Marked");
    assert_eq!(browser.text(".note").await, "Scoped note");

    browser.set_resolver_prefix("#scoped").assert_count(".note", 1).await;
    assert_eq!(browser.resolver(".note").await, "#scoped .note");
    fails!(browser.text("#box"), "for selector [#scoped #box]");

    browser.set_resolver_prefix("body").set_resolver_page_elements(json!({ "@title": "h1" })).assert_see_in("@title", "Elements").await;
    assert_eq!(browser.resolver("@title").await, "body h1");

    fails!(browser.resolver("li[]"), "can not end with");
}

#[puth::test]
async fn timeouts_are_changed(_app: Application) {
    let browser = browser().await;
    browser.visit("/shim/elements").await;

    fails!(browser.set_timeout(150).wait_for("#nowhere"), "Waited 150ms");
    fails!(browser.set_timeout_multiplier(10).wait_for_with("#nowhere", Some(20)), "Waited 200ms");
}

#[puth::test]
async fn the_page_is_scrolled(_app: Application) {
    let browser = browser().await;
    browser.visit("/shim/elements").await;

    assert_eq!(browser.evaluate("window.scrollY").await, 0);
    let point = browser.clickable_point("#box").await;
    assert!(point["x"].as_f64().unwrap() > 0.0 && point["y"].as_f64().unwrap() > 0.0, "{point}");
    let offset = browser.clickable_point_with("#box", json!({ "x": 1, "y": 1 })).await;
    assert!(offset["x"].as_f64().unwrap() < point["x"].as_f64().unwrap(), "{offset} {point}");

    assert!(browser.scroll_into_view("#far").evaluate("window.scrollY").await.as_f64().unwrap() > 1000.0);
    assert_eq!(browser.scroll_to("#greeting").evaluate("window.scrollY < 1000").await, true);
    assert!(browser.scroll_to("#far").evaluate("window.scrollY").await.as_f64().unwrap() > 1000.0);

    fails!(browser.scroll_into_view("#nowhere"), "for selector [body #nowhere]");
    fails!(browser.scroll_to("#nowhere"), "for selector [body #nowhere]");
    fails!(browser.clickable_point("#nowhere"), "for selector [body #nowhere]");
    fails!(browser.clickable_point("#hidden"), "");
}

#[puth::test]
async fn the_window_is_sized(_app: Application) {
    let browser = browser().await;
    browser.visit("/shim/elements").disable_fit_on_failure().enable_fit_on_failure().await;

    assert_eq!(browser.viewport().await, json!({ "width": 1280, "height": 720 }));
    assert_eq!(browser.resize(800, 600).viewport().await, json!({ "width": 800, "height": 600 }));
    assert!(browser.fit_content().viewport().await["height"].as_u64().unwrap() > 3000);

    let bounds = browser.set_bounds(json!({ "width": 900, "height": 700 })).bounds().await;
    assert_eq!((&bounds["width"], &bounds["height"]), (&json!(900), &json!(700)), "{bounds}");
    let moved = browser.move_(40, 30).bounds().await;
    assert_eq!((&moved["left"], &moved["top"]), (&json!(40), &json!(30)), "{moved}");
    let maximized = browser.maximize().bounds().await;
    assert_ne!(maximized["width"], 900, "{maximized}");

    let frame = browser.within_iframe("#frame").await;
    fails!(frame.viewport(), "Calling [viewport] on an iframe is not supported");
    fails!(frame.resize(1, 1), "Calling [resize] on an iframe is not supported");
    fails!(frame.bounds(), "Calling [bounds] on an iframe is not supported");
    fails!(frame.set_bounds(json!({})), "Calling [setBounds] on an iframe is not supported");
    fails!(frame.move_(1, 1), "Calling [move] on an iframe is not supported");
    fails!(frame.maximize(), "Calling [maximize] on an iframe is not supported");
}

#[puth::test]
async fn a_screenshot_is_taken(_app: Application) {
    let browser = browser().await;
    browser.visit("/shim/elements").await;

    assert!(browser.screenshot().await.starts_with(b"\x89PNG"));
    assert!(browser.screenshot_with(json!({ "type": "jpeg" })).await.starts_with(&[0xff, 0xd8]));

    fails!(browser.screenshot_with(json!({ "type": "bmp" })), "");
    fails!(browser.within_iframe("#frame").await.screenshot(), "Calling [screenshot] on a frame");
}

#[puth::test]
async fn cookies_are_set_read_and_deleted(app: Application) {
    let browser = browser().await;
    let url = app.config().app.url.clone();
    browser.visit("/shim/elements").await;

    browser
        .set_cookie(json!([{ "name": "theme", "value": "dark", "url": url }, { "name": "lang", "value": "en", "url": url }]))
        .assert_has_cookie("theme")
        .assert_cookie_value("theme", "dark")
        .assert_cookie_missing("currency")
        .await;
    assert_eq!(browser.get_cookie_by_name("theme").await["value"], "dark");
    assert!(browser.get_cookie_by_name("currency").await.is_null());

    fails!(browser.assert_has_cookie("currency"), "Did not find expected cookie [currency]");
    fails!(browser.assert_cookie_missing("theme"), "Found unexpected cookie [theme]");
    fails!(browser.assert_cookie_value("theme", "light"), "but expected [light]");

    browser.delete_cookie("theme").assert_cookie_missing("theme").assert_has_cookie("lang").await;
    browser.delete_cookie(json!([{ "name": "lang" }])).assert_cookie_missing("lang").await;

    let frame = browser.within_iframe("#frame").await;
    fails!(frame.set_cookie(json!([])), "on a frame is currently not supported");
    fails!(frame.delete_cookie("lang"), "on a frame is currently not supported");
    fails!(frame.get_cookie_by_name("lang"), "on a frame is currently not supported");
}
