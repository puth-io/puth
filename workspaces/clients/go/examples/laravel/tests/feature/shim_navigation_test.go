package feature_test

import (
	"reflect"
	"strings"
	"testing"
	"time"

	"go.laravel.com/config"
	puth "go.puth.io"
	puthlaravel "go.puth.io/laravel"

	"app/tests"
)

// Navigation, the URL, pages and frames.

// A browser as shim returns it, and the URL of its application without a slash at the end.
func shimAt(t *testing.T) (browser *puth.Browser, url string) {
	t.Helper()
	t.Parallel()
	client := tests.New(t)

	return puthlaravel.NewBrowser(t, client, puth.Timeout(750)).Browser, strings.TrimSuffix(config.From(client.Context()).App.URL, "/")
}

func TestVisitOpensAURL(t *testing.T) {
	browser := shim(t)

	browser.Visit("/shim/elements").AssertPathIs("/shim/elements")
	browser.Blank()
	if url := browser.Url(); url != "about:blank" {
		t.Errorf("the blank page is at %q", url)
	}

	fails(t, browser.Try().Visit("http://127.0.0.1:1/").Err(), "net::ERR_")
}

func TestTheContentOfAPageIsSet(t *testing.T) {
	browser := shim(t)

	browser.SetContent("<title>Set</title><h1>Content</h1>").AssertTitle("Set").AssertSee("Content")
	browser.SetContentWith("<h1>Again</h1>", object{"waitUntil": "load"}).AssertSee("Again").AssertDontSee("Content")

	fails(t, browser.Try().SetContentWith("<h1>Never</h1>", object{"waitUntil": "never"}).Err(), "")
}

func TestTheHistoryIsWalked(t *testing.T) {
	browser := shim(t)

	browser.Visit("/shim/elements").Visit("/shim/forms").Back().AssertPathIs("/shim/elements")
	browser.Forward().AssertPathIs("/shim/forms")
	browser.BackWith(object{"waitUntil": "load"}).AssertPathIs("/shim/elements")
	browser.ForwardWith(object{"waitUntil": "load"}).AssertPathIs("/shim/forms")

	browser.Type("name", "Changed").AssertInputValue("name", "Changed").Refresh().AssertInputValue("name", "Ada")
	browser.Type("name", "Changed").RefreshWith(object{"waitUntil": "load"}).AssertInputValue("name", "Ada")
}

func TestThePartsOfTheURLAreRead(t *testing.T) {
	browser, url := shimAt(t)
	scheme, authority, _ := strings.Cut(url, "://")
	host, port, found := strings.Cut(authority, ":")
	if !found {
		port = "80"
	}

	browser.Visit("/shim/elements?page=2")

	for name, read := range map[string][2]string{
		"URL":    {browser.Url(), url + "/shim/elements?page=2"},
		"scheme": {browser.Scheme(), scheme},
		"host":   {browser.Host(), host},
		"port":   {browser.Port(), port},
		"path":   {browser.Path(), "/shim/elements"},
		"title":  {browser.Title(), "Elements - Puth"},
	} {
		if read[0] != read[1] {
			t.Errorf("the %s is %q instead of %q", name, read[0], read[1])
		}
	}
	if !strings.Contains(browser.Content(), "<h1>Elements</h1>") {
		t.Error("the content lacks the heading")
	}

	browser.AssertSchemeIs(scheme).AssertSchemeIsNot("ftp").AssertHostIs(host).AssertHostIsNot("example.com")
	browser.AssertPortIs(port).AssertPortIsNot("1")

	fails(t, browser.Try().AssertSchemeIs("ftp").Err(), "does not equal expected scheme [ftp]")
	fails(t, browser.Try().AssertSchemeIsNot(scheme).Err(), "should not equal the actual value")
	fails(t, browser.Try().AssertHostIs("example.com").Err(), "does not equal expected host [example.com]")
	fails(t, browser.Try().AssertHostIsNot(host).Err(), "should not equal the actual value")
	fails(t, browser.Try().AssertPortIs("1").Err(), "does not equal expected port [1]")
	fails(t, browser.Try().AssertPortIsNot(port).Err(), "should not equal the actual value")
}

