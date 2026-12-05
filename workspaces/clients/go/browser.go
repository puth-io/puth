package puth

import (
	"encoding/json"
	"fmt"
	"strings"
)

// A Browser is a page of a browser.
//
// Its methods run when they are called. One that returns the browser on the instance returns the *Browser, so
// calls follow each other:
//
//	browser.Visit("/login").Type("email", "taylor@example.com").Press("Log in").AssertPathIs("/dashboard")
//
// Most methods are generated from the server into browser_generated.go, which lists the ones it leaves out.
type Browser struct {
	s   *session
	rep representation
	// The id that the instance names this browser with on its portal requests. A page or frame of a browser is
	// an object of its own on the instance, and keeps the id of the browser it came from.
	id string
	// Set on what Try returned.
	try *attempt
}

type attempt struct {
	err error
}

// Try returns the browser for steps that may fail. They don't fail the test: the first error is kept for
// [Browser.Err], and the steps after it are skipped.
//
//	if browser.Try().WaitForWith(".cookie-banner", 500).Err() == nil {
//		browser.Press("Accept")
//	}
//
// A method that returns a value returns its zero value after an error.
func (b *Browser) Try() *Browser {
	tried := *b
	tried.try = &attempt{}

	return &tried
}

// Err returns the error of the first step that failed since [Browser.Try], as an [*Error] when the instance
// reported it.
func (b *Browser) Err() error {
	if b.try == nil {
		return nil
	}

	return b.try.err
}

// ID returns the id of the browser, which a portal handler finds on a request with [BrowserID].
func (b *Browser) ID() string {
	return b.id
}

// Calls the instance for a step, and returns nil when the step failed or was skipped.
func (b *Browser) call(name, function string, parameters []any) *generic {
	b.s.t.Helper()

	if b.try != nil && b.try.err != nil {
		return nil
	}

	result, err := b.s.call(b.rep, function, parameters...)
	if err == nil {
		return result
	}

	step := label(name, parameters)
	if reported, ok := err.(*Error); ok {
		reported.Step = step
	} else {
		err = fmt.Errorf("%s failed: %w", step, err)
	}
	if b.try == nil {
		b.s.t.Fatal(err)
	}
	b.try.err = err

	return nil
}

// A step that returns the browser.
func (b *Browser) step(name, function string, parameters ...any) *Browser {
	b.s.t.Helper()
	b.call(name, function, parameters)

	return b
}

// A step that returns a value, which is read into `into`.
func (b *Browser) value(into any, name, function string, parameters ...any) {
	b.s.t.Helper()

	result := b.call(name, function, parameters)
	if result == nil {
		return
	}
	if err := json.Unmarshal(result.plain(), into); err != nil {
		b.failed(fmt.Errorf("%s returned something else than expected: %w", label(name, parameters), err))
	}
}

// A step that returns binary data, like a screenshot.
func (b *Browser) bytes(name, function string, parameters ...any) []byte {
	b.s.t.Helper()

	result := b.call(name, function, parameters)
	if result == nil {
		return nil
	}

	return result.bytes
}

// A step that returns another page or frame of the browser.
func (b *Browser) page(name, function string, parameters ...any) *Browser {
	b.s.t.Helper()

	result := b.call(name, function, parameters)
	if result == nil {
		return b
	}
	if result.Type != "GenericObject" {
		b.failed(fmt.Errorf("%s returned %q instead of a browser", label(name, parameters), result.Type))
		return b
	}

	return &Browser{s: b.s, rep: result.representation, id: b.id, try: b.try}
}

func (b *Browser) failed(err error) {
	b.s.t.Helper()

	if b.try == nil {
		b.s.t.Fatal(err)
	}
	if b.try.err == nil {
		b.try.err = err
	}
}

// The step as the test called it, with long parameters like HTML cut off.
func label(name string, parameters []any) string {
	shownParameters := make([]string, len(parameters))
	for index, parameter := range parameters {
		shownParameters[index] = shown(parameter)
	}

	return name + "(" + strings.Join(shownParameters, ", ") + ")"
}

// The methods below need more than a call, so they are not generated.

// Visit opens a URL, or a path of the application under test.
func (b *Browser) Visit(url string) *Browser {
	b.s.t.Helper()

	if b.s.portal != nil && strings.HasPrefix(url, "/") {
		url = b.s.portal.url + url
	}

	return b.step("Visit", "visit", url)
}

// Value returns the value of an input, textarea or select.
func (b *Browser) Value(selector string) string {
	b.s.t.Helper()

	var value string
	b.value(&value, "Value", "value", selector)

	return value
}

// SetValue sets the value of an input, textarea or select without typing.
func (b *Browser) SetValue(selector, value string) *Browser {
	b.s.t.Helper()

	return b.step("SetValue", "value", selector, value)
}
