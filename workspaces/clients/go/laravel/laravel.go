// Package puthlaravel lets a Laravel application answer the browsers of its tests, so a browser test needs no
// running server and its browser sees the database, the sessions, the clock and the fakes of the test.
//
// Call [Use] where the tests build their application, in tests/tests.go:
//
//	func New(t testing.TB, with ...laraveltest.Option) *laraveltest.Client {
//		// ...
//		client := laraveltest.New(t, bootstrap.Options(), with...)
//		puthlaravel.Use(t, client)
//
//		return client
//	}
//
// A test then starts its browsers with the puth package alone:
//
//	func TestANoteIsAdded(t *testing.T) {
//		client := tests.New(t)
//		browser := puth.NewBrowser(t)
//
//		browser.Visit("/notes").Type("body", "Buy milk").Press("Add").AssertSee("Buy milk")
//
//		client.AssertDatabaseHas("notes", db.Values{"body": "Buy milk"})
//	}
//
// Rules:
//   - A request of a browser is sent with the Do of a test client, which is what Get and Post of that client
//     do. So it takes the same way through the application, and sees what the test set up.
//   - A test client keeps the cookies of its responses and adds them to a request that lacks them. A browser has
//     its cookies already, so that jar must stay out of the way: it would give a browser the session of another
//     one, and send a cookie again that the browser has dropped. [Use] and [ActingAs] therefore answer every
//     request with a new client of client.NewBrowser(), whose jar is empty. [As] takes the client as it is.
//   - The browser follows redirects itself, so the clients here don't.
package puthlaravel

import (
	"io"
	"net/http"
	"testing"

	"go.laravel.com/config"
	"go.laravel.com/laraveltest"
	puth "go.puth.io"
)

// Use lets the application of the client answer every browser that the test starts with puth.NewBrowser. Paths
// like Visit("/login") are resolved against the APP_URL of the application.
//
// It does not reach the Puth instance, so a test without a browser costs nothing. Further options are those of
// every browser of the test, like puth.Concurrent.
func Use(t testing.TB, client *laraveltest.Client, options ...puth.Option) {
	t.Helper()

	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		answer(client.NewBrowser(), w, r)
	})

	puth.Use(t, append([]puth.Option{puth.Portal(url(client), handler)}, options...)...)
}

// ActingAs makes the requests of a browser those of the user, without the login form of the application, as
// ActingAs of the test client does for a request of the test:
//
//	browser := puth.NewBrowser(t, puthlaravel.ActingAs(client, &user))
//
// This is not a login in the session, so the logout of the application does not end it.
func ActingAs[U any](client *laraveltest.Client, user *U) puth.Option {
	return puth.Portal(url(client), http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		answer(client.NewBrowser().ActingAs(user), w, r)
	}))
}

// As lets a browser be answered by the given client, with what the test set on it, like WithHeader or
// FakeSocial:
//
//	browser := puth.NewBrowser(t, puthlaravel.As(client.NewBrowser().WithHeader("X-Tenant", "acme")))
//
// The requests of the browser go through the cookie jar of that client, see the rules of the package. Start from
// client.NewBrowser(), and give no two browsers clients that share a jar.
func As(client *laraveltest.Client) puth.Option {
	return puth.Portal(url(client), http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		answer(client, w, r)
	}))
}

func url(client *laraveltest.Client) string {
	return config.From(client.Context()).App.URL
}

// Sends the request through the application of the client, as its server does. The browser follows redirects
// itself.
func answer(client *laraveltest.Client, w http.ResponseWriter, r *http.Request) {
	response := client.WithoutRedirects().Do(r)

	for name, values := range response.Header {
		w.Header()[name] = values
	}
	w.WriteHeader(response.Status)
	_, _ = io.WriteString(w, response.Body)
}
