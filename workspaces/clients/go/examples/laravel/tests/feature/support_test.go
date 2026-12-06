package feature_test

import (
	"strings"
	"testing"

	puth "go.puth.io"
	puthlaravel "go.puth.io/laravel"

	"app/tests"
)

// For the tests of the browser methods, which each call a method once so that it passes and once so that it fails.

// The options of a json parameter.
type object = map[string]any

// A browser of an application of its own, with a short timeout, so that a call that is meant to fail does so
// quickly. These tests share nothing, so they run in parallel.
func shim(t *testing.T) *puth.Browser {
	t.Helper()
	t.Parallel()

	return puthlaravel.NewBrowser(t, tests.New(t), puth.Timeout(750)).Browser
}

// The error has to be one, with the given text in its message:
//
//	fails(t, browser.Try().Click("#missing").Err(), "for selector")
func fails(t *testing.T, err error, message string) {
	t.Helper()

	if err == nil {
		t.Errorf("the call should have failed with %q", message)
	} else if !strings.Contains(err.Error(), message) {
		t.Errorf("the call failed without %q: %v", message, err)
	}
}

// The error of a call that returns a value instead of the browser.
func erring(browser *puth.Browser, call func(browser *puth.Browser)) error {
	tried := browser.Try()
	call(tried)

	return tried.Err()
}

// A field of an object that the instance returned.
func field(t *testing.T, value any, name string) any {
	t.Helper()

	fields, ok := value.(map[string]any)
	if !ok {
		t.Fatalf("%v is not an object with %q", value, name)
	}

	return fields[name]
}

func number(t *testing.T, value any) float64 {
	t.Helper()

	number, ok := value.(float64)
	if !ok {
		t.Fatalf("%v is not a number", value)
	}

	return number
}
