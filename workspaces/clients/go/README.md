# Puth Go client

Browser tests for Go with [Puth](https://puth.io). The tests drive a real Chrome through a Puth instance, and every
test is recorded with its commands, snapshots and network requests for the Puth GUI.

```go
func TestThePageLoads(t *testing.T) {
	browser := puth.NewBrowser(t)

	browser.Visit("https://example.com").AssertSee("Example Domain")
}
```

## Installation

```bash
go get go.puth.io
```

The module needs Go 1.25 or newer and has no dependencies. Import it as `puth "go.puth.io"`.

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

`puth.NewBrowser(t)` starts a browser for the test and closes it when the test ends. A test that failed is marked as
failed on the instance. Every call starts a browser with a session of its own, and options go after `t`:

```go
func TestTwoVisitors(t *testing.T) {
	first := puth.NewBrowser(t)
	second := puth.NewBrowser(t, puth.Viewport(390, 844), puth.Timeout(2000))

	first.Visit("https://example.com").AssertTitle("Example Domain")
	second.Visit("https://example.com/missing").AssertDontSee("Example Domain")
}
```

Browsers default to a viewport of 1280x720. Timeouts are in milliseconds. `puth.Use(t, options...)` sets options for
every browser that the test starts afterwards.

Methods are named like those of the other Puth clients, with a capital letter: `assertSee` is `AssertSee`. A method
returns the browser, so calls chain, and each one runs when it is called.

### Optional parameters

Go has no optional parameters, so a method that has them comes in two forms. The plain one takes the required
parameters, and the one that ends in `With` takes all of them. A timeout or a selector that keeps its default is `nil`:

```go
browser.WaitFor(".result")
browser.WaitForWith(".result", 10_000)

browser.AssertSee("welcome")
browser.AssertSeeWith("welcome", true) // ignores case
browser.WaitForTextWith("welcome", nil, true)
```

### Failures

Puth is a testing tool, so a step that fails ends the test with `t.Fatal`, at the line of the test. `Try()` returns the
browser for steps that may fail, and `Err()` their first error, a `*puth.Error` when the instance reported it:

```go
if browser.Try().WaitForWith(".cookie-banner", 500).Err() == nil {
	browser.Press("Accept")
}
```

## Answering requests from the test

The portal answers the requests of the browser from the test process, so an application needs no server and shares its
state with the test. It takes the URL of the application and an `http.Handler`:

```go
handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
	fmt.Fprintf(w, "You asked for %s", r.URL.Path)
})

browser := puth.NewBrowser(t, puth.Portal("http://app.test", handler))

browser.Visit("/hello").AssertSee("You asked for /hello")
```

A handler runs on the goroutine of the test, while the test is inside a call on its browser. The test and its handlers
never run at once, so `t.Fatal`, mocks and fakes work in a handler as they do in the test. `puth.Concurrent()` answers
every request on a goroutine of its own instead, for a page that has to be answered while the test does something else.

`puth.BrowserID(r)` names the browser that sent a request.

## Laravel

[`go.puth.io/laravel`](laravel) lets a [Laravel Go](https://laravel.com/go) application answer the browsers of its
tests. The [example application](workspaces/laravel) has tests for the database, several users, validation and Inertia
pages.

## Development

`browser_generated.go` is written by `node bin/codegen-clients.js` from the server source; don't edit it by hand. The
tests need a Puth instance:

```bash
go test ./... -race
```

## License

MIT
