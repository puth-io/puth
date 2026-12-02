# Rust client and Laravel Rust

Handover written on 2026-12-02 on branch `feat/rust-client`, updated the same day after the generator. The work
started on 2026-12-01, the day Laravel Rust was announced. Everything below is committed; nothing is pushed.

Goal: one crate, `puth`, for plain Rust and for Rust frameworks, with Laravel Rust first. Ease of setup and ease of
use decide. Puth is a testing tool, so failures panic.

## What exists

| Where | What |
| --- | --- |
| `workspaces/clients/rust/client` | The `puth` crate. `publish = false` and no license field, because the repository is "all rights reserved"; publishing is undecided. |
| `workspaces/clients/rust/macros` | `puth-macros`, the `#[puth::test]` attribute. Syntax only, the logic is in `puth::test`. |
| `workspaces/clients/rust/workspaces/laravel` | A minimal Laravel Rust application (SQLite, database sessions, a `User` with the session guard) with the tests that drive the design. |
| `bin/codegen/rust.js` | Generates `client/src/generated/browser.rs` from the server's `Browser`; its header lists what it leaves out. `visit`, `value` and `set_value` are by hand in `client/src/browser.rs`. |
| `workspaces/puth/src/utils/PortalSocket.ts` | The server side of the portal socket. Its header has the rules and the messages. |

Run from the repository root:

```sh
docker compose up --wait puth
docker compose run --rm --no-deps rust-test            # the crate, 12 tests
docker compose run --rm --no-deps rust-laravel-test    # the example: 7 browser, 4 database, 4 login, 2 HTTP tests
```

Both are in `docker/dev/test.sh` and `dev/TESTING.md`. Both passed after the generator was added. Of the server, only
the portal test files were run (65 tests, at `6ad472a`), not the whole Node suite, and not PHP or Java.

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
- **Browser options** go before the await: `app.browser().headless(false).viewport(1280, 720).await`, the same for
  `puth::test::browser()` and `context.create_browser()`. `.option(key, value)` sets any other launch option.
  Browsers taken as arguments use the defaults of the server (an 800x600 viewport, not the 1280x720 of the PHP
  client). The options of the shim, like `timeout`, have no builder method yet; `Context::create_browser_with`
  takes them.
- **Optional parameters**: the plain method takes the required ones, a generated `<name>_with` takes all.
- **Keywords**: `type_`, `move_`, and `clone_browser` for `clone`.
- **Generated types** (built as planned, not yet reviewed by Sebastian): `string` is `impl Into<String>`, `int` is
  `i64`, `string[]` an iterator of strings, everything else `impl Into<serde_json::Value>`. A nullable string or
  number is `Option<&str>` or `Option<i64>`, so a plain `None` compiles. The click methods keep their selector in
  the plain method; `click_with(None, options)` clicks where the mouse is.
- **`login_as(&user)` goes through the portal**: Puth marks the requests of that browser as the user, like
  `acting_as`. No setup in the application. It is not a session login, so the application's own logout does not log
  the browser out. `browser.logout()` stops it. Both are steps of a chain, from the `LoginAs` trait in
  `puth::laravel::prelude`.

## How the login works

`login_as` gives the browser an HTTP-only cookie, `puth_login`, whose value names the call. The handler in
`client/src/laravel.rs` takes the cookie off each request and inserts the user of that call as a `RequestUser`, so
the application never sees the cookie. The users are kept per test, in the state of the portal handler.

`RequestUser` is not exported by `laravel-rust`, other than the first handover said. It is public but hidden from
the docs in `laravel-rust-http`, which the crate now depends on directly under the `laravel` feature. That is an
internal of a beta framework: if it moves, `login_as` stops compiling. Sebastian has not seen this yet. The
alternative without internals is a real session login, which needs a route or middleware in the application.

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

- Docs (`workspaces/docs`), CI in `.github/workflows/test.yml`, a `package.json` for Changesets as the Java client
  has, and the decision about publishing to crates.io.
- The browser tests of the example took 5.6 to 13.6 seconds once the database was added. On 2026-12-02 they took
  about 2 seconds in every run, so this did not reproduce.
- A request also fails after the portal timeout if the handler never answers. Not covered by a test.

### Open after the generator

- Element handles have no type, so `find`, `findAll`, `findOrFail`, `firstOrFail` and the `resolveFor…` methods are
  left out, as is `clone_browser_with`, which takes a page or frame.
- `attribute` is declared as `string` on the server but reads a property, which can be a boolean or missing. The
  Rust method returns a `String` and fails for those. Either declare it honestly on the server or return a `Value`.
- Nine server methods declare no return type; `UNDECLARED` in `bin/codegen/rust.js` says what they return. The PHP,
  Java and TypeScript clients still see them as `void`.
- Only JSDoc blocks become doc comments, so most methods have none.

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
