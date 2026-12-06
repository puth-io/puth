package feature_test

import "testing"

// Alerts, confirmations and prompts.

func TestDialogsAreAnswered(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/dialogs").
		Press("Alert").
		WaitForDialog().
		AssertDialogOpened("Saved!").
		AcceptDialog().
		AssertSeeIn("#result", "Alert closed").
		Press("Confirm").
		AssertDialogOpened("Are you sure?").
		AcceptDialog().
		AssertSeeIn("#result", "Confirmed: true").
		Press("Confirm").
		DismissDialog().
		AssertSeeIn("#result", "Confirmed: false").
		Press("Prompt").
		TypeInDialog("A").
		TypeInDialog("da").
		AcceptDialog().
		AssertSeeIn("#result", "Prompted: Ada").
		Press("Prompt").
		AcceptDialogWith("Grace").
		AssertSeeIn("#result", "Prompted: Grace").
		Press("Prompt").
		DismissDialog().
		AssertSeeIn("#result", "Prompted: null")

	fails(t, browser.Try().Press("Alert").AssertDialogOpened("Deleted!").Err(), "Expected dialog message [Deleted!] does not equal actual message [Saved!]")
	browser.AcceptDialogWith(nil).AssertSeeIn("#result", "Alert closed")
}
