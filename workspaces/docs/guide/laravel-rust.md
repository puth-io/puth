---
title: Laravel Rust integration
description: Browser tests for a Laravel Rust application that answers the browser inside the test.
---

# Laravel Rust integration

::: warning Beta
The Laravel Rust integration is tested in CI, but its API may still change.
:::

The `laravel` feature of the [Rust client](./rust) connects it to [Laravel Rust](https://laravel.com/rust). A test takes its `Application` next to its browsers, and the application answers the requests of those browsers inside the test process, through [portal](./portal). The tests need no running server, and the browser sees the database, the sessions and the fakes of the test.

<div class="steps">

## Install the crate

Add `puth` with the `laravel` feature to the dev-dependencies of your application:

```sh
cargo add --dev puth --features laravel
```

The feature needs Laravel Rust 0.2 and the Rust version that Laravel Rust asks for, which is newer than the 1.85 of the client alone.

## Start the server

Run a Puth server as described in [Getting started](./getting-started#start-the-server). Tests connect to `http://127.0.0.1:7345`; set `PUTH_INSTANCE_URL` to use another instance.

## Write a test

`#[puth::test]` replaces `#[laravel::test]`. Paths like `/notes` are resolved against the `APP_URL` of the application:

```rust
use laravel::testing::prelude::*;
use puth::laravel::prelude::*;

#[puth::test]
async fn a_note_is_added(app: Application, browser: Browser) {
    browser.visit("/notes").type_("body", "Buy milk").press("Add").assert_see("Buy milk").await;

    app.assert_database_has("notes", json!({ "body": "Buy milk" })).await;
}
```

## Run your tests

```sh
cargo test
```

Open the Puth GUI to follow each test while it runs.

</div>

## How a test runs

A `#[puth::test]` that takes an `Application` is a `#[laravel::test]`, so the application is created as for any other test of yours. Arguments of the attribute are passed on to `#[laravel::test]`:

```rust
fn second_application() -> Application {
    app::testing::configure().with_env("APP_NAME", "Second").create()
}

#[puth::test(app = second_application)]
async fn the_name_is_shown(_app: Application, browser: Browser) {
    browser.visit("/").assert_see("Second").await;
}
```

The browser reaches the application of its own test, also when tests run in parallel. Requests to other URLs than `APP_URL`, like a CDN, load normally. The application answers whenever the test awaits, also between calls on the browser, so a page that polls keeps getting answers. Server-sent events, long polling and WebSockets do not work through the application of the test; see the [limits of portal](./portal#limits).

Everything else about a browser is described under [Rust client](./rust): [chains](./rust#chains), [method names](./rust#method-names), [optional parameters](./rust#optional-parameters) and [failures](./rust#failures).

## Shared state

The test and the requests of its browser use the same application, so they share what the test set up:

```rust
use app::models::Note;
use laravel::model::create;
use laravel::testing::prelude::*;
use puth::laravel::prelude::*;

#[puth::test]
async fn the_browser_sees_what_the_test_wrote(_app: Application, browser: Browser) -> laravel::Result<()> {
    create!(Note { body: "Written by the test" }).await?;

    browser.visit("/notes").assert_see("Written by the test").await;

    Ok(())
}
```

This also holds for what the test changes in its application, such as the time:

```rust
#[puth::test]
async fn the_browser_sees_the_time_of_the_test(app: Application, browser: Browser) {
    let year = laravel::now().year();
    app.travel(2.years());

    browser.visit("/").assert_see(format!("Year {}", year + 2)).await;
}
```

### Fakes and swapped services

A fake that the test starts, and a service that it swaps, are those of the requests of its browser too:

```rust
#[puth::test]
async fn the_browser_gets_a_faked_http_response(app: Application, browser: Browser) {
    let http = client::fake().with("*/stock", "7");
    app.swap(Shipping::new("Express shipping"));

    browser.visit("/orders").assert_see("In stock: 7").assert_see("Express shipping").await;

    http.assert_sent_count(1);
}
```

The same holds for `event::fake()`, `queue::fake()`, `mail::fake()` and the other fakes of Laravel: the browser triggers what the fake records. A fake lasts as long as its handle, so keep it in a variable while the browser needs it, and swap a service before the browser makes the requests that use it.

A database in a file is shared between the tests of a run. Give every test a database of its own, for example SQLite in memory with `DATABASE_URL=sqlite::memory:` and `refresh_database()` in the test configuration of the application.

## Several browsers

Every `Browser` argument is a browser with a session of its own. `app.browser()` starts another one inside the test, and takes the [browser options](./rust#browsers) before the `await`:

```rust
#[puth::test]
async fn every_browser_has_its_own_session(app: Application, ada: Browser) {
    let grace = app.browser().viewport(1024, 600).await;

    ada.visit("/").type_("name", "Ada").press("Save").assert_see("Hello Ada").await;
    grace.visit("/").type_("name", "Grace").press("Save").assert_see("Hello Grace").await;
}
```

## Act as a user

`browser.acting_as(&user)` makes the requests of a browser those of a user, without the login form. It is what `acting_as` is for a request of a test, and needs nothing in the application:

```rust
use app::models::User;
use laravel::model::create;
use laravel::testing::prelude::*;
use puth::laravel::prelude::*;

#[puth::test]
async fn the_dashboard_greets_the_user(_app: Application, browser: Browser) -> laravel::Result<()> {
    let user = create!(User { name: "Ada", email: "ada@example.com", password: "password" }).await?;

    browser.acting_as(&user).visit("/dashboard").assert_see("Dashboard of Ada").await;

    Ok(())
}
```

`acting_as` is part of a chain, so one chain can change the user, and every browser has its own:

```rust
first.acting_as(&ada).visit("/dashboard").assert_see("Dashboard of Ada").await;
second.acting_as(&grace).visit("/dashboard").assert_see("Dashboard of Grace").await;
```

This is not a login in the session, so the logout of the application does not end it. `browser.guest()` does, and leaves a login in the session of the browser as it is.

## Example application

[`workspaces/clients/rust/workspaces/laravel`](https://github.com/puth-io/puth/tree/master/workspaces/clients/rust/workspaces/laravel) in the Puth repository is a Laravel Rust application with Inertia and Vue. Its tests cover pages, forms and sessions, the shared database, fakes and swapped services, `acting_as` with several browsers, validation errors, and every browser method once passing and once failing. Use it as a starting point or to check your setup.
