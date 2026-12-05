package puth

import (
	"encoding/json"
	"fmt"
)

// Error is why a step failed.
type Error struct {
	// The step as the test called it: AssertSee("Welcome").
	Step string
	// What the instance said went wrong.
	Message string
	// Set when an assertion did not hold, and the instance sent what it expected and found.
	Expected, Actual any
	// Whether an assertion did not hold. Otherwise the instance could not run the call, for example because an
	// element was not found.
	Expectation bool
	// The code of the instance for what went wrong, if it has one.
	Code string
}

func (e *Error) Error() string {
	message := e.Message
	if e.Step != "" {
		message = e.Step + " failed: " + message
	}
	if e.Expected != nil || e.Actual != nil {
		message += fmt.Sprintf("\n\nexpected: %s\nactual:   %s", shown(e.Expected), shown(e.Actual))
	}

	return message
}

// A value as the test would write it, cut off when it is long, like the HTML of a page.
func shown(value any) string {
	encoded, err := json.Marshal(value)
	if err != nil {
		return fmt.Sprint(value)
	}

	if runes := []rune(string(encoded)); len(runes) > 80 {
		return string(runes[:80]) + "…"
	}

	return string(encoded)
}
