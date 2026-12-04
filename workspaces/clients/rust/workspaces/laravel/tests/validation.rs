use laravel::testing::prelude::*;
use puth::laravel::prelude::*;

#[puth::test]
async fn a_valid_form_is_saved(app: Application, browser: Browser) {
    browser
        .visit("/register")
        .type_("name", "Taylor")
        .type_("email", "taylor@example.com")
        .type_("age", "30")
        .check("terms")
        .press("Register")
        .wait_for_text("Registered Taylor")
        .assert_see_in("#members", "Taylor (taylor@example.com)")
        .assert_input_value("name", "")
        .assert_missing(".error")
        .await;

    app.assert_database_has("members", json!({ "email": "taylor@example.com", "age": 30 })).await;
}

#[puth::test]
async fn an_invalid_form_shows_its_errors_and_keeps_the_input(app: Application, browser: Browser) {
    browser
        .visit("/register")
        .type_("name", "A name that is far too long")
        .type_("email", "not an email")
        .type_("age", "17")
        .press("Register")
        .wait_for("#error-name")
        .assert_see_in("#error-name", "20")
        .assert_see_in("#error-email", "email")
        .assert_see_in("#error-age", "18")
        .assert_visible("#error-terms")
        .assert_input_value("name", "A name that is far too long")
        .assert_input_value("email", "not an email")
        .assert_missing("#status")
        .assert_path_is("/register")
        .await;

    app.assert_database_empty("members").await;

    // Fixing the fields one by one removes their errors.
    browser.type_("name", "Taylor").type_("age", "18").check("terms").press("Register").wait_until_missing("#error-name").await;
    browser.assert_missing("#error-age").assert_missing("#error-terms").assert_visible("#error-email").await;

    app.assert_database_empty("members").await;
}

#[puth::test]
async fn an_email_can_only_register_once(app: Application, browser: Browser) -> laravel::Result<()> {
    use app::models::Member;
    use laravel::model::create;

    create!(Member { name: "Taylor", email: "taylor@example.com", age: 30 }).await?;

    browser
        .visit("/register")
        .assert_see_in("#members", "Taylor (taylor@example.com)")
        .type_("name", "Another Taylor")
        .type_("email", "taylor@example.com")
        .type_("age", "40")
        .check("terms")
        .press("Register")
        .wait_for("#error-email")
        .assert_missing("#error-name")
        .assert_dont_see("Another Taylor")
        .await;

    app.assert_database_count("members", 1).await;

    Ok(())
}

#[puth::test]
async fn an_empty_form_is_not_saved(app: Application, browser: Browser) {
    browser.visit("/register").press("Register").wait_for(".error").assert_visible("#error-name").assert_visible("#error-email").await;

    app.assert_database_empty("members").await;
}
