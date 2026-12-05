# Puth for Laravel Go

Lets a [Laravel Go](https://laravel.com/go) application answer the browsers of its tests, with the
[Puth Go client](../README.md). A browser test needs no running server, and its browser sees the database, the
sessions, the clock and the fakes of the test.

## Installation

```bash
go get go.puth.io go.puth.io/laravel
```

The module needs Laravel Go 0.2 and the Go version that Laravel Go asks for. The tests need a running Puth instance,
see the [Go client](../README.md#installation).

Call `Use` where your tests build their application, in `tests/tests.go`:

```go
import puthlaravel "go.puth.io/laravel"

func New(t testing.TB, with ...laraveltest.Option) *laraveltest.Client {
	// ...
	client := laraveltest.New(t, bootstrap.Options(), with...)
	puthlaravel.Use(t, client)

	return client
}
```

## Writing tests

```go
func TestANoteIsAdded(t *testing.T) {
	client := tests.New(t)
	browser := puth.NewBrowser(t)

	browser.Visit("/notes").Type("body", "Buy milk").Press("Add").AssertSee("Buy milk")

	client.AssertDatabaseHas("notes", db.Values{"body": "Buy milk"})
}
```

Paths like `/notes` are resolved against the `APP_URL` of the application. Every `puth.NewBrowser(t)` is a browser with
a session of its own. Requests are answered on the goroutine of the test; pass `puth.Concurrent()` to `Use` to answer
them at any time.

`ActingAs` makes the requests of a browser those of a user, without the login form:

```go
browser := puth.NewBrowser(t, puthlaravel.ActingAs(client, &user))
```

`As` lets a browser be answered by a test client as you set it up. Start from `client.NewBrowser()`, because a test
client adds the cookies it has kept to every request, and two browsers must not share them:

```go
browser := puth.NewBrowser(t, puthlaravel.As(client.NewBrowser().WithHeader("X-Tenant", "acme")))
```

The [example application](../workspaces/laravel) is the test suite of this module.

## License

MIT
