//! Typing, choosing and pressing, and the assertions about fields. The Vue assertions read the same page.

mod support;

use laravel::testing::prelude::*;
use support::browser;

#[puth::test]
async fn text_is_typed(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/forms")
        .type_("name", "Abigail")
        .assert_input_value("name", "Abigail")
        .assert_see_in("#echo", "Abigail")
        .append("name", " Otwell")
        .assert_input_value("name", "Abigail Otwell")
        .type_slowly("bio", "Slow")
        .type_slowly_with("bio", "Slower", 5)
        .assert_input_value("bio", "Slower")
        .append_slowly("bio", " and")
        .append_slowly_with("bio", " on", 5)
        .assert_input_value("bio", "Slower and on")
        .clear("bio")
        .assert_input_value("bio", "")
        .assert_input_value_is_not("name", "Taylor")
        .await;

    assert_eq!(browser.input_value("name").await, "Abigail Otwell");
    assert_eq!(browser.value("#name").await, "Abigail Otwell");
    assert_eq!(browser.set_value("#name", "Set").value("#name").await, "Set");

    fails!(browser.type_("locked", "Text"), "Element [locked] is not actionable");
    fails!(browser.type_("missing", "Text"), "for selector [");
    fails!(browser.type_slowly("missing", "Text"), "for selector [");
    fails!(browser.type_slowly_with("locked", "Text", 5), "is not actionable");
    fails!(browser.append("locked", "Text"), "is not actionable");
    fails!(browser.append_slowly("missing", "Text"), "for selector [");
    fails!(browser.append_slowly_with("locked", "Text", 5), "is not actionable");
    fails!(browser.clear("locked"), "is not actionable");
    fails!(browser.assert_input_value("name", "Taylor"), "Expected value [Taylor] for the [name] input does not equal the actual value [Set]");
    fails!(browser.assert_input_value_is_not("name", "Set"), "for the [name] input");
    fails!(browser.input_value("missing"), "for selector [");
    fails!(browser.value("#missing"), "for selector [body #missing]");
    fails!(browser.set_value("#missing", "Text"), "for selector [body #missing]");
}

#[puth::test]
async fn keys_are_sent(_app: Application) {
    let browser = browser().await;

    browser.visit("/shim/forms").keys("#name", ["{end}", "!"]).assert_input_value("name", "Taylor!").await;
    browser.keys("#name", ["{enter}"]).assert_see_in("#key", "Enter").assert_see_in("#sent", "Sent").await;

    fails!(browser.keys("#missing", ["a"]), "for selector [body #missing]");
}

#[puth::test]
async fn boxes_are_checked(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/forms")
        .assert_not_checked("terms")
        .assert_checked("newsletter")
        .assert_checked_with("newsletter", Some("weekly"))
        .assert_not_checked_with("terms", Some("yes"))
        .assert_indeterminate("#partial")
        .check("terms")
        .assert_checked("terms")
        .check("terms")
        .assert_checked("terms")
        .uncheck("terms")
        .assert_not_checked("terms")
        .check_with("terms", Some("yes"))
        .assert_checked("terms")
        .uncheck_with("newsletter", Some("weekly"))
        .assert_not_checked("newsletter")
        .await;

    fails!(browser.assert_checked("newsletter"), "Expected checkbox [newsletter] to be checked, but it wasn't");
    fails!(browser.assert_checked_with("newsletter", Some("weekly")), "Expected checkbox [newsletter] to be checked");
    fails!(browser.assert_not_checked("terms"), "Checkbox [terms] was unexpectedly checked");
    fails!(browser.assert_not_checked_with("terms", Some("yes")), "Checkbox [terms] was unexpectedly checked");
    fails!(browser.assert_indeterminate("newsletter"), "");
    fails!(browser.assert_indeterminate_with("terms", Some("yes")), "Checkbox [terms] was unexpectedly checked");
    fails!(browser.check("missing"), "for selector [");
    fails!(browser.check_with("terms", Some("no")), "for selector [");
    fails!(browser.uncheck("missing"), "for selector [");
    fails!(browser.uncheck_with("terms", Some("no")), "for selector [");

    browser.uncheck("#partial").assert_indeterminate_with("#partial", None).await;
}

