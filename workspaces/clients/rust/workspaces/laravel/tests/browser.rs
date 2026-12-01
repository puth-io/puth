use std::time::Duration;

use laravel::testing::prelude::*;
use puth::laravel::prelude::*;

#[puth::test]
async fn the_home_page_renders(_app: Application, browser: Browser) {
    browser.visit("/").assert_title("Laravel Rust").assert_see("Hello from the API").await;
}

#[puth::test]
async fn a_saved_name_is_flashed(_app: Application, browser: Browser) {
    browser.visit("/").type_("name", "Taylor").press("Save").assert_see("Hello Taylor").await;
}

#[puth::test]
async fn every_browser_has_its_own_session(app: Application, taylor: Browser) {
    let abigail = app.browser().await;

    taylor.visit("/").type_("name", "Taylor").press("Save").assert_see("Hello Taylor").await;
    abigail.visit("/").type_("name", "Abigail").press("Save").assert_see("Hello Abigail").await;

    assert_eq!(taylor.visit("/").text("#status").await, "");
}

#[puth::test]
async fn the_application_answers_between_calls(_app: Application, browser: Browser) {
    let page = browser.visit("/").assert_see("Ticks:").text("#page").await;

    let before = app::routes::ticks(&page);
    tokio::time::sleep(Duration::from_secs(1)).await;
    let answered = app::routes::ticks(&page) - before;

    // The page asks every 100ms.
    assert!(answered >= 5, "the application answered {answered} requests while the test made no call");
}

#[puth::test]
async fn the_application_answers_while_the_test_blocks(_app: Application, browser: Browser) {
    let page = browser.visit("/").assert_see("Ticks:").text("#page").await;

    let before = app::routes::ticks(&page);
    std::thread::sleep(Duration::from_secs(1));
    let answered = app::routes::ticks(&page) - before;

    assert!(answered >= 5, "the application answered {answered} requests while the test blocked its thread");
}
