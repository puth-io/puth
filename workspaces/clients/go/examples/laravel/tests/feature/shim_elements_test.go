package feature_test

import (
	"bytes"
	"reflect"
	"testing"

	puth "go.puth.io"
)

// Reading and asserting what a page shows, selectors, cookies and the window.

func TestTextAndAttributesAreRead(t *testing.T) {
	browser := shim(t)
	browser.Visit("/shim/elements")

	if text := browser.Text("#greeting"); text != "Hello World" {
		t.Errorf("the text is %q", text)
	}
	if title := browser.Attribute("#box", "title"); title != "A box" {
		t.Errorf("the title is %v", title)
	}
	if hidden := browser.Attribute("#box", "hidden"); hidden != false {
		t.Errorf("hidden is %v", hidden)
	}
	if unknown := browser.Attribute("#box", "unknown"); unknown != nil {
		t.Errorf("an unknown attribute is %v", unknown)
	}

	fails(t, erring(browser, func(browser *puth.Browser) { browser.Text("#missing") }), "for selector [body #missing]")
	fails(t, erring(browser, func(browser *puth.Browser) { browser.Attribute("#missing", "title") }), "for selector [body #missing]")
}

func TestTextIsAsserted(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/elements").
		AssertSee("Hello World").
		AssertSeeWith("hello world", true).
		AssertDontSee("Hidden text").
		AssertDontSeeWith("hello world", false).
		AssertSeeIn("#list", "Two").
		AssertSeeInWith("#list", "two", true).
		AssertDontSeeIn("#list", "Four").
		AssertDontSeeInWith("#list", "two", false).
		AssertTextIs("#greeting", "Hello World").
		AssertTextIs("#greeting", "  Hello \n World ").
		AssertSeeAnythingIn("#list").
		AssertSeeNothingIn("#empty").
		AssertCount("#list li", 3).
		AssertCount("#list span", 0)

	fails(t, browser.Try().AssertSee("Goodbye").Err(), "Did not see expected text [Goodbye] within element []")
	fails(t, browser.Try().AssertSeeWith("hello world", false).Err(), "Did not see expected text [hello world]")
	fails(t, browser.Try().AssertDontSee("Hello World").Err(), "Saw unexpected text [Hello World] within element []")
	fails(t, browser.Try().AssertDontSeeWith("hello world", true).Err(), "Saw unexpected text [hello world]")
	fails(t, browser.Try().AssertSeeIn("#list", "Four").Err(), "Did not see expected text [Four] within element [#list]")
	fails(t, browser.Try().AssertSeeInWith("#list", "two", false).Err(), "Did not see expected text [two] within element [#list]")
	fails(t, browser.Try().AssertDontSeeIn("#list", "Two").Err(), "Saw unexpected text [Two] within element [#list]")
	fails(t, browser.Try().AssertDontSeeInWith("#list", "two", true).Err(), "Saw unexpected text [two] within element [#list]")
	fails(t, browser.Try().AssertTextIs("#greeting", "Hello").Err(), "Expected text [Hello] in element [#greeting], but found [Hello World]")
	fails(t, browser.Try().AssertSeeAnythingIn("#empty").Err(), "within element [#empty]")
	fails(t, browser.Try().AssertSeeNothingIn("#list").Err(), "within element [#list]")
	fails(t, browser.Try().AssertCount("#list li", 2).Err(), "Expected [2] elements matching selector [#list li], but found [3]")
	fails(t, browser.Try().AssertSeeIn("#missing", "Two").Err(), "for selector [body #missing]")
}

func TestLinksAreAsserted(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/elements").
		// A link is seen by a part of its text, as in Dusk.
		AssertSeeLink("Forms").
		AssertSeeLink("New").
		AssertSeeLinkWith("Home", "#home-link", object{"timeout": 2000}).
		AssertDontSeeLink("Missing").
		AssertDontSeeLink("/shim/forms").
		AssertDontSeeLinkWith("Forms", "#home-link", object{"timeout": 2000})

	fails(t, browser.Try().AssertSeeLink("Missing").Err(), "Did not see expected link [Missing] within [body].")
	fails(t, browser.Try().AssertSeeLinkWith("Forms", "#home-link", object{"timeout": 100}).Err(), "Did not see expected link [Forms]")
	fails(t, browser.Try().AssertDontSeeLink("Forms").Err(), "Saw unexpected link [Forms] within [body].")
	fails(t, browser.Try().AssertDontSeeLinkWith("Home", "#home-link", object{"timeout": 100}).Err(), "Saw unexpected link [Home]")
}

