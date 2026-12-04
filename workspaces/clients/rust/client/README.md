# Puth Rust client

Browser tests for Rust with [Puth](https://puth.io). The tests drive a real Chrome through a Puth instance, and every
test is recorded with its commands, snapshots and network requests for the Puth GUI.

```rust
use puth::Browser;

#[puth::test]
async fn the_page_loads(browser: Browser) {
    browser.visit("https://example.com").assert_see("Example Domain").await;
}
```

## Installation

```bash
cargo add --dev puth
```

The crate needs Rust 1.85 or newer. The `laravel` feature needs the Rust that Laravel Rust asks for, which is newer.

The tests need a running Puth instance. Start one with Docker or npm:

```bash
docker run -it --rm -p 127.0.0.1:7345:7345 ghcr.io/puth-io/puth
```

```bash
npm install --global puth
puth start
```

Tests connect to `http://127.0.0.1:7345`. Set `PUTH_INSTANCE_URL` to use another instance.

## Writing tests

`#[puth::test]` goes on an `async fn` and replaces `#[test]`. Every `Browser` argument is a browser of its own, started
for the test and closed when the test returned or panicked. A test that fails is marked as failed on the instance.

```rust
use puth::Browser;

#[puth::test]
async fn two_visitors(first: Browser, second: Browser) {
    first.visit("https://example.com").assert_title("Example Domain").await;
    second.visit("https://example.com/missing").assert_dont_see("Example Domain").await;
}
```

Use `puth::test::browser()` to start a browser inside the test, which also takes options:

```rust
#[puth::test]
async fn a_small_screen() {
    let browser = puth::test::browser().viewport(390, 844).timeout(2000).await;

    browser.visit("https://example.com").assert_see("Example Domain").await;
}
```

Browsers default to a viewport of 1280x720. Timeouts are in milliseconds.

### Chains

Calls on a browser are lazy. They build a chain that runs in order once it is awaited and stops at the first step that
fails. A method that returns a value ends the chain with that value.

```rust
browser
    .visit("https://example.com/login")
    .type_("email", "taylor@example.com")
    .type_("password", "secret")
    .press("Log in")
    .assert_path_is("/dashboard")
    .await;

let heading = browser.text("h1").await;
```

A chain that is never awaited does nothing, and the compiler warns about it.

Methods are named like those of the other Puth clients, in snake case: `assertSee` is `assert_see`. `type` is a keyword
in Rust, so it is `type_`.

### Optional parameters

Rust has no optional parameters, so a method that has them comes in two forms. The plain one takes the required
parameters, and the one that ends in `_with` takes all of them:

```rust
browser.wait_for(".result").await;
browser.wait_for_with(".result", Some(10_000)).await;

browser.assert_see("welcome").await;
browser.assert_see_with("welcome", true).await; // ignores case
```

### Failures

Puth is a testing tool, so awaiting panics when a step fails. The message names the step and the line of the test that
added it. Call `.result()` before the await to get a `puth::Result` instead:

```rust
if browser.wait_for_with(".cookie-banner", Some(500)).result().await.is_ok() {
    browser.press("Accept").await;
}
```

## Laravel

With the `laravel` feature, a test of a [Laravel Rust](https://crates.io/crates/laravel-rust) application takes the
`Application` next to its browsers. The application answers the requests of the browsers inside the test process, so it
needs no running server, and the browser sees the database, the sessions and the fakes of the test.

```toml
[dev-dependencies]
puth = { version = "0.1", features = ["laravel"] }
```

```rust
use laravel::testing::prelude::*;
use puth::laravel::prelude::*;

#[puth::test]
async fn a_note_is_added(app: Application, browser: Browser) {
    browser.visit("/notes").type_("body", "Buy milk").press("Add").assert_see("Buy milk").await;

    app.assert_database_has("notes", json!({ "body": "Buy milk" })).await;
}
```

Paths like `/notes` are resolved against the `APP_URL` of the application. Such a test is a `#[laravel::test]`, and
arguments of `#[puth::test]` are passed on to it. `app.browser()` starts another browser.

`login_as` makes the requests of a browser those of a user, without the login form:

```rust
#[puth::test]
async fn the_dashboard_greets_the_user(_app: Application, browser: Browser) -> laravel::Result<()> {
    let user = create!(User { name: "Taylor", email: "taylor@example.com", password: "password" }).await?;

    browser.login_as(&user).visit("/dashboard").assert_see("Dashboard of Taylor").await;

    Ok(())
}
```

This is not a login in the session, so the logout of the application does not end it. `browser.logout()` does.

The [example application](https://github.com/puth-io/puth/tree/master/workspaces/clients/rust/workspaces/laravel) has
tests for the database, logins, validation and Inertia pages.

## Other applications

The portal answers the requests of the browser from the test process for any application. Give a context the URL of the
application and a handler that turns an `http::Request` into an `http::Response`:

```rust
use puth::Context;
use puth::portal::{Handler, Response};

let handler = Handler::new(|request| async move {
    Response::new(format!("You asked for {}", request.uri().path()).into_bytes())
});

let context = Context::create("http://127.0.0.1:7345").portal("http://app.test", handler).await;
let browser = context.create_browser().await;

browser.visit("/hello").assert_see("You asked for /hello").await;

context.destroy().await;
```

## Without the attribute

`Context` is what `#[puth::test]` uses. With it, the test names itself and ends the context:

```rust
use puth::Context;

#[tokio::test]
async fn the_page_loads() {
    let context = Context::create("http://127.0.0.1:7345").test("the_page_loads", "example").await;
    let browser = context.create_browser().await;

    browser.visit("https://example.com").assert_see("Example Domain").await;

    context.destroy().await;
}
```

A test that panics before `destroy` leaves its context open, which is why the attribute is the better choice.

## License

MIT
