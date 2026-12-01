# Rust client and Laravel Rust

Handover written on 2026-12-02, at `6ad472a` on branch `feat/rust-client`. The work started on 2026-12-01, the day
Laravel Rust was announced. Everything below is committed; nothing is pushed. Paused before the next step, the
generator.

Goal: one crate, `puth`, for plain Rust and for Rust frameworks, with Laravel Rust first. Ease of setup and ease of
use decide. Puth is a testing tool, so failures panic.

## What exists

| Where | What |
| --- | --- |
| `workspaces/clients/rust/client` | The `puth` crate. `publish = false` and no license field, because the repository is "all rights reserved"; publishing is undecided. |
| `workspaces/clients/rust/macros` | `puth-macros`, the `#[puth::test]` attribute. Syntax only, the logic is in `puth::test`. |
| `workspaces/clients/rust/workspaces/laravel` | A minimal Laravel Rust application (SQLite, database sessions) with the tests that drive the design. |
| `workspaces/puth/src/utils/PortalSocket.ts` | The server side of the portal socket. Its header has the rules and the messages. |

Run from the repository root:

```sh
docker compose up --wait puth
docker compose run --rm --no-deps rust-test            # the crate, 6 tests
docker compose run --rm --no-deps rust-laravel-test    # the example: 7 browser, 4 database, 2 HTTP tests
```

Both are in `docker/dev/test.sh` and `dev/TESTING.md`. All of them passed at `6ad472a`, the example three runs in a
row. Of the server, only the portal test files were run (65 tests), not the whole Node suite, and not PHP or Java.

## Decisions, all made with Sebastian

- **Lazy chain.** A method adds a step, one `.await` runs the chain in order and stops at the first failed step. A
  method that returns a value ends the chain: `browser.visit("/").text("h1").await`.
- **Failures panic**, with the step and the line of the test in the message (`assert_see("x") failed: … at
  tests/browser.rs:14:62`). `.result().await` returns a `puth::Error` instead. This is how Laravel Rust's own test
  helpers behave.
- **`#[puth::test]`** gives the test its name and an exact teardown, which marks the context as failed and destroys
  it. `browser: Browser` arguments are created for the test. With an `Application` argument it emits
  `#[laravel::test]` and forwards its arguments (`app = factory`). `app.browser()` creates further browsers in the
  same context and panics outside of the attribute.
- **Portal over a WebSocket**, one per context, at `/portal/socket?context=<id>`. The call-bound path was removed from
  the Rust client; the server keeps it for PHP and Java. The client needs an instance with the `portal-socket`
  capability.
- **The socket is a task on the runtime of the test**, no thread. `#[laravel::test]` runs each test on its own
  single-threaded runtime, so the browser is answered whenever the test awaits, and waits while the test blocks its
  thread. Sebastian: a blocking test is a developer issue, not something to support. The version with a thread is
  tagged `prototype/rust-portal-socket-thread`.
- **Requests enter the application through its Axum router** (`app.clone().into_router()`), not Laravel's test
  client, so CSRF, cookies and sessions behave as in production.
- **Optional parameters**: the plain method takes the required ones, a generated `<name>_with` takes all.
- **Keywords**: `type_`, `move_`, and `clone_browser` for `clone`.
- **`login_as(&user)` goes through the portal**: Puth marks the requests of that browser as the user, like
  `acting_as`. No setup in the application. It is not a session login, so the application's own logout does not log
  the browser out. `browser.logout()` stops it.

## What the prototype showed

- Parallel tests are isolated without coordination: each has its application, context, socket and task. Two tests
  with different application factories only ever see their own.
- The browser sees what the test changed: time travel, and rows of the never-committed transaction of
  `refresh_database`. The test sees what the browser wrote.
- Requests through the portal carry no `Sec-Fetch-Site`, so Laravel Rust falls back to the CSRF token. A form without
  `_token` gets a 419.
- A 419 never reached the browser: Chrome rejects `Fetch.fulfillRequest` for a code without a phrase. Fixed in
  `15eca2d`, with a changeset.

