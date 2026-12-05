package puth

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"runtime"
	"slices"
	"strings"
	"testing"
)

// The reference to an object on the instance. Objects are sent as their reference.
type representation struct {
	ID         string `json:"id"`
	Type       string `json:"type"`
	Represents string `json:"represents"`
}

// What a call returned, as the instance sends it.
type generic struct {
	representation
	Value   json.RawMessage `json:"value"`
	Code    string          `json:"code"`
	Message string          `json:"message"`
	// Binary data, like a screenshot, which is the whole response instead of JSON.
	bytes []byte
}

// The returned value as plain JSON. An array of values comes with every item wrapped like a return value of
// its own, and an object of the instance is its reference.
func (g *generic) plain() json.RawMessage {
	switch g.Type {
	case "GenericValue", "GenericValues", "GenericObjects":
		if len(g.Value) > 0 {
			return g.Value
		}
	case "GenericArray":
		var items []*generic
		if json.Unmarshal(g.Value, &items) == nil {
			plain := make([]json.RawMessage, len(items))
			for index, item := range items {
				plain[index] = item.plain()
			}
			if encoded, err := json.Marshal(plain); err == nil {
				return encoded
			}
		}
	case "GenericObject":
		if encoded, err := json.Marshal(g.representation); err == nil {
			return encoded
		}
	}

	return json.RawMessage("null")
}

// The context of a test on the instance, with the browsers of the test.
type session struct {
	t        testing.TB
	instance string
	http     *http.Client
	rep      representation
	portal   *portal
}

func newSession(t testing.TB, settings *settings, group string) (*session, error) {
	s := &session{t: t, instance: settings.instance, http: &http.Client{}}

	create := map[string]any{
		"snapshot": settings.snapshot,
		"test":     map[string]any{"name": t.Name(), "group": group},
		"group":    group,
	}
	if settings.portalURL != "" {
		if err := s.supports("portal-socket", "portal-browser-id"); err != nil {
			return nil, err
		}
		create["portal"] = true
		create["supports"] = map[string]any{"portal": map[string]any{"urlPrefixes": []string{settings.portalURL}}}
	}

	if err := s.send(http.MethodPost, "/context", create, &s.rep); err != nil {
		return nil, fmt.Errorf("the context could not be created: %w", err)
	}
	if settings.portalURL != "" {
		portal, err := connectPortal(s, settings)
		if err != nil {
			// The context exists already, so it is ended like one of a test.
			s.end()
			return nil, err
		}
		s.portal = portal
	}

	return s, nil
}

// Whether a further browser of the test can be started with these settings, which may not ask for another
// context than the one the first browser created.
func (s *session) accepts(settings *settings) error {
	switch {
	case s.portal == nil && settings.portalURL != "":
		return fmt.Errorf("the first browser of the test was started without a portal, so no later one can have it: set it for all of them with puth.Use before the first one")
	case s.portal != nil && settings.portalURL != "" && settings.portalURL != s.portal.url:
		return fmt.Errorf("the browsers of a test share the URL of their portal, which is %s and not %s", s.portal.url, settings.portalURL)
	}

	return nil
}

func (s *session) browser(settings *settings) (*Browser, error) {
	result, err := s.call(s.rep, "createBrowserShim", settings.launch, settings.browser)
	if err != nil {
		return nil, err
	}
	if result.Type != "GenericObject" {
		return nil, fmt.Errorf("the instance returned %q instead of a browser", result.Type)
	}

	browser := &Browser{s: s, rep: result.representation, id: result.ID}
	if s.portal != nil && settings.handler != nil {
		s.portal.handle(browser.id, settings.handler)
	}

	return browser, nil
}

// Fails unless the instance has the capabilities.
func (s *session) supports(capabilities ...string) error {
	var health struct {
		Capabilities []string `json:"capabilities"`
	}
	if err := s.send(http.MethodGet, "/health", nil, &health); err != nil {
		return err
	}

	var missing []string
	for _, capability := range capabilities {
		if !slices.Contains(health.Capabilities, capability) {
			missing = append(missing, capability)
		}
	}
	if len(missing) > 0 {
		return fmt.Errorf("the portal needs a newer Puth instance: %s lacks the capabilities %s", s.instance, strings.Join(missing, ", "))
	}

	return nil
}

