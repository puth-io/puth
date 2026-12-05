# Puth for Laravel Go

Lets a [Laravel Go](https://laravel.com/go) application answer the browsers of its tests, with the
[Puth Go client](../README.md). A browser test needs no running server, and its browser sees the database, the
sessions, the clock and the fakes of the test.

## Installation

```bash
go get go.puth.io/laravel
```

The module needs Laravel Go 0.2 and the Go version that Laravel Go asks for. The tests need a running Puth instance,
see the [Go client](../README.md#installation).

## Writing tests

`puthlaravel.NewBrowser(t, client)` starts a browser that the application of the test client answers. It has every
method of the Go client:

```go
func TestANoteIsAdded(t *testing.T) {
	client := tests.New(t)
	browser := puthlaravel.NewBrowser(t, client)

	browser.Visit("/notes").Type("body", "Buy milk").Press("Add").AssertSee("Buy milk")

	client.AssertDatabaseHas("notes", db.Values{"body": "Buy milk"})
}
```

Paths like `/notes` are resolved against the `APP_URL` of the application. Every browser has a session of its own and
starts as a guest. Options of the Go client go after the client, like `puth.Viewport(390, 844)`. Requests are answered
on the goroutine of the test; pass `puth.Concurrent()` to answer them at any time.

`ActingAs` makes the requests of a browser those of a user, without the login form, and `Guest` ends it:

```go
browser.ActingAs(&user).Visit("/dashboard").AssertSee("Dashboard")
browser.Guest().Refresh().AssertDontSee("Dashboard")
```

`As` lets a browser be answered by a test client as you set it up. Start from `client.NewBrowser()`, because a test
client adds the cookies it has kept to every request, and two browsers must not share them:

```go
browser.As(client.NewBrowser().WithHeader("X-Tenant", "acme")).Visit("/orders")
```

These three start a chain. The other methods return the `*puth.Browser` inside, which does not have them.

The [example application](../workspaces/laravel) is the test suite of this module.

## License

MIT
