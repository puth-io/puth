# Laravel Rust example

A [Laravel Rust](https://crates.io/crates/laravel-rust) application with Inertia and Vue, tested in a browser with the
[Puth Rust client](../../client). It is the example for the client and the test suite of its Laravel integration.

The application answers the browser inside each test, so the tests need a Puth instance but no server for the
application.

## Tests

| File | Covers |
| --- | --- |
| `tests/browser.rs` | Pages, forms and sessions in a browser |
| `tests/database.rs` | The test and its browser sharing one database |
| `tests/login.rs` | `acting_as` and `guest`, with several browsers |
| `tests/fakes.rs` | A swapped service and the HTTP, event and queue fakes of a test, as the browser gets them |
| `tests/validation.rs` | Validation errors in the browser |
| `tests/http.rs` | Tests without a browser |
| `tests/shim_*.rs` | Every browser method, once passing and once failing |

## Running

From the root of the repository, with Docker:

```bash
docker compose up --build --wait puth
docker compose run --rm --no-deps rust-laravel-assets
docker compose run --rm --no-deps rust-laravel-test
```

`rust-laravel-assets` builds the Inertia pages into `public/build`, which Git ignores. Run it again after changing
`resources/`.

Without Docker, the example needs a current stable Rust, Node and a Puth instance:

```bash
npm ci && npm run build
PUTH_INSTANCE_URL=http://127.0.0.1:7345 cargo test
```