func TestTheTitleAndTheURLAreAsserted(t *testing.T) {
	browser, url := shimAt(t)

	browser.
		Visit("/shim/elements").
		AssertTitle("Elements - Puth").
		AssertTitleContains("Elements").
		AssertUrlIs("/shim/elements").
		AssertUrlIs(url+"/shim/elements").
		AssertUrlIsWith("/shim/elements", object{"timeout": 2000})

	fails(t, browser.Try().AssertTitle("Forms").Err(), "Expected title [Forms] does not equal actual title [Elements - Puth]")
	fails(t, browser.Try().AssertTitleContains("Forms").Err(), "Did not see expected value [Forms] within title")
	fails(t, browser.Try().AssertUrlIs("/shim/forms").Err(), "does not equal expected URL [/shim/forms]")
	fails(t, browser.Try().AssertUrlIsWith("/shim/forms", object{"timeout": 100}).Err(), "does not equal expected URL")
}

func TestThePathIsAsserted(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/elements").
		AssertPathIs("/shim/elements").
		AssertPathIs("/shim/*").
		AssertPathIsNot("/shim/forms").
		AssertPathBeginsWith("/shim").
		AssertPathEndsWith("/elements").
		AssertPathContains("im/el")

	fails(t, browser.Try().AssertPathIs("/shim/forms").Err(), "does not equal expected path [/shim/forms]")
	fails(t, browser.Try().AssertPathIsNot("/shim/elements").Err(), "should not equal the actual value")
	fails(t, browser.Try().AssertPathBeginsWith("/forms").Err(), "does not begin with expected path [/forms]")
	fails(t, browser.Try().AssertPathEndsWith("/forms").Err(), "does not end with expected path [/forms]")
	fails(t, browser.Try().AssertPathContains("forms").Err(), "does not contain the expected string [forms]")
}

func TestTheQueryStringAndTheFragmentAreAsserted(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/elements?page=2&sort=name#details").
		AssertQueryStringHas("page").
		AssertQueryStringHasWith("sort", "name").
		AssertQueryStringHasWith("sort", nil).
		AssertQueryStringMissing("filter").
		AssertFragmentIs("details").
		AssertFragmentIs("det*").
		AssertFragmentBeginsWith("det").
		AssertFragmentIsNot("summary")

	fails(t, browser.Try().AssertQueryStringHas("filter").Err(), "Did not see expected query string parameter [filter]")
	fails(t, browser.Try().AssertQueryStringHasWith("page", "3").Err(), "had value [2], but expected [3]")
	fails(t, browser.Try().AssertQueryStringMissing("page").Err(), "Found unexpected query string parameter [page]")
	fails(t, browser.Try().AssertFragmentIs("summary").Err(), "does not equal expected fragment [summary]")
	fails(t, browser.Try().AssertFragmentBeginsWith("sum").Err(), "does not begin with expected fragment [sum]")
	fails(t, browser.Try().AssertFragmentIsNot("details").Err(), "Actual fragment [details]")
}

func TestAChangeOfTheLocationIsWaitedFor(t *testing.T) {
	browser := shim(t)

	browser.Visit("/shim/waiting").Press("Go").WaitForLocation("/shim/elements").AssertQueryStringHas("from")
	browser.Visit("/shim/waiting").Press("Go").WaitForLocationWith("/shim/elements", 700)

	fails(t, browser.Try().WaitForLocation("/shim/forms").Err(), "does not equal expected URL [/shim/forms]")
	fails(t, browser.Try().WaitForLocationWith("/shim/forms", 100).Err(), "does not equal expected URL [/shim/forms]")
}