#[puth::test]
async fn radios_are_selected(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/forms")
        .assert_radio_selected("plan", "pro")
        .assert_radio_not_selected_with("plan", Some("free"))
        .radio("plan", "free")
        .assert_radio_selected("plan", "free")
        .assert_radio_not_selected_with("plan", Some("pro"))
        .await;

    fails!(browser.assert_radio_selected("plan", "pro"), "Expected radio [plan] to be selected, but it wasn't");
    fails!(browser.assert_radio_not_selected_with("plan", Some("free")), "Radio [plan] was unexpectedly selected");
    fails!(browser.assert_radio_not_selected("plan"), "Radio [plan] was unexpectedly selected");
    fails!(browser.radio("plan", "enterprise"), "for selector [");

    browser.radio("plan", "pro").assert_radio_not_selected("plan").await;
}

#[puth::test]
async fn options_are_selected(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/forms")
        .assert_selected("size", "m")
        .assert_not_selected("size", "l")
        .select_with("size", "l")
        .assert_selected("size", "l")
        .assert_not_selected("size", "m")
        .select_with("tags", ["a", "c"])
        .assert_selected("tags", ["a", "c"])
        .assert_not_selected("tags", "b")
        .assert_select_has_options("size", ["s", "m", "l"])
        .assert_select_has_option("size", "xl")
        .assert_select_missing_options("size", ["xs", "xxl"])
        .assert_select_missing_option("size", "xs")
        .await;

    assert_eq!(browser.resolve_select_options("size").await, ["s", "m", "l", "xl"]);
    // Without a value, one of the options is selected.
    let selected = browser.select("size").value("select[name=size]").await;
    assert!(["s", "m", "l", "xl"].contains(&selected.as_str()), "{selected}");

    browser.select_with("size", "l").await;
    fails!(browser.assert_selected("size", "m"), "Expected value [m] to be selected for [size], but it wasn't");
    fails!(browser.assert_not_selected("size", "l"), "Unexpected value [l] selected for [size]");
    fails!(browser.assert_select_has_options("size", ["s", "xs"]), "Expected options [s,xs] for selection field [size] to be available");
    fails!(browser.assert_select_has_option("size", "xs"), "Expected options [xs] for selection field [size]");
    fails!(browser.assert_select_missing_options("size", ["xs", "s"]), "Unexpected options [xs,s] for selection field [size]");
    fails!(browser.assert_select_missing_option("size", "s"), "Unexpected options [s] for selection field [size]");
    fails!(browser.select("missing"), "for selector [");
    fails!(browser.select_with("missing", "s"), "for selector [");
    fails!(browser.resolve_select_options("missing"), "for selector [");
}

#[puth::test]
async fn buttons_are_pressed(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/forms")
        .press("Save")
        .assert_see_in("#saved", "Saved Taylor")
        .press("Reset")
        .assert_input_value("name", "")
        .press("send")
        .assert_see_in("#sent", "Sent")
        .assert_button_enabled("Save")
        .assert_button_disabled("Archive")
        .assert_enabled("name")
        .assert_disabled("locked")
        .await;

    fails!(browser.press("Delete"), "Unable to locate button [Delete]");
    fails!(browser.press("Archive"), "Element [Archive] is not actionable");
    fails!(browser.assert_button_enabled("Archive"), "Expected button [Archive] to be enabled, but it wasn't");
    fails!(browser.assert_button_disabled("Save"), "Expected button [Save] to be disabled, but it wasn't");
    fails!(browser.assert_button_enabled("Delete"), "Unable to locate button [Delete]");
    fails!(browser.assert_enabled("locked"), "Expected element [locked] to be enabled, but it wasn't");
    fails!(browser.assert_disabled("name"), "Expected element [name] to be disabled, but it wasn't");

    browser.visit("/shim/waiting").press_and_wait_for("Work").assert_button_enabled("Work").await;
    fails!(browser.press_and_wait_for("Delete"), "Unable to locate button [Delete]");
}

