package feature_test

import (
	"fmt"
	"testing"

	puth "go.puth.io"
)

// Clicks, the mouse and dragging.

func TestElementsAreClicked(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/mouse").
		Click("#target").
		AssertSeeIn("#clicks", "Clicks: 1").
		ClickWith("#target", object{"count": 2}).
		AssertSeeIn("#clicks", "Clicks: 3").
		AssertSeeIn("#double", "Double clicks: 1").
		// Without a selector the click goes to where the mouse is.
		ClickWith(nil, object{}).
		AssertSeeIn("#clicks", "Clicks: 4").
		ClickLink("Click me").
		AssertFragmentIs("clicked").
		ClickLinkWith("Target", "button").
		AssertSeeIn("#clicks", "Clicks: 5").
		ClickAtXPath("//button[@id='target']").
		AssertSeeIn("#clicks", "Clicks: 6")

	fails(t, browser.Try().Click("#missing").Err(), "for selector [body #missing]")
	fails(t, browser.Try().ClickWith("#missing", object{}).Err(), "for selector [body #missing]")
	fails(t, browser.Try().ClickLink("Not a link").Err(), "for selector")
	fails(t, browser.Try().ClickLinkWith("Click me", "button").Err(), "for selector")
	fails(t, browser.Try().ClickAtXPath("//button[@id='missing']").Err(), "for selector")
}

func TestAPointIsClicked(t *testing.T) {
	browser := shim(t)
	browser.Visit("/shim/mouse")

	point := browser.ClickablePoint("#target")
	x, y := int(number(t, field(t, point, "x"))), int(number(t, field(t, point, "y")))

	browser.ClickAtPoint(x, y).AssertSeeIn("#clicks", "Clicks: 1").AssertSeeIn("#point", fmt.Sprintf("Point: %d,%d", x, y))
	// A click next to the button is not one on it.
	browser.ClickAtPoint(1, 1).AssertSeeIn("#clicks", "Clicks: 1").AssertSeeIn("#point", "Point: 1,1")
}

func TestOtherButtonsAndKeysAreUsed(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/mouse").
		DoubleClick("#target").
		AssertSeeIn("#double", "Double clicks: 1").
		DoubleClickWith(nil).
		AssertSeeIn("#double", "Double clicks: 2").
		RightClick("#target").
		AssertSeeIn("#right", "Right clicks: 1").
		RightClickWith(nil).
		AssertSeeIn("#right", "Right clicks: 2").
		ControlClick("#target").
		AssertSeeIn("#control", "Control clicks: 1").
		ControlClickWith(nil).
		AssertSeeIn("#control", "Control clicks: 2").
		Mouseover("#hover").
		AssertSeeIn("#hovered", "Hovered: yes")

	fails(t, browser.Try().DoubleClick("#missing").Err(), "for selector [body #missing]")
	fails(t, browser.Try().DoubleClickWith("#missing").Err(), "for selector [body #missing]")
	fails(t, browser.Try().RightClick("#missing").Err(), "for selector [body #missing]")
	fails(t, browser.Try().RightClickWith("#missing").Err(), "for selector [body #missing]")
	fails(t, browser.Try().ControlClick("#missing").Err(), "for selector [body #missing]")
	fails(t, browser.Try().ControlClickWith("#missing").Err(), "for selector [body #missing]")
	fails(t, browser.Try().Mouseover("#missing").Err(), "for selector [body #missing]")
}

func TestTheMouseIsHeldAndReleased(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/mouse").
		ClickAndHold("#target").
		AssertSeeIn("#held", "Held: yes").
		ReleaseMouse().
		AssertSeeIn("#held", "Held: no").
		ClickAndHoldWith(nil).
		AssertSeeIn("#held", "Held: yes").
		ReleaseMouse().
		AssertSeeIn("#held", "Held: no")

	fails(t, browser.Try().ClickAndHold("#missing").Err(), "for selector [body #missing]")
	fails(t, browser.Try().ClickAndHoldWith("#missing").Err(), "for selector [body #missing]")
}

func TestElementsAreDragged(t *testing.T) {
	browser := shim(t)

	browser.Visit("/shim/mouse").Drag("#draggable", "#dropzone").AssertSeeIn("#dropped", "Dropped: yes")

	browser.DragOffset("#handle", 30, 20).AssertTextIs("#delta", "Delta: 30,20")
	browser.DragRight("#handle", 25).AssertTextIs("#delta", "Delta: 25,0")
	browser.DragLeft("#handle", 25).AssertTextIs("#delta", "Delta: -25,0")
	browser.DragDown("#handle", 15).AssertTextIs("#delta", "Delta: 0,15")
	browser.DragUp("#handle", 15).AssertTextIs("#delta", "Delta: 0,-15")

	for _, drag := range []func(browser *puth.Browser) *puth.Browser{
		func(browser *puth.Browser) *puth.Browser { return browser.Drag("#missing", "#dropzone") },
		func(browser *puth.Browser) *puth.Browser { return browser.Drag("#draggable", "#missing") },
		func(browser *puth.Browser) *puth.Browser { return browser.DragOffset("#missing", 1, 1) },
		func(browser *puth.Browser) *puth.Browser { return browser.DragRight("#missing", 1) },
		func(browser *puth.Browser) *puth.Browser { return browser.DragLeft("#missing", 1) },
		func(browser *puth.Browser) *puth.Browser { return browser.DragDown("#missing", 1) },
		func(browser *puth.Browser) *puth.Browser { return browser.DragUp("#missing", 1) },
	} {
		fails(t, drag(browser.Try()).Err(), "for selector [body #missing]")
	}
}