func TestAttributesAreAsserted(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/elements").
		AssertAttribute("#box", "title", "A box").
		AssertAttributeMissing("#box", "lang").
		AssertAttributeContains("#box", "class", "primary").
		AssertAttributeDoesntContain("#box", "class", "secondary").
		AssertAriaAttribute("#box", "expanded", "true").
		AssertDataAttribute("#box", "state", "open")

	fails(t, browser.Try().AssertAttribute("#box", "title", "Another").Err(), "Did not see expected attribute [title] within element [#box]")
	fails(t, browser.Try().AssertAttributeMissing("#box", "title").Err(), "Saw unexpected attribute [title] within element [#box]")
	fails(t, browser.Try().AssertAttributeContains("#box", "class", "secondary").Err(), "Attribute 'class' does not contain [secondary]")
	fails(t, browser.Try().AssertAttributeDoesntContain("#box", "class", "primary").Err(), "Attribute 'class' contains [primary]")
	fails(t, browser.Try().AssertAriaAttribute("#box", "expanded", "false").Err(), "Did not see expected attribute [aria-expanded]")
	fails(t, browser.Try().AssertDataAttribute("#box", "state", "closed").Err(), "Did not see expected attribute [data-state]")
}

func TestPresenceAndVisibilityAreAsserted(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/elements").
		AssertVisible("#box").
		AssertVisibleWith("#box", object{"timeout": 2000}).
		AssertMissing("#nowhere").
		// As in Dusk, an element that is in the page but not displayed is missing.
		AssertMissing("#hidden").
		AssertMissingWith("#nowhere", object{"timeout": 2000}).
		AssertPresent("#hidden").
		AssertPresentWith("#box", object{"timeout": 2000}).
		AssertNotPresent("#nowhere").
		AssertNotPresentWith("#nowhere", object{"timeout": 2000})

	fails(t, browser.Try().AssertVisible("#hidden").Err(), "for selector [body #hidden]")
	fails(t, browser.Try().AssertVisibleWith("#hidden", object{"timeout": 100}).Err(), "Waited 100ms for selector [body #hidden]")
	fails(t, browser.Try().AssertMissing("#box").Err(), "Saw unexpected element [#box]")
	fails(t, browser.Try().AssertMissingWith("#box", object{"timeout": 100}).Err(), "Saw unexpected element [#box]")
	fails(t, browser.Try().AssertPresent("#nowhere").Err(), "for selector [body #nowhere]")
	fails(t, browser.Try().AssertPresentWith("#nowhere", object{"timeout": 100}).Err(), "Waited 100ms for selector [body #nowhere]")
	fails(t, browser.Try().AssertNotPresent("#hidden").Err(), "")
	fails(t, browser.Try().AssertNotPresentWith("#hidden", object{"timeout": 100}).Err(), "")
}

func TestSelectorsAreResolved(t *testing.T) {
	browser := shim(t)
	browser.Visit("/shim/elements")

	resolved := func(selector, expected string) {
		t.Helper()
		if resolved := browser.Resolver(selector); resolved != expected {
			t.Errorf("%s is resolved to %q", selector, resolved)
		}
	}

	resolved("#box", "body #box")
	resolved("@marked", `body [puth="marked"]`)
	if text := browser.Text("@marked"); text != "Marked" {
		t.Errorf("the text of @marked is %q", text)
	}
	if text := browser.Text(".note"); text != "Scoped note" {
		t.Errorf("the text of .note is %q", text)
	}

	browser.SetResolverPrefix("#scoped").AssertCount(".note", 1)
	resolved(".note", "#scoped .note")
	fails(t, erring(browser, func(browser *puth.Browser) { browser.Text("#box") }), "for selector [#scoped #box]")

	browser.SetResolverPrefix("body").SetResolverPageElements(object{"@title": "h1"}).AssertSeeIn("@title", "Elements")
	resolved("@title", "body h1")

	fails(t, erring(browser, func(browser *puth.Browser) { browser.Resolver("li[]") }), "can not end with")
}

func TestTimeoutsAreChanged(t *testing.T) {
	browser := shim(t)
	browser.Visit("/shim/elements")

	fails(t, browser.Try().SetTimeout(150).WaitFor("#nowhere").Err(), "Waited 150ms")
	fails(t, browser.Try().SetTimeoutMultiplier(10).WaitForWith("#nowhere", 20).Err(), "Waited 200ms")
}

func TestThePageIsScrolled(t *testing.T) {
	browser := shim(t)
	browser.Visit("/shim/elements")

	if scrolled := browser.Evaluate("window.scrollY"); scrolled != float64(0) {
		t.Errorf("the page starts scrolled by %v", scrolled)
	}
	point := browser.ClickablePoint("#box")
	if number(t, field(t, point, "x")) <= 0 || number(t, field(t, point, "y")) <= 0 {
		t.Errorf("the point is %v", point)
	}
	offset := browser.ClickablePointWith("#box", object{"x": 1, "y": 1})
	if number(t, field(t, offset, "x")) >= number(t, field(t, point, "x")) {
		t.Errorf("the point with an offset is %v, without %v", offset, point)
	}

	if scrolled := number(t, browser.ScrollIntoView("#far").Evaluate("window.scrollY")); scrolled <= 1000 {
		t.Errorf("the page is scrolled by %v with #far in view", scrolled)
	}
	if up := browser.ScrollTo("#greeting").Evaluate("window.scrollY < 1000"); up != true {
		t.Error("the page was not scrolled back to #greeting")
	}
	if scrolled := number(t, browser.ScrollTo("#far").Evaluate("window.scrollY")); scrolled <= 1000 {
		t.Errorf("the page is scrolled by %v at #far", scrolled)
	}

	fails(t, browser.Try().ScrollIntoView("#nowhere").Err(), "for selector [body #nowhere]")
	fails(t, browser.Try().ScrollTo("#nowhere").Err(), "for selector [body #nowhere]")
	fails(t, erring(browser, func(browser *puth.Browser) { browser.ClickablePoint("#nowhere") }), "for selector [body #nowhere]")
	fails(t, erring(browser, func(browser *puth.Browser) { browser.ClickablePoint("#hidden") }), "")
}

