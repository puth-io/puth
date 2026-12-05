package puth_test

import (
	"bytes"
	"errors"
	"reflect"
	"strings"
	"testing"

	puth "go.puth.io"
)

const form = `<title>Form</title><input id="name" value="Ada"><input type="checkbox" name="terms" value="yes">
	<select name="size"><option value="s">Small</option><option value="l">Large</option></select>
	<p id="greeting">Hello World</p>`

func TestStepsRunInOrderAndReturnTheBrowser(t *testing.T) {
	browser := puth.NewBrowser(t)

	browser.SetContent(form).AssertSee("Hello World").Type("#name", "Grace").AssertInputValue("#name", "Grace")

	if title := browser.Title(); title != "Form" {
		t.Errorf("the title is %q", title)
	}
	if text := browser.SetContent("<h1>Second</h1>").Text("h1"); text != "Second" {
		t.Errorf("the text is %q", text)
	}
}

func TestGeneratedMethodsTakeAndReturnTheTypesOfTheServer(t *testing.T) {
	browser := puth.NewBrowser(t)

	browser.SetContent(form).
		CheckWith("terms", "yes").
		AssertChecked("terms").
		SelectWith("size", "l").
		AssertSelected("size", "l").
		AssertSelectHasOptions("size", []string{"s", "l"}).
		AssertSeeWith("hello world", true).
		WaitForTextWith("hello world", 1000, true).
		// nil leaves a parameter at the default of the server.
		WaitForTextWith("hello world", nil, true)

	if sum := browser.Evaluate("1 + 2"); sum != float64(3) {
		t.Errorf("1 + 2 is %v", sum)
	}
	if sum := browser.EvaluateWith("(a, b) => a + b", []int{1, 2}); sum != float64(3) {
		t.Errorf("1 + 2 with arguments is %v", sum)
	}
	if options := browser.ResolveSelectOptions("size"); !reflect.DeepEqual(options, []string{"s", "l"}) {
		t.Errorf("the options are %v", options)
	}
	if !browser.IsPage() {
		t.Error("the browser is not a page")
	}
	if value := browser.Attribute("#name", "value"); value != "Ada" {
		t.Errorf("the value is %v", value)
	}
	if checked := browser.Attribute("[name=terms]", "checked"); checked != true {
		t.Errorf("checked is %v", checked)
	}
	if missing := browser.Attribute("#name", "missing"); missing != nil {
		t.Errorf("a missing attribute is %v", missing)
	}
	if value := browser.SetValue("#name", "Edsger").Value("#name"); value != "Edsger" {
		t.Errorf("the value that was set is %q", value)
	}
}

func TestAnOptionalParameterThatIsLeftOutGetsTheDefaultOfTheServer(t *testing.T) {
	browser := puth.NewBrowser(t)

	// AssertSee respects case unless it is told not to.
	if err := browser.SetContent(form).Try().AssertSee("hello world").Err(); err == nil {
		t.Error("the text was seen in another case")
	}
	browser.AssertSeeWith("hello world", true)
}

func TestAFailedStepEndsTheTestAndNamesTheStep(t *testing.T) {
	message := fails(t, func(t testing.TB) {
		browser := puth.NewBrowser(t)

		browser.SetContent(form).AssertSee("Goodbye").AssertSee("Hello World")
	})

	if !strings.HasPrefix(message, `AssertSee("Goodbye") failed: `) {
		t.Errorf("the failure is reported as %q", message)
	}
}

func TestTryReturnsTheErrorAndSkipsWhatFollows(t *testing.T) {
	browser := puth.NewBrowser(t)

	tried := browser.SetContent(form).Try().AssertSee("Goodbye").Type("#name", "Skipped")

	var failed *puth.Error
	if err := tried.Err(); !errors.As(err, &failed) {
		t.Fatalf("the error is %v", err)
	}
	if !failed.Expectation || failed.Step != `AssertSee("Goodbye")` {
		t.Errorf("the error is %+v", failed)
	}
	if text := tried.Text("#greeting"); text != "" {
		t.Errorf("a value after the error is %q", text)
	}
	// The step after the error did not run, and the browser itself still fails the test.
	browser.AssertInputValue("#name", "Ada")
	if err := browser.Err(); err != nil {
		t.Errorf("the browser has the error of what was tried: %v", err)
	}
	if err := browser.Try().AssertSee("Hello World").Err(); err != nil {
		t.Errorf("a step that holds has the error %v", err)
	}
}

func TestAScreenshotIsReturnedAsBytes(t *testing.T) {
	screenshot := puth.NewBrowser(t).SetContent("<h1>Screenshot</h1>").Screenshot()

	if !bytes.HasPrefix(screenshot, []byte("\x89PNG")) {
		t.Errorf("the screenshot starts with %q", screenshot[:min(8, len(screenshot))])
	}
}

func TestABrowserIsStartedWithItsOptions(t *testing.T) {
	browser := puth.NewBrowser(t, puth.Viewport(390, 844), puth.Timeout(200))

	if width := browser.Evaluate("window.innerWidth"); width != float64(390) {
		t.Errorf("the page is %v wide", width)
	}
	// The timeout of 200 ms is the one of this wait.
	if err := browser.SetContent(form).Try().WaitFor("#missing").Err(); err == nil {
		t.Error("an element that is missing was found")
	}
}

func TestUseSetsOptionsForEveryBrowserOfTheTest(t *testing.T) {
	puth.Use(t, puth.Viewport(500, 600))

	first, second := puth.NewBrowser(t), puth.NewBrowser(t, puth.Viewport(700, 600))

	if width := first.Evaluate("window.innerWidth"); width != float64(500) {
		t.Errorf("the first page is %v wide", width)
	}
	if width := second.Evaluate("window.innerWidth"); width != float64(700) {
		t.Errorf("the second page is %v wide", width)
	}
}

func TestUseAfterTheFirstBrowserFailsTheTest(t *testing.T) {
	message := fails(t, func(t testing.TB) {
		puth.NewBrowser(t)
		puth.Use(t, puth.Viewport(500, 600))
	})

	if !strings.Contains(message, "Use was called after the first browser") {
		t.Errorf("the failure is reported as %q", message)
	}
}

func TestEveryBrowserHasAnIDThatItsPagesKeep(t *testing.T) {
	first, second := puth.NewBrowser(t), puth.NewBrowser(t)

	if first.ID() == "" || first.ID() == second.ID() {
		t.Errorf("the ids are %q and %q", first.ID(), second.ID())
	}
	if clone := first.Clone(); clone.ID() != first.ID() {
		t.Errorf("the clone has the id %q instead of %q", clone.ID(), first.ID())
	}
}

func TestAnUnreachableInstanceFailsTheTest(t *testing.T) {
	message := fails(t, func(t testing.TB) {
		puth.NewBrowser(t, puth.Instance("http://127.0.0.1:1"))
	})

	if !strings.Contains(message, "could not reach the Puth instance at http://127.0.0.1:1") {
		t.Errorf("the failure is reported as %q", message)
	}
}
