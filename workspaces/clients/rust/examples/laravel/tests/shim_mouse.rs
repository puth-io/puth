//! Clicks, the mouse and dragging.

mod support;

use laravel::testing::prelude::*;
use support::browser;

#[puth::test]
async fn elements_are_clicked(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/mouse")
        .click("#target")
        .assert_see_in("#clicks", "Clicks: 1")
        .click_with(Some("#target"), json!({ "count": 2 }))
        .assert_see_in("#clicks", "Clicks: 3")
        .assert_see_in("#double", "Double clicks: 1")
        // Without a selector the click goes to where the mouse is.
        .click_with(None, json!({}))
        .assert_see_in("#clicks", "Clicks: 4")
        .click_link("Click me")
        .assert_fragment_is("clicked")
        .click_link_with("Target", "button")
        .assert_see_in("#clicks", "Clicks: 5")
        .click_at_xpath("//button[@id='target']")
        .assert_see_in("#clicks", "Clicks: 6")
        .await;

    fails!(browser.click("#missing"), "for selector [body #missing]");
    fails!(browser.click_with(Some("#missing"), json!({})), "for selector [body #missing]");
    fails!(browser.click_link("Not a link"), "for selector");
    fails!(browser.click_link_with("Click me", "button"), "for selector");
    fails!(browser.click_at_xpath("//button[@id='missing']"), "for selector");
}

#[puth::test]
async fn a_point_is_clicked(_app: Application) {
    let browser = browser().await;
    browser.visit("/shim/mouse").await;

    let point = browser.clickable_point("#target").await;
    let (x, y) = (point["x"].as_f64().unwrap() as i64, point["y"].as_f64().unwrap() as i64);

    browser.click_at_point(x, y).assert_see_in("#clicks", "Clicks: 1").assert_see_in("#point", format!("Point: {x},{y}")).await;
    // A click next to the button is not one on it.
    browser.click_at_point(1, 1).assert_see_in("#clicks", "Clicks: 1").assert_see_in("#point", "Point: 1,1").await;
}

#[puth::test]
async fn other_buttons_and_keys_are_used(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/mouse")
        .double_click("#target")
        .assert_see_in("#double", "Double clicks: 1")
        .double_click_with(None)
        .assert_see_in("#double", "Double clicks: 2")
        .right_click("#target")
        .assert_see_in("#right", "Right clicks: 1")
        .right_click_with(None)
        .assert_see_in("#right", "Right clicks: 2")
        .control_click("#target")
        .assert_see_in("#control", "Control clicks: 1")
        .control_click_with(None)
        .assert_see_in("#control", "Control clicks: 2")
        .mouseover("#hover")
        .assert_see_in("#hovered", "Hovered: yes")
        .await;

    fails!(browser.double_click("#missing"), "for selector [body #missing]");
    fails!(browser.double_click_with(Some("#missing")), "for selector [body #missing]");
    fails!(browser.right_click("#missing"), "for selector [body #missing]");
    fails!(browser.right_click_with(Some("#missing")), "for selector [body #missing]");
    fails!(browser.control_click("#missing"), "for selector [body #missing]");
    fails!(browser.control_click_with(Some("#missing")), "for selector [body #missing]");
    fails!(browser.mouseover("#missing"), "for selector [body #missing]");
}

#[puth::test]
async fn the_mouse_is_held_and_released(_app: Application) {
    let browser = browser().await;

    browser
        .visit("/shim/mouse")
        .click_and_hold("#target")
        .assert_see_in("#held", "Held: yes")
        .release_mouse()
        .assert_see_in("#held", "Held: no")
        .click_and_hold_with(None)
        .assert_see_in("#held", "Held: yes")
        .release_mouse()
        .assert_see_in("#held", "Held: no")
        .await;

    fails!(browser.click_and_hold("#missing"), "for selector [body #missing]");
    fails!(browser.click_and_hold_with(Some("#missing")), "for selector [body #missing]");
}

#[puth::test]
async fn elements_are_dragged(_app: Application) {
    let browser = browser().await;

    browser.visit("/shim/mouse").drag("#draggable", "#dropzone").assert_see_in("#dropped", "Dropped: yes").await;

    browser.drag_offset("#handle", 30, 20).assert_text_is("#delta", "Delta: 30,20").await;
    browser.drag_right("#handle", 25).assert_text_is("#delta", "Delta: 25,0").await;
    browser.drag_left("#handle", 25).assert_text_is("#delta", "Delta: -25,0").await;
    browser.drag_down("#handle", 15).assert_text_is("#delta", "Delta: 0,15").await;
    browser.drag_up("#handle", 15).assert_text_is("#delta", "Delta: 0,-15").await;

    fails!(browser.drag("#missing", "#dropzone"), "for selector [body #missing]");
    fails!(browser.drag("#draggable", "#missing"), "for selector [body #missing]");
    fails!(browser.drag_offset("#missing", 1, 1), "for selector [body #missing]");
    fails!(browser.drag_right("#missing", 1), "for selector [body #missing]");
    fails!(browser.drag_left("#missing", 1), "for selector [body #missing]");
    fails!(browser.drag_down("#missing", 1), "for selector [body #missing]");
    fails!(browser.drag_up("#missing", 1), "for selector [body #missing]");
}
