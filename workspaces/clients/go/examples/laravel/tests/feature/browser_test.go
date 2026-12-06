package feature_test

import (
	"fmt"
	"testing"
	"time"

	"go.laravel.com/laraveltest"
	puth "go.puth.io"
	puthlaravel "go.puth.io/laravel"

	"app/routes"
	"app/tests"
)

func TestTheHomePageRendersInABrowser(t *testing.T) {
	client := tests.New(t)

	puthlaravel.NewBrowser(t, client).Visit("/").AssertTitle("Laravel Go").AssertSee("Hello from the API")
}

func TestASavedNameIsFlashedInABrowser(t *testing.T) {
	client := tests.New(t)

	puthlaravel.NewBrowser(t, client).Visit("/").Type("name", "Ada").Press("Save").AssertSee("Hello Ada")
}

func TestEveryBrowserHasItsOwnSession(t *testing.T) {
	client := tests.New(t)
	ada, grace := puthlaravel.NewBrowser(t, client), puthlaravel.NewBrowser(t, client, puth.Viewport(1024, 600))

	if width := grace.Evaluate("window.innerWidth"); width != float64(1024) {
		t.Errorf("the page of the second browser is %v wide", width)
	}

	ada.Visit("/").Type("name", "Ada").Press("Save").AssertSee("Hello Ada")
	grace.Visit("/").Type("name", "Grace").Press("Save").AssertSee("Hello Grace")

	if status := ada.Visit("/").Text("#status"); status != "" {
		t.Errorf("the first browser was told %q", status)
	}
}

// The application answers on the goroutine of the test, while the test is inside a call of its browser.
func TestTheApplicationAnswersWhileTheBrowserIsCalled(t *testing.T) {
	client := tests.New(t)
	browser := puthlaravel.NewBrowser(t, client)

	page := browser.Visit("/").AssertSee("Ticks:").Text("#page")

	before := routes.Ticks(page)
	time.Sleep(500 * time.Millisecond)
	if answered := routes.Ticks(page) - before; answered != 0 {
		t.Errorf("the application answered %d requests while the test made no call", answered)
	}

	// The page asks every 100ms.
	browser.Pause(1000)
	if answered := routes.Ticks(page) - before; answered < 5 {
		t.Errorf("the application answered %d requests while the browser paused", answered)
	}
}

func TestAConcurrentPortalAnswersBetweenCalls(t *testing.T) {
	client := tests.New(t)
	browser := puthlaravel.NewBrowser(t, client, puth.Concurrent())

	page := browser.Visit("/").AssertSee("Ticks:").Text("#page")

	before := routes.Ticks(page)
	time.Sleep(time.Second)
	if answered := routes.Ticks(page) - before; answered < 5 {
		t.Errorf("the application answered %d requests while the test made no call", answered)
	}
}

// Tests run in parallel, and the browser of each is answered by the application of that test.
func TestABrowserReachesTheApplicationOfItsTest(t *testing.T) {
	for _, name := range []string{"First", "Second"} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			client := tests.New(t, laraveltest.Env(map[string]string{"APP_NAME": name}))
			browser := puthlaravel.NewBrowser(t, client)

			for range 5 {
				if shown := browser.Visit("/").Text("#name"); shown != name {
					t.Fatalf("the browser reached the application %q", shown)
				}
			}
		})
	}
}

// What the test changes in its application, like the time, is what the browser gets.
func TestTheBrowserSeesTheTimeOfTheTest(t *testing.T) {
	client := tests.New(t)
	client.TravelTo(client.Now().AddDate(2, 0, 0))

	puthlaravel.NewBrowser(t, client).Visit("/").AssertSee(fmt.Sprintf("Year %d", time.Now().Year()+2))
}