// Calls a function of an object on the instance. While the instance works on it, the portal answers the
// requests of the browser on the goroutine that called, see portal.go.
func (s *session) call(on representation, function string, parameters ...any) (*generic, error) {
	if s.portal == nil || s.portal.concurrent {
		return s.roundTrip(on, function, parameters)
	}

	type outcome struct {
		result *generic
		err    error
	}
	done := make(chan outcome, 1)
	go func() {
		result, err := s.roundTrip(on, function, parameters)
		done <- outcome{result, err}
	}()

	for {
		select {
		case outcome := <-done:
			return outcome.result, outcome.err
		default:
		}

		if request := s.portal.next(); request != nil {
			s.portal.answer(request)
			continue
		}

		select {
		case outcome := <-done:
			return outcome.result, outcome.err
		case <-s.portal.arrived:
		}
	}
}

func (s *session) roundTrip(on representation, function string, parameters []any) (*generic, error) {
	if parameters == nil {
		parameters = []any{}
	}
	packet := map[string]any{"context": s.rep, "type": on.Type, "id": on.ID, "function": function, "parameters": parameters}

	result := &generic{}
	if err := s.send(http.MethodPatch, "/context/call", packet, result); err != nil {
		return nil, err
	}

	switch result.Type {
	case "ExpectationFailed":
		var failed struct {
			Message  string `json:"message"`
			Expected any    `json:"expected"`
			Actual   any    `json:"actual"`
		}
		_ = json.Unmarshal(result.Value, &failed)
		if failed.Message == "" {
			failed.Message = "The expectation failed."
		}
		return nil, &Error{Message: failed.Message, Expected: failed.Expected, Actual: failed.Actual, Expectation: true}
	case "error":
		if result.Message == "" {
			result.Message = "The server reported an error."
		}
		return nil, &Error{Message: result.Message, Code: result.Code}
	}

	return result, nil
}

// Sends a request to the instance and reads its answer into `into`: JSON, or binary data for a *generic.
func (s *session) send(method, path string, body, into any) error {
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return fmt.Errorf("the call can't be sent as JSON: %w", err)
		}
		reader = bytes.NewReader(encoded)
	}

	request, err := http.NewRequestWithContext(context.Background(), method, s.instance+path, reader)
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")

	response, err := s.http.Do(request)
	if err != nil {
		return fmt.Errorf("could not reach the Puth instance at %s: %w", s.instance, err)
	}
	defer response.Body.Close()

	data, err := io.ReadAll(response.Body)
	if err != nil {
		return fmt.Errorf("could not read the answer of the Puth instance: %w", err)
	}
	if response.StatusCode >= 400 {
		return fmt.Errorf("the Puth instance answered %s: %s", response.Status, bytes.TrimSpace(data))
	}

	if result, ok := into.(*generic); ok && strings.HasPrefix(response.Header.Get("Content-Type"), "application/octet-stream") {
		result.bytes = data
		return nil
	}
	if err := json.Unmarshal(data, into); err != nil {
		return fmt.Errorf("the Puth instance answered with something that is not understood: %w", err)
	}

	return nil
}

// Ends the context: marks it as failed when the test failed, and destroys it. The test has its outcome already,
// so what goes wrong here is logged next to it.
func (s *session) end() {
	// No request of the browser is answered anymore, so these calls don't go through the portal.
	if s.t.Failed() || panicking() {
		if _, err := s.roundTrip(s.rep, "testFailed", nil); err != nil {
			s.t.Logf("puth: the context could not be marked as failed: %v", err)
		}
	}
	if _, err := s.roundTrip(s.rep, "destroy", []any{map[string]any{}}); err != nil {
		s.t.Logf("puth: the context of the test could not be ended: %v", err)
	}
	if s.portal != nil {
		s.portal.close()
	}
}

// Whether the goroutine is unwinding from a panic. The cleanups of a test that panicked run before the testing
// package marks it as failed, so t.Failed() is still false in them, and they are not called by a deferred
// function directly, so recover() returns nil. What is left is the stack, which has the frame of the panic.
func panicking() bool {
	callers := make([]uintptr, 64)
	frames := runtime.CallersFrames(callers[:runtime.Callers(2, callers)])
	for {
		frame, more := frames.Next()
		if frame.Function == "runtime.gopanic" {
			return true
		}
		if !more {
			return false
		}
	}
}
