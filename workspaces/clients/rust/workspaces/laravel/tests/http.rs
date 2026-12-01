use laravel::testing::prelude::*;

#[laravel::test]
async fn the_home_page_renders(app: Application) {
    app.get("/").await.assert_ok().assert_see("Laravel Rust");
}

#[laravel::test]
async fn a_saved_name_is_flashed(app: Application) {
    let saved = app.post("/name").form([("name", "Taylor")]).await;
    saved.assert_redirect_to("/");

    app.get("/").with_cookies_from(&saved).await.assert_see("Hello Taylor");
}
