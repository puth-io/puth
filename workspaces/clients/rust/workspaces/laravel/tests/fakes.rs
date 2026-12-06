use app::orders::{OrderPlaced, PackOrder, STOCK_URL, Shipping};
use laravel::event;
use laravel::http::client;
use laravel::queue;
use laravel::testing::prelude::*;
use puth::laravel::prelude::*;

// What a test replaces in its application is what the requests of its browser get, because the application answers
// them inside the test. The first test is the other half of every test after it: the same page without a
// replacement, where each of their assertions would fail.

#[puth::test]
async fn without_a_fake_the_browser_gets_the_real_thing(app: Application, browser: Browser) {
    browser
        .visit("/orders")
        .assert_see_in("#shipping", "Standard shipping")
        .assert_see_in("#stock", "Stock unknown")
        .type_("item", "Widget")
        .press("Order")
        // The listener of the event and the queued job ran.
        .assert_see_in("#log", "Order placed: Widget")
        .assert_see_in("#log", "Packed: Widget")
        .await;

    app.assert_database_count("notes", 2).await;
}

#[puth::test]
async fn the_browser_gets_a_swapped_service(app: Application, browser: Browser) {
    let shipping = app.swap(Shipping::new("Express shipping"));

    browser.visit("/orders").assert_see_in("#shipping", "Express shipping").assert_dont_see("Standard shipping").await;

    // The service of the test is the one that the request of the browser called.
    assert_eq!(shipping.asked(), ["Widget"]);
}

#[puth::test]
async fn the_browser_gets_a_faked_http_response(_app: Application, browser: Browser) {
    let http = client::fake().with("*/stock", "7");

    browser.visit("/orders").assert_see_in("#stock", "In stock: 7").assert_dont_see("Stock unknown").await;

    http.assert_sent_count(1);
    http.assert_sent(|request| request.url() == STOCK_URL);
}

#[puth::test]
async fn an_event_of_the_browser_is_faked(app: Application, browser: Browser) {
    let events = event::fake().only::<OrderPlaced>();

    browser.visit("/orders").type_("item", "Widget").press("Order").assert_see_in("#log", "Packed: Widget").await;

    events.assert_dispatched_where::<OrderPlaced>(|event| event.item == "Widget");
    events.assert_dispatched_times::<OrderPlaced>(1);
    // The fake recorded the event instead of running its listener.
    browser.assert_dont_see_in("#log", "Order placed").await;
    app.assert_database_missing("notes", json!({ "body": "Order placed: Widget" })).await;
}

#[puth::test]
async fn a_job_of_the_browser_is_faked(app: Application, browser: Browser) {
    let queue = queue::fake();

    browser.visit("/orders").type_("item", "Widget").press("Order").assert_see_in("#log", "Order placed: Widget").await;

    queue.assert_pushed_where::<PackOrder>(|job| job.item == "Widget");
    queue.assert_pushed_times::<PackOrder>(1);
    // The fake recorded the job instead of running it.
    browser.assert_dont_see_in("#log", "Packed").await;
    app.assert_database_missing("notes", json!({ "body": "Packed: Widget" })).await;
}

// A fake holds as long as its handle lives, also for the browser.
#[puth::test]
async fn a_dropped_fake_no_longer_answers_the_browser(_app: Application, browser: Browser) {
    let http = client::fake().with("*/stock", "7");
    browser.visit("/orders").assert_see_in("#stock", "In stock: 7").await;

    drop(http);
    browser.refresh().assert_see_in("#stock", "Stock unknown").await;
}