## Next steps

### 1. Generate the `Browser` API

Eleven methods are written by hand at the end of `client/src/browser.rs`; the server has 185. Add
`bin/codegen/rust.js` next to `java.js` and `typescript.js`, called from `bin/codegen-clients.js`, writing
`client/src/generated/browser.rs` with one `impl Browser` (starts a chain) and one `impl Chain` (continues it). Run it
with Node, keep only the intended diff. The plan, not yet built:

- A method that returns `this` or nothing is a step (`Chain::step`). One that returns a value ends the chain
  (`Chain::value`): `string` as `String`, `Uint8Array` as `Vec<u8>`, objects and `any` as `serde_json::Value`. One
  that returns a `Browser` (`onPage`, `clone`, `withinIframe`) ends it with a `Pending<Browser>`.
- Parameters: `string` as `impl Into<String>`, `number` as `i64`, `boolean` as `bool`, `string[]` as an iterator of
  strings, objects, `any` and unions like `string[]|string` as `impl Into<serde_json::Value>`. A nullable parameter of
  a `_with` method is an `Option`.
- The plain method sends only the required parameters, so the server applies its defaults. `click`, `clickAndHold`,
  `doubleClick`, `rightClick` and `controlClick` have a nullable selector as first parameter; keep it in the plain
  method, because `click("#save")` is the common call.
- Leave out the methods that start with `_`. `value` returns the browser or a string depending on its arguments, so
  write `value(selector)` and `set_value(selector, value)` by hand.
- `find`, `findAll`, `findOrFail`, `firstOrFail`, `_waitFor` and `resolveForButtonPress` return element handles,
  which the crate has no type for. Leave them out for now and say so.
- `visit` resolves paths against the URL of the application; that stays by hand.
- Emit the comments of the server methods as doc comments, and `#[track_caller]` on every method.
- `Resolved::Bytes` in `client/src/remote.rs` has a dead-code warning until `screenshot` uses it.

### 2. Browser options and login

- `puth::test::browser()` and `app.browser()` return a `Pending<Browser>` today. Make them a builder that is
  awaited: `app.browser().headless(false).viewport(1280, 720).await`. Browsers taken as arguments use the defaults.
  The PHP client passes a 1280x720 viewport and `headless`; `Context::create_browser_with` already takes both option
  objects.
- `login_as`: `laravel::auth::RequestUser::insert(&mut extensions, user)` is public, it is what `acting_as` calls.
  The handler in `client/src/laravel.rs` has to know which browser a request is from, since all browsers of a context
  share it. Planned: give each browser a cookie with its id (`setCookie` with the URL of the application) and keep a
  map from id to user in the test scope. Untested; if the cookie is not reliable, the server could add the browser to
  the portal request instead.

### 3. Afterwards

- Docs (`workspaces/docs`), CI in `.github/workflows/test.yml`, a `package.json` for Changesets as the Java client
  has, and the decision about publishing to crates.io.
- The browser tests of the example took 5.6 to 13.6 seconds once the database was added, against about 3 before.
  Not investigated.
- A request also fails after the portal timeout if the handler never answers. Not covered by a test.

## Good to know

- Laravel Rust is the crate `laravel-rust` (0.1.x, beta, Rust 1.99 or later), repositories `laravel/rust` (skeleton)
  and `laravel/rust-framework` (framework, with the docs as Markdown in `docs/`). Its API can change under us.
- No Rust toolchain is needed on the host; the Compose services use `rust:1-slim-trixie` with the build output in the
  `rust-target` volume. That volume filled the 20 GB Docker disk once. The example's `Cargo.toml` has the debug-info
  settings of Laravel's skeleton since, which took its build from 8.7 GB to 1.6 GB.
- A stray `target/` directory is in the example's folder on the host, ignored by Git. It was not created by the
  Compose services.
- Not part of this work and left untouched: the change in `workspaces/puth/vitest.config.ts`, and the rebuilt assets
  under `workspaces/clients/php/workspaces/laravel/public/build`, which the Laravel PHP container writes on start.
