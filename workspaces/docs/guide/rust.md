---
title: Rust client
description: Write browser tests in Rust with the puth crate and #[puth::test].
---

# Rust client

::: warning Beta
The Rust client is tested in CI, but its API may still change.
:::

The [`puth` crate](https://crates.io/crates/puth) drives a browser from `cargo test`. Its `Browser` methods are generated from the server source, like those of the other clients, and `#[puth::test]` gives a test its browsers and ends them with the test. For a [Laravel Rust](https://laravel.com/rust) application, see the [Laravel Rust integration](./laravel-rust).

<div class="steps">

## Install the crate

```sh
cargo add --dev puth
```

The crate needs Rust 1.85 or newer.

## Start the server

Run a Puth server as described in [Getting started](./getting-started#start-the-server). Tests connect to `http://127.0.0.1:7345`; set `PUTH_INSTANCE_URL` to use another instance.

## Write a test

`#[puth::test]` goes on an `async fn` and replaces `#[test]`:

```rust
use puth::Browser;

#[puth::test]
async fn the_page_loads(browser: Browser) {
    browser.visit("https://playground.puth.dev").assert_see("Puth").await;
}
```

## Run your tests

```sh
cargo test
```

Open the Puth GUI to follow each test while it runs. Tests are listed by their name and grouped by their module.

</div>

## Browsers

Every `Browser` argument of a test is a browser of its own, started for the test and closed when the test returned or panicked. A test that panics or returns an `Err` is marked as failed on the instance.

```rust
use puth::Browser;

#[puth::test]
async fn two_visitors(first: Browser, second: Browser) {
    first.visit("https://example.com").assert_title("Example Domain").await;
    second.visit("https://example.com/missing").assert_dont_see("Example Domain").await;
}
```

`puth::test::browser()` starts a browser inside the test. Set its options before the `await`:

```rust
#[puth::test]
async fn a_small_screen() {
    let browser = puth::test::browser().viewport(390, 844).timeout(2000).await;

    browser.visit("https://example.com").assert_see("Example Domain").await;
}
```

| Option | Default | Sets |
| --- | --- | --- |
| `viewport(width, height)` | 1280x720 | The size of the page in pixels. |
| `headless(bool)` | `true` | Whether the browser runs without a window. |
| `timeout(milliseconds)` | 3000 | How long a call waits for what it needs, like an element or a text. |
| `timeout_multiplier(factor)` | 1 | What a timeout passed to a call is multiplied with; 1000 makes those timeouts seconds. |
| `resolver_prefix(selector)` | `body` | The selector that every [resolved selector](./selectors-and-resolvers) is searched in. |
| `fit_on_failure(bool)` | `true` | Whether the window grows to the page before the screenshot of a failed test. |
| `actionability(bool)` | `true` | Whether [actions wait](./waiting-and-sync#automatic-waiting) until their element can be used. |
| `option(key, value)` | | A launch option of the browser, as Puppeteer names it. |
| `browser_option(key, value)` | | An option of the returned `Browser`, as the server names it. |

## Chains

Calls on a browser are lazy. They build a chain that runs in order once it is awaited and stops at the first step that fails. A method that returns a value ends the chain with that value:

```rust
browser
    .visit("https://app.test/login")
    .type_("email", "ada@example.com")
    .type_("password", "secret")
    .press("Log in")
    .assert_path_is("/dashboard")
    .await;

let heading = browser.text("h1").await;
```

A chain that is never awaited does nothing, and the compiler warns about it.

## Method names

Methods are named like those of the other clients, in snake case: `assertSee` is `assert_see`. This documentation writes them that way while the Rust client is selected. Three names differ:

| Other clients | Rust | Why |
| --- | --- | --- |
| `type` | `type_` | `type` is a keyword. |
| `move` | `move_` | `move` is a keyword. |
| `clone` | `clone_browser` | `clone` is what `Clone` provides. |

`value(selector)` reads a value and `set_value(selector, value)` sets it.

## Optional parameters

Rust has no optional parameters, so a method that has them comes in two forms. The plain one takes the required parameters, and the one that ends in `_with` takes all of them:

```rust
browser.wait_for(".result").await;
browser.wait_for_with(".result", Some(10_000)).await;

browser.assert_see("welcome").await;
browser.assert_see_with("welcome", true).await; // ignores case
```

Signatures in this documentation mark optional parameters with `?`. Pass them to the `_with` form: `Some(value)` or `None` for a timeout or a selector, and `serde_json::json!` for options, arrays and objects:

```rust
use serde_json::json;

browser.click_with(Some("#save"), json!({ "force": true })).await;
browser.set_cookie(json!([{ "name": "theme", "value": "dark", "url": "https://app.test" }])).await;
```

## Failures

Puth is a testing tool, so awaiting panics when a step fails. The message names the step and the line of the test that added it. Call `.result()` before the `await` to get a `puth::Result` instead:

```rust
if browser.wait_for_with(".cookie-banner", Some(500)).result().await.is_ok() {
    browser.press("Accept").await;
}
```

`puth::Error` has the step, its location and an `ErrorKind`: a failed assertion with what was expected, an error of the server such as an element that was not found, or an instance that could not be reached.

## Recording

The GUI and [snapshots](./ci-cd) show what a context recorded: its commands, the DOM of its pages, console output and requests. The Rust client turns recording on for every context, so each `#[puth::test]` shows up in the GUI. A [context of your own](#without-the-attribute) records as well; `Context::create(url).snapshot(false)` turns it off, unless the server runs in debug mode, which records everything.

## Answer requests from the test

[Portal](./portal) lets the test process answer the requests of the browser, so an application needs no server of its own and shares its state with the test. Give a context the URL of the application and a handler that turns an `http::Request` into an `http::Response`:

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

Paths like `/hello` are resolved against the URL of the portal. Requests to other URLs load normally. A handler finds the browser that sent a request as the `puth::portal::BrowserId` extension of the request, which equals `browser.id()`. The handler is asked while the test awaits, not while it blocks its thread, and it answers each request with one whole response; see the [limits of portal](./portal#limits). The [Laravel Rust integration](./laravel-rust) is built on this.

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

A test that panics before `context.destroy()` leaves its context open, which is why the attribute is the better choice.

| Call | Does |
| --- | --- |
| `Context::create(url)` | Creates a context once it is awaited. `.test(name, group)`, `.snapshot(false)`, `.portal(url, handler)` and `.option(key, value)` go before the `await`; `option` takes any of the [context options](/api/context). |
| `context.create_browser()` | Starts a browser, with the options of [Browsers](#browsers). |
| `context.test_failed()` | Marks the test as failed, which is how the GUI lists it. |
| `context.destroy()` | Closes the browsers of the context and ends its recording. |
| `context.assertion_count()` | How many assertions passed on the server. |

The API of the crate is documented on [docs.rs](https://docs.rs/puth).
