use app::models::User;
use laravel::model::create;
use laravel::testing::prelude::*;
use puth::laravel::prelude::*;

async fn user(name: &str) -> laravel::Result<User> {
    create!(User { name, email: format!("{}@example.com", name.to_lowercase()), password: "password" }).await
}

#[puth::test]
async fn a_browser_is_logged_in_as_a_user(_app: Application, browser: Browser) -> laravel::Result<()> {
    let taylor = user("Taylor").await?;

    browser.visit("/dashboard").assert_dont_see("Dashboard").await;
    browser.login_as(&taylor).visit("/dashboard").assert_see("Dashboard of Taylor").await;

    Ok(())
}

#[puth::test]
async fn every_browser_has_its_own_user(app: Application, first: Browser) -> laravel::Result<()> {
    let (taylor, abigail) = (user("Taylor").await?, user("Abigail").await?);
    let second = app.browser().await;
    let guest = app.browser().await;

    first.login_as(&taylor).visit("/dashboard").assert_see("Dashboard of Taylor").await;
    second.login_as(&abigail).visit("/dashboard").assert_see("Dashboard of Abigail").await;
    guest.visit("/dashboard").assert_dont_see("Dashboard").await;
    first.refresh().assert_see("Dashboard of Taylor").await;

    Ok(())
}

#[puth::test]
async fn a_chain_can_change_the_user(_app: Application, browser: Browser) -> laravel::Result<()> {
    let (taylor, abigail) = (user("Taylor").await?, user("Abigail").await?);

    browser
        .login_as(&taylor)
        .visit("/dashboard")
        .assert_see("Dashboard of Taylor")
        .login_as(&abigail)
        .refresh()
        .assert_see("Dashboard of Abigail")
        .await;

    Ok(())
}

// The login is not one of the session, so only the test ends it.
#[puth::test]
async fn logout_ends_the_login(_app: Application, browser: Browser) -> laravel::Result<()> {
    let taylor = user("Taylor").await?;

    browser.login_as(&taylor).visit("/dashboard").press("Log out").assert_see("Dashboard of Taylor").await;
    browser.logout().refresh().assert_dont_see("Dashboard").await;

    Ok(())
}
