package puth

import (
	"net/http"
	"os"
	"strings"
)

// An Option of [NewBrowser] or [Use].
type Option func(*settings)

// What the options of a browser add up to. The first browser of a test also creates its context, so some of
// them belong to the context and are the same for every browser of the test.
type settings struct {
	// Of the context.
	instance   string
	snapshot   bool
	portalURL  string
	concurrent bool

	// Of the browser.
	handler http.Handler
	launch  map[string]any
	browser map[string]any
}

func newSettings() *settings {
	instance := os.Getenv("PUTH_INSTANCE_URL")
	if instance == "" {
		instance = "http://127.0.0.1:7345"
	}

	return &settings{
		instance: strings.TrimRight(instance, "/"),
		snapshot: true,
		launch:   map[string]any{"defaultViewport": map[string]any{"width": 1280, "height": 720}},
		browser:  map[string]any{},
	}
}

// Instance sets the URL of the Puth instance. It is PUTH_INSTANCE_URL by default, or http://127.0.0.1:7345.
func Instance(url string) Option {
	return func(s *settings) { s.instance = strings.TrimRight(url, "/") }
}

// Snapshot sets whether the instance records the test for the GUI. On by default.
func Snapshot(snapshot bool) Option {
	return func(s *settings) { s.snapshot = snapshot }
}

// Viewport sets the size of the page in pixels, 1280x720 by default.
func Viewport(width, height int) Option {
	return LaunchOption("defaultViewport", map[string]any{"width": width, "height": height})
}

// Headless sets whether the browser runs without a window. On by default.
func Headless(headless bool) Option {
	return LaunchOption("headless", headless)
}

// Timeout sets how long a call waits for what it needs, like an element or a text, in milliseconds. 3000 by
// default.
func Timeout(milliseconds int) Option {
	return BrowserOption("timeout", milliseconds)
}

// TimeoutMultiplier sets what a timeout that is passed to a call, like WaitForWith("#done", 5), is multiplied
// with to get milliseconds. 1 by default; 1000 makes those timeouts seconds.
func TimeoutMultiplier(multiplier int) Option {
	return BrowserOption("timeoutMultiplier", multiplier)
}

// ResolverPrefix sets the selector that every selector of a call is searched in. It is body by default.
func ResolverPrefix(selector string) Option {
	// The server replaces the resolver as a whole, so this repeats its other defaults.
	return BrowserOption("resolver", map[string]any{"prefix": selector, "finder": "puth", "elements": map[string]any{}})
}

// FitOnFailure sets whether the window grows to the size of the page before the screenshot of a failed test. On
// by default.
func FitOnFailure(fit bool) Option {
	return BrowserOption("fitOnFailure", fit)
}

// Actionability sets whether a call waits until its element can be used, for example until nothing covers it.
// On by default.
func Actionability(actionability bool) Option {
	return BrowserOption("actionability", actionability)
}

// LaunchOption sets a launch option of the browser, as Puppeteer names it.
func LaunchOption(key string, value any) Option {
	return func(s *settings) { s.launch[key] = value }
}

// BrowserOption sets an option of the [Browser], as the server names it.
func BrowserOption(key string, value any) Option {
	return func(s *settings) { s.browser[key] = value }
}
