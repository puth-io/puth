# Laravel Go example

A [Laravel Go](https://laravel.com/go) application with Inertia and Vue, tested in a browser with the
[Puth Go client](../..) and its [Laravel integration](../../laravel). It is the example for both and the test suite of
the integration.

The application answers the browser inside each test, so the tests need a Puth instance but no server for the
application. A test starts its browsers with `puthlaravel.NewBrowser(t, client)`.

## Tests

| File | Covers |
| --- | --- |
| `tests/feature/browser_test.go` | Pages, forms and sessions in a browser, and both ways to answer its requests |
| `tests/feature/database_test.go` | The test and its browser sharing one database |
| `tests/feature/login_test.go` | `ActingAs`, `Guest` and `As`, with several browsers |
| `tests/feature/fakes_test.go` | A swapped service, a mock and the HTTP, event and queue fakes of a test, as the browser gets them |
| `tests/feature/validation_test.go` | Validation errors in the browser |
| `tests/feature/http_test.go` | Tests without a browser |
| `tests/feature/shim_*_test.go` | Every browser method, once passing and once failing |

## Running

From the root of the repository, with Docker:

```bash
docker compose up --build --wait puth
docker compose run --rm --no-deps go-laravel-assets
docker compose run --rm --no-deps go-laravel-test
```

`go-laravel-assets` builds the Inertia pages into `public/build`, which Git ignores. Run it again after changing
`resources/`.

Without Docker, the example needs a current Go, Node and a Puth instance:

```bash
npm ci && npm run build
PUTH_INSTANCE_URL=http://127.0.0.1:7345 go test ./...
```
