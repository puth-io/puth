// Package puth drives a real browser from go test through a Puth instance, which records every test with its
// commands, snapshots and network requests.
//
//	func TestThePageLoads(t *testing.T) {
//		browser := puth.NewBrowser(t)
//
//		browser.Visit("https://example.com").AssertSee("Example Domain")
//	}
//
// A step that fails ends the test with t.Fatal, at the line of the test. [Browser.Try] returns the error instead.
//
// Rules of a test:
//   - A test has one context on the instance, however many browsers it starts. The first [NewBrowser] of a
//     testing.TB creates it, and a cleanup of that testing.TB marks it as failed when the test failed and
//     destroys it. A subtest has a testing.TB of its own, and so a context of its own.
//   - [Use] sets options for every browser of a test before the first one is started. It never reaches the
//     instance, so a test without a browser costs nothing.
//   - The portal, which answers the requests of the browser inside the test, is described in portal.go.
package puth

import (
	"net/url"
	"runtime"
	"strings"
	"sync"
	"testing"
)

// The tests that are running, by their testing.TB.
var running sync.Map

// What a testing.TB has in this package: the options of [Use] and the context of its browsers.
type test struct {
	t        testing.TB
	mu       sync.Mutex
	defaults []Option
	session  *session
}

func of(t testing.TB) *test {
	t.Helper()

	if found, ok := running.Load(t); ok {
		return found.(*test)
	}

	created := &test{t: t}
	running.Store(t, created)
	// Registered with the first call, so it runs before the cleanups of what the test set up earlier, like the
	// application that answers the browser.
	t.Cleanup(func() {
		running.Delete(t)
		if created.session != nil {
			created.session.end()
		}
	})

	return created
}

// Use sets options for every browser that the test starts with [NewBrowser], such as the [Portal] of the
// application under test. Options of NewBrowser come after them.
//
// Call it before the first browser of the test is started, for example where the test builds its application.
func Use(t testing.TB, options ...Option) {
	t.Helper()

	test := of(t)
	test.mu.Lock()
	defer test.mu.Unlock()

	if test.session != nil {
		t.Fatal("puth: Use was called after the first browser of the test was started, which is too late for its options")
	}
	test.defaults = append(test.defaults, options...)
}

// NewBrowser starts a browser for the test. It is closed when the test ends.
//
// Every browser of a test has a session of its own, and all of them belong to one context on the instance.
func NewBrowser(t testing.TB, options ...Option) *Browser {
	t.Helper()

	test := of(t)
	test.mu.Lock()
	defer test.mu.Unlock()

	settings := newSettings()
	for _, option := range test.defaults {
		option(settings)
	}
	for _, option := range options {
		option(settings)
	}

	if test.session == nil {
		session, err := newSession(t, settings, group(t))
		if err != nil {
			t.Fatalf("puth: %v", err)
		}
		test.session = session
	} else if err := test.session.accepts(settings); err != nil {
		t.Fatalf("puth: %v", err)
	}

	browser, err := test.session.browser(settings)
	if err != nil {
		t.Fatalf("puth: the browser could not be started: %v", err)
	}

	return browser
}

// The package of the test, which its context is grouped by on the instance. It is read from the function of
// the test on the stack, which is named after the test.
func group(t testing.TB) string {
	root, _, _ := strings.Cut(t.Name(), "/")

	callers := make([]uintptr, 64)
	frames := runtime.CallersFrames(callers[:runtime.Callers(2, callers)])
	fallback := ""
	for {
		frame, more := frames.Next()
		// A function is `path/to/package.Name`, and a closure of it `path/to/package.Name.func1`.
		slash := strings.LastIndex(frame.Function, "/")
		dot := strings.Index(frame.Function[slash+1:], ".")
		if dot != -1 {
			pkg, name := frame.Function[:slash+1+dot], frame.Function[slash+1+dot+1:]
			// The last element of the path is escaped where it has a dot, as in go%2eputh%2eio.
			if unescaped, err := url.PathUnescape(pkg); err == nil {
				pkg = unescaped
			}
			if name == root || strings.HasPrefix(name, root+".") {
				return pkg
			}
			if fallback == "" && pkg != "go.puth.io" && !strings.HasPrefix(pkg, "go.puth.io/") {
				fallback = pkg
			}
		}
		if !more {
			return fallback
		}
	}
}