func TestTheWindowIsSized(t *testing.T) {
	browser := shim(t)
	browser.Visit("/shim/elements").DisableFitOnFailure().EnableFitOnFailure()

	if viewport := browser.Viewport(); !reflect.DeepEqual(viewport, object{"width": float64(1280), "height": float64(720)}) {
		t.Errorf("the viewport is %v", viewport)
	}
	if viewport := browser.Resize(800, 600).Viewport(); !reflect.DeepEqual(viewport, object{"width": float64(800), "height": float64(600)}) {
		t.Errorf("the resized viewport is %v", viewport)
	}
	if height := number(t, field(t, browser.FitContent().Viewport(), "height")); height <= 3000 {
		t.Errorf("the viewport that fits the content is %v high", height)
	}

	bounds := browser.SetBounds(object{"width": 900, "height": 700}).Bounds()
	if field(t, bounds, "width") != float64(900) || field(t, bounds, "height") != float64(700) {
		t.Errorf("the bounds are %v", bounds)
	}
	moved := browser.Move(40, 30).Bounds()
	if field(t, moved, "left") != float64(40) || field(t, moved, "top") != float64(30) {
		t.Errorf("the moved bounds are %v", moved)
	}
	if maximized := browser.Maximize().Bounds(); field(t, maximized, "width") == float64(900) {
		t.Errorf("the maximized bounds are %v", maximized)
	}

	frame := browser.WithinIframe("#frame")
	fails(t, erring(frame, func(frame *puth.Browser) { frame.Viewport() }), "Calling [viewport] on an iframe is not supported")
	fails(t, frame.Try().Resize(1, 1).Err(), "Calling [resize] on an iframe is not supported")
	fails(t, erring(frame, func(frame *puth.Browser) { frame.Bounds() }), "Calling [bounds] on an iframe is not supported")
	fails(t, frame.Try().SetBounds(object{}).Err(), "Calling [setBounds] on an iframe is not supported")
	fails(t, frame.Try().Move(1, 1).Err(), "Calling [move] on an iframe is not supported")
	fails(t, frame.Try().Maximize().Err(), "Calling [maximize] on an iframe is not supported")
}

func TestAScreenshotIsTaken(t *testing.T) {
	browser := shim(t)
	browser.Visit("/shim/elements")

	if png := browser.Screenshot(); !bytes.HasPrefix(png, []byte("\x89PNG")) {
		t.Errorf("the screenshot starts with %q", png[:min(len(png), 8)])
	}
	if jpeg := browser.ScreenshotWith(object{"type": "jpeg"}); !bytes.HasPrefix(jpeg, []byte{0xff, 0xd8}) {
		t.Errorf("the JPEG starts with %q", jpeg[:min(len(jpeg), 8)])
	}

	fails(t, erring(browser, func(browser *puth.Browser) { browser.ScreenshotWith(object{"type": "bmp"}) }), "")
	fails(t, erring(browser.WithinIframe("#frame"), func(frame *puth.Browser) { frame.Screenshot() }), "Calling [screenshot] on a frame")
}

func TestCookiesAreSetReadAndDeleted(t *testing.T) {
	browser, url := shimAt(t)
	browser.Visit("/shim/elements")

	browser.
		SetCookie([]object{{"name": "theme", "value": "dark", "url": url}, {"name": "lang", "value": "en", "url": url}}).
		AssertHasCookie("theme").
		AssertCookieValue("theme", "dark").
		AssertCookieMissing("currency")
	if theme := field(t, browser.GetCookieByName("theme"), "value"); theme != "dark" {
		t.Errorf("the cookie is %v", theme)
	}
	if currency := browser.GetCookieByName("currency"); currency != nil {
		t.Errorf("a cookie that was not set is %v", currency)
	}

	fails(t, browser.Try().AssertHasCookie("currency").Err(), "Did not find expected cookie [currency]")
	fails(t, browser.Try().AssertCookieMissing("theme").Err(), "Found unexpected cookie [theme]")
	fails(t, browser.Try().AssertCookieValue("theme", "light").Err(), "but expected [light]")

	browser.DeleteCookie("theme").AssertCookieMissing("theme").AssertHasCookie("lang")
	browser.DeleteCookie([]object{{"name": "lang"}}).AssertCookieMissing("lang")

	frame := browser.WithinIframe("#frame")
	fails(t, frame.Try().SetCookie([]object{}).Err(), "on a frame is currently not supported")
	fails(t, frame.Try().DeleteCookie("lang").Err(), "on a frame is currently not supported")
	fails(t, erring(frame, func(frame *puth.Browser) { frame.GetCookieByName("lang") }), "on a frame is currently not supported")
}
