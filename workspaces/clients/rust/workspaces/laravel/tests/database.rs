use app::models::Note;
use laravel::model::create;
use laravel::testing::prelude::*;
use puth::laravel::prelude::*;

// The test and the requests of its browser share one database, which is built in memory for the test.

#[puth::test]
async fn the_browser_sees_what_the_test_wrote(_app: Application, browser: Browser) -> laravel::Result<()> {
    create!(Note { body: "Written by the test" }).await?;

    browser.visit("/notes").assert_see("Written by the test").await;

    Ok(())
}

#[puth::test]
async fn the_test_sees_what_the_browser_wrote(app: Application, browser: Browser) {
    browser.visit("/notes").type_("body", "Written in the browser").press("Add").assert_see("Written in the browser").await;

    app.assert_database_has("notes", json!({ "body": "Written in the browser" })).await;
}

#[puth::test]
async fn no_test_sees_the_notes_of_another(app: Application, browser: Browser) {
    assert_eq!(browser.visit("/notes").text("ul").await, "");

    app.assert_database_empty("notes").await;
}

// The session of the browser is a row of that database too.
#[puth::test]
async fn sessions_are_stored_in_the_database(app: Application, browser: Browser) {
    browser.visit("/").type_("name", "Taylor").press("Save").assert_see("Hello Taylor").await;

    app.assert_database_count("sessions", 1).await;
}
