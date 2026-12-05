---
title: Laravel Go integration
description: Browser tests for a Laravel Go application that answers the browser inside the test.
---

# Laravel Go integration

::: warning Beta
The Laravel Go integration is tested in CI, but its API may still change.
:::

The `go.puth.io/laravel` module connects the [Go client](./go) to [Laravel Go](https://laravel.com/go). The application of a test answers the requests of its browsers inside the test process, through [portal](./portal). The tests need no running server, and the browser sees the database, the sessions, the clock and the fakes of the test.

<div class="steps">

## Install the modules

```sh
go get go.puth.io go.puth.io/laravel
```

The integration needs Laravel Go 0.2 and the Go version that Laravel Go asks for, which is newer than the 1.25 of the client alone.

## Start the server

Run a Puth server as described in [Getting started](./getting-started#start-the-server). Tests connect to `http://127.0.0.1:7345`; set `PUTH_INSTANCE_URL` to use another instance.

## Connect your tests

Your application builds its test client in `tests/tests.go`. Add one line there:

```go
package tests

import (
	"testing"

	"go.laravel.com/laraveltest"
	puthlaravel "go.puth.io/laravel"

	"app/bootstrap"
)

func New(t testing.TB, with ...laraveltest.Option) *laraveltest.Client {
	// ...
	client := laraveltest.New(t, bootstrap.Options(), with...)
	puthlaravel.Use(t, client) // [!code ++]

	return client
}
```

`Use` does not reach the Puth instance, so a test without a browser costs nothing.

## Write a test

A test starts its browsers with `puth.NewBrowser(t)`. Paths like `/notes` are resolved against the `APP_URL` of the application:

```go
package feature_test

import (
	"testing"

	"go.laravel.com/db"
	puth "go.puth.io"

	"app/tests"
)

func TestANoteIsAdded(t *testing.T) {
	client := tests.New(t)
	browser := puth.NewBrowser(t)

	browser.Visit("/notes").Type("body", "Buy milk").Press("Add").AssertSee("Buy milk")

	client.AssertDatabaseHas("notes", db.Values{"body": "Buy milk"})
}
```

## Run your tests

```sh
go test ./...
```

Open the Puth GUI to follow each test while it runs.

</div>

## How a test runs

`puthlaravel.Use(t, client)` is `puth.Use` with a [portal](./go#answer-requests-from-the-test) for the `APP_URL` of the application. A request of a browser is sent through the application with the `Do` of a test client, as `client.Get` and `client.Post` do it. Requests to other URLs than `APP_URL`, like a CDN, load normally.

The browser reaches the application of its own test, also when tests run in parallel with `t.Parallel()`.

Requests are answered [on the goroutine of the test](./go#on-the-goroutine-of-the-test), while the test is inside a call on its browser. Pass `puth.Concurrent()` to answer them at any time instead, with what that [costs](./go#beside-the-test):

```go
puthlaravel.Use(t, client, puth.Concurrent())
```

Server-sent events, long polling and WebSockets do not work through the application of the test; see the [limits of portal](./portal#limits).

Everything else about a browser is described under [Go client](./go): [method names](./go#method-names), [optional parameters](./go#optional-parameters) and [failures](./go#failures).

## Shared state

The test and the requests of its browser use the same application, so they share what the test set up:

```go
func TestTheBrowserSeesWhatTheTestWrote(t *testing.T) {
	client := tests.New(t)
	if err := model.Create(client.Context(), &models.Note{Body: "Written by the test"}); err != nil {
		t.Fatal(err)
	}

	puth.NewBrowser(t).Visit("/notes").AssertSee("Written by the test")
}
```

This also holds for what the test changes in its application, such as the time:

```go
func TestTheBrowserSeesTheTimeOfTheTest(t *testing.T) {
	client := tests.New(t)
	client.TravelTo(client.Now().AddDate(2, 0, 0))

	puth.NewBrowser(t).Visit("/").AssertSee(fmt.Sprintf("Year %d", time.Now().Year()+2))
}
```

Give every test a database of its own, for example SQLite in memory with `DATABASE_URL=sqlite::memory:` and `laraveltest.RefreshDatabase` in `tests.New`.

## Several browsers

Every `puth.NewBrowser(t)` is a browser with a session of its own:

```go
func TestEveryBrowserHasItsOwnSession(t *testing.T) {
	tests.New(t)
	ada, grace := puth.NewBrowser(t), puth.NewBrowser(t, puth.Viewport(1024, 600))

	ada.Visit("/").Type("name", "Ada").Press("Save").AssertSee("Hello Ada")
	grace.Visit("/").Type("name", "Grace").Press("Save").AssertSee("Hello Grace")
}
```

## Act as a user

`puthlaravel.ActingAs(client, &user)` makes the requests of a browser those of a user, without the login form. It is what `client.ActingAs` is for a request of a test, and needs nothing in the application:

```go
func TestTheDashboardGreetsTheUser(t *testing.T) {
	client := tests.New(t)
	ada := models.User{Name: "Ada", Email: "ada@example.com", Password: "password"}
	if err := model.Create(client.Context(), &ada); err != nil {
		t.Fatal(err)
	}

	browser := puth.NewBrowser(t, puthlaravel.ActingAs(client, &ada))

	browser.Visit("/dashboard").AssertSee("Dashboard of Ada")
}
```

Every browser has its own user, and a browser without the option is a guest:

```go
first := puth.NewBrowser(t, puthlaravel.ActingAs(client, &ada))
second := puth.NewBrowser(t, puthlaravel.ActingAs(client, &grace))
guest := puth.NewBrowser(t)
```

This is not a login in the session, so the logout of the application does not end it.

## A browser with a client of your own

`puthlaravel.As(client)` lets a browser be answered by a test client as you set it up, with its headers, its user or its fakes:

```go
tenant := client.NewBrowser().WithHeader("X-Tenant", "acme")

browser := puth.NewBrowser(t, puthlaravel.As(tenant))
```

Start from `client.NewBrowser()`. A test client keeps the cookies of its responses and adds them to every request that lacks them, so two browsers on clients that share those cookies get the session of each other. `Use` and `ActingAs` give every browser a client of its own for this reason.

## Example application

[`workspaces/clients/go/workspaces/laravel`](https://github.com/puth-io/puth/tree/master/workspaces/clients/go/workspaces/laravel) in the Puth repository is a Laravel Go application with Inertia and Vue. Its tests cover pages, forms and sessions, the shared database, several browsers with different users, validation errors, and every browser method once passing and once failing. Use it as a starting point or to check your setup.
