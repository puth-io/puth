package feature_test

import (
	"context"
	"slices"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/eventtest"
	"go.laravel.com/httpclienttest"
	"go.laravel.com/queuetest"
	puth "go.puth.io"
	puthlaravel "go.puth.io/laravel"

	"app/events"
	"app/jobs"
	"app/services"
	"app/tests"
)

// What a test replaces in its application is what the requests of its browser get, because the application
// answers them inside the test. The first test is the other half of every test after it: the same page without
// a replacement, where each of their assertions would fail.

func TestWithoutAFakeTheBrowserGetsTheRealThing(t *testing.T) {
	client := tests.New(t)
	browser := puthlaravel.NewBrowser(t, client)

	browser.Visit("/orders").
		AssertSeeIn("#shipping", "Standard shipping").
		AssertSeeIn("#stock", "Stock unknown").
		Type("item", "Widget").
		Press("Order").
		// The listener of the event and the queued job ran.
		AssertSeeIn("#log", "Order placed: Widget").
		AssertSeeIn("#log", "Packed: Widget")

	client.AssertDatabaseCount("notes", 2)
}

// A service of the application that the test swaps for its own, which also records how it was called.
type express struct {
	items []string
}

func (e *express) Rate(_ context.Context, item string) string {
	e.items = append(e.items, item)

	return "Express shipping"
}

func TestTheBrowserGetsASwappedService(t *testing.T) {
	client := tests.New(t)
	shipping := &express{}
	services.From(client.Context()).Shipping = shipping
	browser := puthlaravel.NewBrowser(t, client)

	browser.Visit("/orders").AssertSeeIn("#shipping", "Express shipping").AssertDontSee("Standard shipping")

	if !slices.Equal(shipping.items, []string{"Widget"}) {
		t.Errorf("the service was asked for %v", shipping.items)
	}
}

// A mock may end the test from inside a request, as it runs on the goroutine of the test.
type strict struct {
	t       testing.TB
	allowed string
	calls   int
}

func (s *strict) Rate(_ context.Context, item string) string {
	s.t.Helper()
	if item != s.allowed {
		s.t.Fatalf("the service was asked for %q, which the test did not expect", item)
	}
	s.calls++

	return "Mocked shipping"
}

func TestAMockOfTheTestIsCalledByTheRequestsOfTheBrowser(t *testing.T) {
	client := tests.New(t)
	mock := &strict{t: t, allowed: "Widget"}
	services.From(client.Context()).Shipping = mock
	browser := puthlaravel.NewBrowser(t, client)

	browser.Visit("/orders").AssertSeeIn("#shipping", "Mocked shipping")
	browser.Refresh().AssertSeeIn("#shipping", "Mocked shipping")

	if mock.calls != 2 {
		t.Errorf("the mock was called %d times", mock.calls)
	}
}

func TestTheBrowserGetsAFakedHTTPResponse(t *testing.T) {
	client := tests.New(t)
	stock := httpclienttest.New(client).Respond("*/stock", httpclienttest.Text("7")).PreventStrayRequests()
	browser := puthlaravel.NewBrowser(t, client)

	browser.Visit("/orders").AssertSeeIn("#stock", "In stock: 7").AssertDontSee("Stock unknown")

	stock.AssertSentCount(1)
	stock.AssertSent(func(request *httpclienttest.Request) bool {
		return request.URL == services.From(client.Context()).StockURL
	})
}

func TestAnEventOfTheBrowserIsFaked(t *testing.T) {
	client := tests.New(t)
	dispatched := eventtest.New(client, eventtest.Only(events.OrderPlaced{}))
	browser := puthlaravel.NewBrowser(t, client)

	browser.Visit("/orders").Type("item", "Widget").Press("Order").AssertSeeIn("#log", "Packed: Widget")

	dispatched.AssertDispatched(func(e events.OrderPlaced) bool { return e.Item == "Widget" })
	dispatched.AssertDispatchedTimes[events.OrderPlaced](1)
	// The fake recorded the event instead of running its listener.
	browser.AssertDontSeeIn("#log", "Order placed")
	client.AssertDatabaseMissing("notes", db.Values{"body": "Order placed: Widget"})
}

func TestAJobOfTheBrowserIsFaked(t *testing.T) {
	client := tests.New(t)
	queued := queuetest.New(client)
	browser := puthlaravel.NewBrowser(t, client)

	browser.Visit("/orders").Type("item", "Widget").Press("Order").AssertSeeIn("#log", "Order placed: Widget")

	queued.AssertPushed(func(job queuetest.Job[jobs.PackOrder]) bool { return job.Job.Item == "Widget" })
	queued.AssertPushedTimes[jobs.PackOrder](1)
	// The fake recorded the job instead of running it.
	browser.AssertDontSeeIn("#log", "Packed")
	client.AssertDatabaseMissing("notes", db.Values{"body": "Packed: Widget"})
}

// The fakes hold for requests that are answered beside the test too.
func TestFakesHoldForAConcurrentPortal(t *testing.T) {
	client := tests.New(t)
	shipping := &express{}
	services.From(client.Context()).Shipping = shipping
	stock := httpclienttest.New(client).Respond("*/stock", httpclienttest.Text("7"))
	dispatched := eventtest.New(client, eventtest.Only(events.OrderPlaced{}))
	queued := queuetest.New(client)
	browser := puthlaravel.NewBrowser(t, client, puth.Concurrent())

	browser.Visit("/orders").
		AssertSeeIn("#shipping", "Express shipping").
		AssertSeeIn("#stock", "In stock: 7").
		Type("item", "Widget").
		Press("Order").
		AssertSeeIn("#stock", "In stock: 7")

	stock.AssertSentCount(2)
	dispatched.AssertDispatchedTimes[events.OrderPlaced](1)
	queued.AssertPushedTimes[jobs.PackOrder](1)
	client.AssertDatabaseEmpty("notes")
}
