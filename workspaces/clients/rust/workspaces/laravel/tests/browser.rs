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
    let abigail = app.browser().viewport(1024, 600).await;
    assert_eq!(abigail.viewport().await["width"], 1024);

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

fn first_application() -> Application {
    app::testing::configure().with_env("APP_NAME", "First").create()
}

fn second_application() -> Application {
    app::testing::configure().with_env("APP_NAME", "Second").create()
}

// Tests run in parallel, and the browser of each is answered by the application of that test.
#[puth::test(app = first_application)]
async fn a_browser_reaches_the_application_of_its_test(_app: Application, browser: Browser) {
    for _ in 0..5 {
        assert_eq!(browser.visit("/").text("#name").await, "First");
    }
}

#[puth::test(app = second_application)]
async fn a_browser_reaches_the_application_of_its_own_test(_app: Application, browser: Browser) {
    for _ in 0..5 {
        assert_eq!(browser.visit("/").text("#name").await, "Second");
    }
}

// What the test changes in its application, like the time, is what the browser gets.
#[puth::test]
async fn the_browser_sees_the_time_of_the_test(app: Application, browser: Browser) {
    let year = laravel::now().year();
    app.travel(2.years());

    browser.visit("/").assert_see(format!("Year {}", year + 2)).await;
}
