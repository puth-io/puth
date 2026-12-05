package puth_test

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	puth "go.puth.io"
)

// No server listens here: the test answers what the browser asks of it.
const app = "http://app.test"

// An application that keeps a name in a cookie, counts its ticks and says who answered.
type application struct {
	mu         sync.Mutex
	goroutines map[string]bool
	ticks      atomic.Int64
	// Called for /hook, like a mock that a test puts in place of a service.
	hook func()
}

func (a *application) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	a.mu.Lock()
	if a.goroutines == nil {
		a.goroutines = map[string]bool{}
	}
	a.goroutines[goroutine()] = true
	a.mu.Unlock()

	switch {
	case r.Method == http.MethodPost && r.URL.Path == "/name":
		body, _ := io.ReadAll(r.Body)
		http.SetCookie(w, &http.Cookie{Name: "name", Value: strings.TrimPrefix(string(body), "name="), Path: "/"})
		http.SetCookie(w, &http.Cookie{Name: "saved", Value: "yes", Path: "/"})
		http.Redirect(w, r, "/", http.StatusSeeOther)
	case r.URL.Path == "/tick":
		fmt.Fprint(w, a.ticks.Add(1))
	case r.URL.Path == "/hook":
		a.hook()
		fmt.Fprint(w, "The hook returned")
	case r.URL.Path == "/polling":
		fmt.Fprint(w, `<p id="ticks">none</p><script>
			setInterval(() => fetch('/tick').then(
				async (response) => document.getElementById('ticks').textContent = 'ticks ' + await response.text(),
				() => document.getElementById('ticks').textContent = 'failed',
			), 50)
		</script>`)
	default:
		name := "nobody"
		if cookie, err := r.Cookie("name"); err == nil {
			name = cookie.Value
		}
		fmt.Fprintf(w, `<p>Hello %s</p><p>Host %s</p><p>Path %s</p><p>Browser %s</p>
			<form method="post" action="/name"><input name="name"><button>Save</button></form>`,
			name, r.Host, r.RequestURI, puth.BrowserID(r))
	}
}

func (a *application) answeredOn() []string {
	a.mu.Lock()
	defer a.mu.Unlock()

	var goroutines []string
	for goroutine := range a.goroutines {
		goroutines = append(goroutines, goroutine)
	}

	return goroutines
}

func TestThePortalAnswersTheBrowserOnTheGoroutineOfTheTest(t *testing.T) {
	application := &application{}
	browser := puth.NewBrowser(t, puth.Portal(app, application))

	browser.Visit("/hello?from=test").
		AssertSee("Host app.test").
		AssertSee("Path /hello?from=test").
		AssertSee("Browser "+browser.ID()).
		// A form with a body, a redirect and two cookies of one response.
		Type("name", "Taylor").
		Press("Save").
		AssertSee("Hello Taylor").
		AssertCookieValue("saved", "yes")

	if on := application.answeredOn(); len(on) != 1 || on[0] != goroutine() {
		t.Errorf("the requests were answered on the goroutines %v, and the test runs on %s", on, goroutine())
	}
}

func TestUseSetsThePortalOfEveryBrowser(t *testing.T) {
	puth.Use(t, puth.Portal(app, &application{}))

	first, second := puth.NewBrowser(t), puth.NewBrowser(t)

	first.Visit("/").Type("name", "Taylor").Press("Save").AssertSee("Hello Taylor")
	// Every browser has its own cookies and is named on its requests.
	second.Visit("/").AssertSee("Hello nobody").AssertSee("Browser " + second.ID())
}

func TestEveryBrowserIsAnsweredByItsOwnHandler(t *testing.T) {
	says := func(text string) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprintf(w, "<p>%s</p>", text) })
	}
	first := puth.NewBrowser(t, puth.Portal(app, says("First")))
	second := puth.NewBrowser(t, puth.Portal(app, says("Second")))

	first.Visit("/").AssertSee("First")
	second.Visit("/").AssertSee("Second")
	// A page of a browser is answered like the browser.
	first.Clone().Visit("/again").AssertSee("First")
}

func TestTheBrowsersOfATestShareTheURLOfTheirPortal(t *testing.T) {
	message := fails(t, func(t testing.TB) {
		puth.NewBrowser(t, puth.Portal(app, &application{}))
		puth.NewBrowser(t, puth.Portal("http://other.test", &application{}))
	})

	if !strings.Contains(message, "share the URL of their portal") {
		t.Errorf("the failure is reported as %q", message)
	}
}

// What gomock and testify's require do on a call that the test did not expect.
func TestAHandlerMayEndTheTest(t *testing.T) {
	application := &application{}

	message := fails(t, func(t testing.TB) {
		application.hook = func() { t.Fatal("unexpected call to the mock") }

		puth.NewBrowser(t, puth.Portal(app, application)).Visit("/hook").AssertSee("The hook returned")
	})

	if message != "unexpected call to the mock" {
		t.Errorf("the test was ended with %q", message)
	}
}

func TestThePortalAnswersWhileACallWaits(t *testing.T) {
	application := &application{}
	browser := puth.NewBrowser(t, puth.Portal(app, application))

	browser.Visit("/polling")

	// Outside of a call nothing is answered, so the test and its handlers never run at once.
	before := application.ticks.Load()
	time.Sleep(300 * time.Millisecond)
	if after := application.ticks.Load(); after != before {
		t.Errorf("%d requests were answered while the test was outside of a call", after-before)
	}

	browser.Pause(300)
	if application.ticks.Load() == before {
		t.Error("no request was answered while the browser paused")
	}
	browser.WaitForText("ticks")
}

func TestConcurrentAnswersAtAnyTime(t *testing.T) {
	application := &application{}
	browser := puth.NewBrowser(t, puth.Portal(app, application), puth.Concurrent())

	browser.Visit("/polling")

	before := application.ticks.Load()
	time.Sleep(500 * time.Millisecond)
	if application.ticks.Load() == before {
		t.Error("no request was answered while the test was outside of a call")
	}
	if on := application.answeredOn(); len(on) < 2 {
		t.Errorf("the requests were answered on the goroutines %v", on)
	}
}

func TestConcurrentReportsAHandlerThatPanics(t *testing.T) {
	failing := &failing{TB: t}
	application := &application{hook: func() { panic("the mock was not expected to be called") }}
	browser := puth.NewBrowser(failing, puth.Portal(app, application), puth.Concurrent())

	browser.Visit("/")
	failed := browser.Evaluate("fetch('/hook').then(() => 'answered', () => 'failed')")

	if failed != "failed" {
		t.Errorf("the request of the browser was %v", failed)
	}
	reported := failing.reported()
	if len(reported) != 1 || !strings.Contains(reported[0], "the mock was not expected to be called") {
		t.Errorf("the panic was reported as %q", reported)
	}
}
