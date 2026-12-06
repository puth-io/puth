package feature_test

import (
	"testing"

	puth "go.puth.io"
)

// Waiting for what a page does a moment later. The waiting page changes 200ms after "Start" is pressed.

func TestElementsAreWaitedFor(t *testing.T) {
	page := waitingPage(t)

	page(true).WaitFor("#late").AssertSeeIn("#late", "Arrived")
	page(true).WaitForWith("#late", 700)
	page(true).WaitUntilMissing("#early").AssertNotPresent("#early")
	page(true).WaitUntilMissingWith("#fading", 700).AssertPresent("#fading")
	page(true).WaitForNotPresent("#early")
	page(true).WaitForNotPresentWith("#early", object{"timeout": 700})
	page(true).WaitForLink("Late link")
	page(true).WaitForLinkWith("Late", 700)
	page(true).WaitForInput("late_input")
	page(true).WaitForInputWith("late_input", 700)

	browser := page(false)
	fails(t, browser.Try().WaitFor("#late").Err(), "Waited 750ms for selector [#late]")
	fails(t, browser.Try().WaitForWith("#late", 100).Err(), "Waited 100ms for selector [#late]")
	fails(t, browser.Try().WaitUntilMissing("#early").Err(), "Waited 750ms for selector [#early]")
	fails(t, browser.Try().WaitUntilMissingWith("#early", 100).Err(), "Waited 100ms for selector [#early]")
	fails(t, browser.Try().WaitForNotPresent("#fading").Err(), "")
	fails(t, browser.Try().WaitForNotPresentWith("#fading", object{"timeout": 100}).Err(), "")
	fails(t, browser.Try().WaitForLink("Late link").Err(), "Did not see expected link [Late link] within [body].")
	fails(t, browser.Try().WaitForLinkWith("Late link", 100).Err(), "Did not see expected link")
	fails(t, browser.Try().WaitForInput("late_input").Err(), "Waited 750ms for selector")
	fails(t, browser.Try().WaitForInputWith("late_input", 100).Err(), "Waited 100ms for selector")
}

func TestTextIsWaitedFor(t *testing.T) {
	page := waitingPage(t)

	page(true).WaitForText("Arrived")
	page(true).WaitForTextWith([]string{"Arrived", "Done"}, 700, false)
	page(true).WaitForTextWith("arrived", nil, true)
	page(true).WaitForTextIn("#status", "Done")
	page(true).WaitForTextInWith("#status", "done", 700, true)
	page(true).WaitUntilMissingText("Leaving soon")
	page(true).WaitUntilMissingTextWith("leaving soon", 700, true)
	page(true).WaitUntilMissingTextIn("#status", "Waiting")
	page(true).WaitUntilMissingTextInWith("#status", "waiting", 700, true)

	browser := page(false)
	fails(t, browser.Try().WaitForText("Arrived").Err(), `Waited 750ms for text "Arrived" in selector [body]`)
	fails(t, browser.Try().WaitForTextWith("waiting", 100, false).Err(), `Waited 100ms for text "waiting"`)
	fails(t, browser.Try().WaitForTextIn("#status", "Done").Err(), `Waited 750ms for text "Done" in selector [body #status]`)
	// The timeout also covers finding #status, which can take longer than 100ms on a busy machine.
	fails(t, browser.Try().WaitForTextInWith("#status", "waiting", 400, false).Err(), `Waited 400ms for text "waiting"`)
	fails(t, browser.Try().WaitUntilMissingText("Leaving soon").Err(), `Waited 750ms for text "Leaving soon"`)
	fails(t, browser.Try().WaitUntilMissingTextWith("leaving soon", 100, true).Err(), `Waited 100ms for text "leaving soon"`)
	fails(t, browser.Try().WaitUntilMissingTextIn("#status", "Waiting").Err(), `Waited 750ms for text "Waiting" in selector [body #status]`)
	fails(t, browser.Try().WaitUntilMissingTextInWith("#status", "waiting", 400, true).Err(), `Waited 400ms for text "waiting"`)
}

func TestEventsAreWaitedFor(t *testing.T) {
	page := waitingPage(t)

	// Without a target the event is waited for on the prefix of the resolver, the body.
	page(true).WaitForEvent("pinged").AssertSee("Arrived")
	page(true).WaitForEventWith("ready-now", "window", nil).AssertSee("Arrived")
	page(true).WaitForEventWith("pinged", "#emitter", 700).AssertSee("Arrived")

	browser := page(false)
	fails(t, browser.Try().WaitForEventWith("ready-now", "document", 100).Err(), "Waited 100ms for event [ready-now]")
	fails(t, browser.Try().WaitForEventWith("pinged", "#emitter", nil).Err(), "Waited 750ms for event [pinged]")
	fails(t, browser.Try().WaitForEvent("pinged").Err(), "Waited 750ms for event [pinged]")
}

func TestConditionsAreWaitedFor(t *testing.T) {
	page := waitingPage(t)

	page(true).WaitUntil("window.ready === true").AssertSee("Arrived")
	page(true).WaitUntilWith("(state) => document.querySelector('#status').dataset.state === state", []string{"done"}, "never done", object{"timeout": 700})
	page(true).WaitUntilAttribute("#status", "innerText", "Done", "the status is never done")
	page(true).WaitUntilAttributeWith("#status", "innerText", []string{"Done", "Finished"}, "never", object{"timeout": 700})
	page(true).WaitUntilEnabled("#slow").AssertEnabled("#slow")
	page(true).WaitUntilEnabledWith("#slow", object{"timeout": 700})
	page(true).WaitUntilDisabled("#fast").AssertDisabled("#fast")
	page(true).WaitUntilDisabledWith("#fast", object{"timeout": 700})

	browser := page(false)
	fails(t, browser.Try().WaitUntilWith("window.ready === true", []any{}, nil, object{"timeout": 100}).Err(), "Failed to wait for function to be truthy")
	fails(t, browser.Try().WaitUntilWith("window.ready === true", []any{}, "never ready", object{"timeout": 100}).Err(), "never ready")
	// The timeout also covers finding the element, which can take longer than 100ms on a busy machine.
	fails(t, browser.Try().WaitUntilAttributeWith("#status", "innerText", "Done", "never done", object{"timeout": 400}).Err(), "never done")
	fails(t, browser.Try().WaitUntilEnabledWith("#slow", object{"timeout": 400}).Err(), "for element to be enabled")
	fails(t, browser.Try().WaitUntilDisabledWith("#fast", object{"timeout": 400}).Err(), "for element to be disabled")
	fails(t, browser.Try().WaitUntilEnabledWith("#missing", object{"timeout": 100}).Err(), "Waited 100ms for selector [#missing]")
}

// Returns a function that opens the waiting page again, with or without starting its changes.
func waitingPage(t *testing.T) func(started bool) *puth.Browser {
	t.Helper()
	browser := shim(t)

	return func(started bool) *puth.Browser {
		t.Helper()

		browser.Visit("/shim/waiting")
		if started {
			browser.Press("Start")
		}

		return browser
	}
}