func TestPagesAreListedAndSwitchedTo(t *testing.T) {
	browser := shim(t)

	browser.Visit("/shim/elements").Click("#new-tab")
	var pages []any
	for {
		pages, _ = browser.OpenPages().([]any)
		if len(pages) == 2 && field(t, pages[1], "title") != "" {
			break
		}
		browser.Pause(50)
	}
	if first := (object{"index": float64(0), "url": browser.Url(), "title": "Elements - Puth"}); !reflect.DeepEqual(pages[0], first) {
		t.Errorf("the first page is %v", pages[0])
	}

	// The page that the page opened is answered by the application too.
	if title := field(t, pages[1], "title"); title != "Frame" {
		t.Errorf("the second page has the title %v", title)
	}
	second := browser.OnPage(1)
	second.AssertPathIs("/shim/frame").AssertSee("Inside the frame").Visit("/shim/forms").AssertTitle("Forms - Puth")
	if !second.IsPage() {
		t.Error("the second page is not a page")
	}
	browser.AssertPathIs("/shim/elements")

	fails(t, browser.Try().OnPage(5).Err(), "There is no open page with index [5]")
}

func TestAFrameIsABrowserOfItsOwn(t *testing.T) {
	browser := shim(t)

	frame := browser.Visit("/shim/elements").WithinIframe("#frame")
	frame.AssertSee("Inside the frame").AssertInputValue("inner", "Framed").AssertDontSee("Elements")
	if frame.IsPage() {
		t.Error("the frame is a page")
	}
	if !browser.IsPage() {
		t.Error("the browser is not a page")
	}

	fails(t, browser.Try().WithinIframe("#box").Err(), "has no frame attached")
	fails(t, browser.Try().WithinIframe("#missing").Err(), "for selector [body #missing]")
	fails(t, frame.Try().Refresh().Err(), "Calling [refresh] on an iframe is not supported")
	fails(t, frame.Try().Back().Err(), "Calling [back] on an iframe is not supported")
	fails(t, frame.Try().Forward().Err(), "Calling [forward] on an iframe is not supported")
}

func TestACloneIsTheSamePage(t *testing.T) {
	browser := shim(t)

	clone := browser.Visit("/shim/forms").Clone()
	clone.Type("name", "Grace")

	browser.AssertInputValue("name", "Grace")
}

func TestScriptsRunInThePage(t *testing.T) {
	browser := shim(t)
	browser.Visit("/shim/elements")

	if title := browser.Evaluate("document.title"); title != "Elements - Puth" {
		t.Errorf("the title is %v", title)
	}
	if sums := browser.Evaluate([]string{"1 + 1", "2 + 2"}); !reflect.DeepEqual(sums, []any{float64(2), float64(4)}) {
		t.Errorf("the sums are %v", sums)
	}
	if sum := browser.EvaluateWith("(a, b) => a + b", []int{1, 2}); sum != float64(3) {
		t.Errorf("the sum is %v", sum)
	}
	browser.AssertScript("document.querySelectorAll('li').length === 3").AssertScriptWith("document.title", "Elements - Puth")
	browser.AssertSourceHas("<h1>Elements</h1>").AssertSourceMissing("<h1>Forms</h1>")

	fails(t, erring(browser, func(browser *puth.Browser) { browser.Evaluate("(() => { throw new Error('boom') })()") }), "boom")
	fails(t, erring(browser, func(browser *puth.Browser) { browser.EvaluateWith("() => { throw new Error('boom') }", []any{}) }), "boom")
	fails(t, browser.Try().AssertScript("1 === 2").Err(), "JavaScript expression [1 === 2] mismatched")
	fails(t, browser.Try().AssertScriptWith("document.title", "Forms").Err(), "JavaScript expression [document.title] mismatched")
	fails(t, browser.Try().AssertSourceHas("<h1>Forms</h1>").Err(), "Did not find expected source code")
	fails(t, browser.Try().AssertSourceMissing("<h1>Elements</h1>").Err(), "Found unexpected source code")
}

func TestAPauseWaitsAndQuitEndsTheBrowser(t *testing.T) {
	browser := shim(t)
	browser.Visit("/shim/elements")

	started := time.Now()
	browser.Pause(300)
	if paused := time.Since(started); paused < 300*time.Millisecond {
		t.Errorf("the pause took %s", paused)
	}

	browser.Quit()
	if erring(browser, func(browser *puth.Browser) { browser.Title() }) == nil {
		t.Error("a browser that quit still has a title")
	}
}
