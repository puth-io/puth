// Package puthlaravel lets a Laravel application answer the browsers of its tests, so a browser test needs no
// running server and its browser sees the database, the sessions, the clock and the fakes of the test.
//
//	func TestANoteIsAdded(t *testing.T) {
//		client := tests.New(t)
//		browser := puthlaravel.NewBrowser(t, client)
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
//     one, and send a cookie again that the browser has dropped. Every request is therefore answered with a new
//     client of client.NewBrowser(), whose jar is empty. Only [Browser.As] takes a client as it is.
//   - client.NewBrowser() also drops the headers and the user of the client, so those of the client that
//     [NewBrowser] was given don't count. [Browser.ActingAs] and [Browser.As] set them for a browser.
//   - The browser follows redirects itself, so the clients here don't.
//   - The methods of this package are on [Browser], and those of the client return the *puth.Browser inside it.
//     So ActingAs, Guest and As start a chain and cannot follow a step of it.
package puthlaravel

import (
	"io"
	"net/http"
	"sync"
	"testing"

	"go.laravel.com/config"
	"go.laravel.com/laraveltest"
	puth "go.puth.io"
)

// Browser is a browser whose requests are answered by a Laravel application. It has every method of the
// *puth.Browser it embeds.
type Browser struct {
	*puth.Browser

	client *laraveltest.Client
	mu     sync.Mutex
	// The client that answers the next request. A request is answered on the goroutine of the test, or on one
	// of its own with puth.Concurrent.
	answering func() *laraveltest.Client
}

// NewBrowser starts a browser for the test, which the application of the client answers. Paths like
// Visit("/login") are resolved against the APP_URL of the application. The browser is closed when the test ends.
//
// Every browser has a session of its own and starts as a guest, whatever the client was given before. All
// browsers of a test belong to one context on the Puth instance, so pass clients of one application.
func NewBrowser(t testing.TB, client *laraveltest.Client, options ...puth.Option) *Browser {
	t.Helper()

	browser := &Browser{client: client}
	browser.Guest()

	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		browser.mu.Lock()
		answering := browser.answering()
		browser.mu.Unlock()

		// Sent as the server of the application would, which leaves redirects to the browser.
		response := answering.WithoutRedirects().Do(r)

		for name, values := range response.Header {
			w.Header()[name] = values
		}
		w.WriteHeader(response.Status)
		_, _ = io.WriteString(w, response.Body)
	})

	url := config.From(client.Context()).App.URL
	browser.Browser = puth.NewBrowser(t, append([]puth.Option{puth.Portal(url, handler)}, options...)...)

	return browser
}

// ActingAs makes the requests of the browser those of the user from now on, without the login form of the
// application, as ActingAs of the test client does for a request of the test:
//
//	browser.ActingAs(&user).Visit("/dashboard")
//
// This is not a login in the session, so the logout of the application does not end it. [Browser.Guest] does.
func (b *Browser) ActingAs[U any](user *U) *Browser {
	return b.answer(func() *laraveltest.Client { return b.client.NewBrowser().ActingAs(user) })
}

// Guest ends what [Browser.ActingAs] and [Browser.As] set: the requests of the browser are those of nobody
// again. A login in the session of the browser stays as it is.
func (b *Browser) Guest() *Browser {
	return b.answer(b.client.NewBrowser)
}

// As lets the browser be answered by the given client from now on, with what the test set on it, like
// WithHeader or FakeSocial:
//
//	browser.As(client.NewBrowser().WithHeader("X-Tenant", "acme")).Visit("/orders")
//
// The requests of the browser go through the cookie jar of that client, see the rules of the package. Start from
// client.NewBrowser(), and give no two browsers clients that share a jar.
func (b *Browser) As(client *laraveltest.Client) *Browser {
	return b.answer(func() *laraveltest.Client { return client })
}

func (b *Browser) answer(answering func() *laraveltest.Client) *Browser {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.answering = answering

	return b
}