#[puth::test]
async fn values_focus_and_presence_of_fields_are_asserted(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/forms")
        .assert_value("#name", "Taylor")
        .assert_value_is_not("#name", "Abigail")
        .click("#name")
        .assert_focused("name")
        .assert_not_focused("email")
        .assert_input_present("bio")
        .assert_input_present_with("size", Some(100))
        .assert_input_missing("phone")
        .assert_input_missing_with("phone", Some(100))
        .await;

    fails!(browser.assert_value("#name", "Abigail"), "Did not see expected value [Abigail] within element [#name]");
    fails!(browser.assert_value_is_not("#name", "Taylor"), "Saw unexpected value [Taylor] within element [#name]");
    fails!(browser.assert_focused("email"), "Expected element [email] to be focused, but it wasn't");
    fails!(browser.assert_not_focused("name"), "Expected element [name] not to be focused, but it was");
    fails!(browser.assert_input_present("phone"), "for selector");
    fails!(browser.assert_input_present_with("phone", Some(100)), "Waited 100ms");
    fails!(browser.assert_input_missing("bio"), "Saw unexpected element");
    fails!(browser.assert_input_missing_with("bio", Some(100)), "Saw unexpected element");
}

#[puth::test]
async fn the_state_of_a_vue_component_is_asserted(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/forms")
        .assert_vue_with("count", 3, Some("#profile"))
        .assert_vue_with("user.role", "admin", Some("#profile"))
        .assert_vue_is_not_with("count", 4, Some("#profile"))
        .assert_vue_contains_with("items", "b", Some("#profile"))
        .assert_vue_doesnt_contain_with("items", "c", Some("#profile"))
        .assert_vue_does_not_contain_with("items", "c", Some("#profile"))
        .press("Save")
        .assert_vue_with("count", 4, Some("#profile"))
        .assert_vue_contains_with("items", "c", Some("#profile"))
        .await;
    assert_eq!(browser.vue_attribute(Some("#profile"), "items").await, json!(["a", "b", "c"]));

    fails!(browser.assert_vue_with("count", 3, Some("#profile")), "Vue attribute for key [count] mismatched");
    fails!(browser.assert_vue_is_not_with("count", 4, Some("#profile")), "Vue attribute for key [count] should not equal [4]");
    fails!(browser.assert_vue_contains_with("items", "d", Some("#profile")), "is not an array that contains [d]");
    fails!(browser.assert_vue_contains_with("count", 4, Some("#profile")), "is not an array that contains [4]");
    fails!(browser.assert_vue_doesnt_contain_with("items", "c", Some("#profile")), "should not contain [c]");
    fails!(browser.assert_vue_does_not_contain_with("items", "c", Some("#profile")), "should not contain [c]");
    fails!(browser.vue_attribute(Some("#missing"), "count"), "");

    // Without a selector the component is the one of the prefix of the resolver.
    browser
        .set_resolver_prefix("#profile")
        .assert_vue("count", 4)
        .assert_vue_is_not("count", 3)
        .assert_vue_contains("items", "a")
        .assert_vue_doesnt_contain("items", "d")
        .assert_vue_does_not_contain("items", "d")
        .await;
    assert_eq!(browser.vue_attribute(None, "count").await, 4);

    fails!(browser.assert_vue("count", 3), "Vue attribute for key [count] mismatched");
    fails!(browser.assert_vue_is_not("count", 4), "should not equal [4]");
    fails!(browser.assert_vue_contains("items", "d"), "is not an array that contains [d]");
    fails!(browser.assert_vue_doesnt_contain("items", "a"), "should not contain [a]");
    fails!(browser.assert_vue_does_not_contain("items", "a"), "should not contain [a]");
}
