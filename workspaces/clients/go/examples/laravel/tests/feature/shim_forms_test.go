package feature_test

import (
	"reflect"
	"slices"
	"testing"

	puth "go.puth.io"
)

// Typing, choosing and pressing, and the assertions about fields. The Vue assertions read the same page.

func TestTextIsTyped(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/forms").
		Type("name", "Grace").
		AssertInputValue("name", "Grace").
		AssertSeeIn("#echo", "Grace").
		Append("name", " Hopper").
		AssertInputValue("name", "Grace Hopper").
		TypeSlowly("bio", "Slow").
		TypeSlowlyWith("bio", "Slower", 5).
		AssertInputValue("bio", "Slower").
		AppendSlowly("bio", " and").
		AppendSlowlyWith("bio", " on", 5).
		AssertInputValue("bio", "Slower and on").
		Clear("bio").
		AssertInputValue("bio", "").
		AssertInputValueIsNot("name", "Ada")

	if value := browser.InputValue("name"); value != "Grace Hopper" {
		t.Errorf("the value of the input is %q", value)
	}
	if value := browser.Value("#name"); value != "Grace Hopper" {
		t.Errorf("the value is %q", value)
	}
	if value := browser.SetValue("#name", "Set").Value("#name"); value != "Set" {
		t.Errorf("the value that was set is %q", value)
	}

	fails(t, browser.Try().Type("locked", "Text").Err(), "Element [locked] is not actionable")
	fails(t, browser.Try().Type("missing", "Text").Err(), "for selector [")
	fails(t, browser.Try().TypeSlowly("missing", "Text").Err(), "for selector [")
	fails(t, browser.Try().TypeSlowlyWith("locked", "Text", 5).Err(), "is not actionable")
	fails(t, browser.Try().Append("locked", "Text").Err(), "is not actionable")
	fails(t, browser.Try().AppendSlowly("missing", "Text").Err(), "for selector [")
	fails(t, browser.Try().AppendSlowlyWith("locked", "Text", 5).Err(), "is not actionable")
	fails(t, browser.Try().Clear("locked").Err(), "is not actionable")
	fails(t, browser.Try().AssertInputValue("name", "Ada").Err(), "Expected value [Ada] for the [name] input does not equal the actual value [Set]")
	fails(t, browser.Try().AssertInputValueIsNot("name", "Set").Err(), "for the [name] input")
	fails(t, erring(browser, func(browser *puth.Browser) { browser.InputValue("missing") }), "for selector [")
	fails(t, erring(browser, func(browser *puth.Browser) { browser.Value("#missing") }), "for selector [body #missing]")
	fails(t, browser.Try().SetValue("#missing", "Text").Err(), "for selector [body #missing]")
}

func TestKeysAreSent(t *testing.T) {
	browser := shim(t)

	browser.Visit("/shim/forms").Keys("#name", []string{"{end}", "!"}).AssertInputValue("name", "Ada!")
	browser.Keys("#name", []string{"{enter}"}).AssertSeeIn("#key", "Enter").AssertSeeIn("#sent", "Sent")

	fails(t, browser.Try().Keys("#missing", []string{"a"}).Err(), "for selector [body #missing]")
}

func TestBoxesAreChecked(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/forms").
		AssertNotChecked("terms").
		AssertChecked("newsletter").
		AssertCheckedWith("newsletter", "weekly").
		AssertNotCheckedWith("terms", "yes").
		AssertIndeterminate("#partial").
		Check("terms").
		AssertChecked("terms").
		Check("terms").
		AssertChecked("terms").
		Uncheck("terms").
		AssertNotChecked("terms").
		CheckWith("terms", "yes").
		AssertChecked("terms").
		UncheckWith("newsletter", "weekly").
		AssertNotChecked("newsletter")

	fails(t, browser.Try().AssertChecked("newsletter").Err(), "Expected checkbox [newsletter] to be checked, but it wasn't")
	fails(t, browser.Try().AssertCheckedWith("newsletter", "weekly").Err(), "Expected checkbox [newsletter] to be checked")
	fails(t, browser.Try().AssertNotChecked("terms").Err(), "Checkbox [terms] was unexpectedly checked")
	fails(t, browser.Try().AssertNotCheckedWith("terms", "yes").Err(), "Checkbox [terms] was unexpectedly checked")
	fails(t, browser.Try().AssertIndeterminate("newsletter").Err(), "")
	fails(t, browser.Try().AssertIndeterminateWith("terms", "yes").Err(), "Checkbox [terms] was unexpectedly checked")
	fails(t, browser.Try().Check("missing").Err(), "for selector [")
	fails(t, browser.Try().CheckWith("terms", "no").Err(), "for selector [")
	fails(t, browser.Try().Uncheck("missing").Err(), "for selector [")
	fails(t, browser.Try().UncheckWith("terms", "no").Err(), "for selector [")

	browser.Uncheck("#partial").AssertIndeterminateWith("#partial", nil)
}

func TestRadiosAreSelected(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/forms").
		AssertRadioSelected("plan", "pro").
		AssertRadioNotSelectedWith("plan", "free").
		Radio("plan", "free").
		AssertRadioSelected("plan", "free").
		AssertRadioNotSelectedWith("plan", "pro")

	fails(t, browser.Try().AssertRadioSelected("plan", "pro").Err(), "Expected radio [plan] to be selected, but it wasn't")
	fails(t, browser.Try().AssertRadioNotSelectedWith("plan", "free").Err(), "Radio [plan] was unexpectedly selected")
	fails(t, browser.Try().AssertRadioNotSelected("plan").Err(), "Radio [plan] was unexpectedly selected")
	fails(t, browser.Try().Radio("plan", "enterprise").Err(), "for selector [")

	browser.Radio("plan", "pro").AssertRadioNotSelected("plan")
}

func TestOptionsAreSelected(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/forms").
		AssertSelected("size", "m").
		AssertNotSelected("size", "l").
		SelectWith("size", "l").
		AssertSelected("size", "l").
		AssertNotSelected("size", "m").
		SelectWith("tags", []string{"a", "c"}).
		AssertSelected("tags", []string{"a", "c"}).
		AssertNotSelected("tags", "b").
		AssertSelectHasOptions("size", []string{"s", "m", "l"}).
		AssertSelectHasOption("size", "xl").
		AssertSelectMissingOptions("size", []string{"xs", "xxl"}).
		AssertSelectMissingOption("size", "xs")

	sizes := []string{"s", "m", "l", "xl"}
	if options := browser.ResolveSelectOptions("size"); !reflect.DeepEqual(options, sizes) {
		t.Errorf("the options are %v", options)
	}
	// Without a value, one of the options is selected.
	if selected := browser.Select("size").Value("select[name=size]"); !slices.Contains(sizes, selected) {
		t.Errorf("%q was selected", selected)
	}

	browser.SelectWith("size", "l")
	fails(t, browser.Try().AssertSelected("size", "m").Err(), "Expected value [m] to be selected for [size], but it wasn't")
	fails(t, browser.Try().AssertNotSelected("size", "l").Err(), "Unexpected value [l] selected for [size]")
	fails(t, browser.Try().AssertSelectHasOptions("size", []string{"s", "xs"}).Err(), "Expected options [s,xs] for selection field [size] to be available")
	fails(t, browser.Try().AssertSelectHasOption("size", "xs").Err(), "Expected options [xs] for selection field [size]")
	fails(t, browser.Try().AssertSelectMissingOptions("size", []string{"xs", "s"}).Err(), "Unexpected options [xs,s] for selection field [size]")
	fails(t, browser.Try().AssertSelectMissingOption("size", "s").Err(), "Unexpected options [s] for selection field [size]")
	fails(t, browser.Try().Select("missing").Err(), "for selector [")
	fails(t, browser.Try().SelectWith("missing", "s").Err(), "for selector [")
	fails(t, erring(browser, func(browser *puth.Browser) { browser.ResolveSelectOptions("missing") }), "for selector [")
}

func TestButtonsArePressed(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/forms").
		Press("Save").
		AssertSeeIn("#saved", "Saved Ada").
		Press("Reset").
		AssertInputValue("name", "").
		Press("send").
		AssertSeeIn("#sent", "Sent").
		AssertButtonEnabled("Save").
		AssertButtonDisabled("Archive").
		AssertEnabled("name").
		AssertDisabled("locked")

	fails(t, browser.Try().Press("Delete").Err(), "Unable to locate button [Delete]")
	fails(t, browser.Try().Press("Archive").Err(), "Element [Archive] is not actionable")
	fails(t, browser.Try().AssertButtonEnabled("Archive").Err(), "Expected button [Archive] to be enabled, but it wasn't")
	fails(t, browser.Try().AssertButtonDisabled("Save").Err(), "Expected button [Save] to be disabled, but it wasn't")
	fails(t, browser.Try().AssertButtonEnabled("Delete").Err(), "Unable to locate button [Delete]")
	fails(t, browser.Try().AssertEnabled("locked").Err(), "Expected element [locked] to be enabled, but it wasn't")
	fails(t, browser.Try().AssertDisabled("name").Err(), "Expected element [name] to be disabled, but it wasn't")

	browser.Visit("/shim/waiting").PressAndWaitFor("Work").AssertButtonEnabled("Work")
	fails(t, browser.Try().PressAndWaitFor("Delete").Err(), "Unable to locate button [Delete]")
}

func TestValuesFocusAndPresenceOfFieldsAreAsserted(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/forms").
		AssertValue("#name", "Ada").
		AssertValueIsNot("#name", "Grace").
		Click("#name").
		AssertFocused("name").
		AssertNotFocused("email").
		AssertInputPresent("bio").
		AssertInputPresentWith("size", 100).
		AssertInputMissing("phone").
		AssertInputMissingWith("phone", 100)

	fails(t, browser.Try().AssertValue("#name", "Grace").Err(), "Did not see expected value [Grace] within element [#name]")
	fails(t, browser.Try().AssertValueIsNot("#name", "Ada").Err(), "Saw unexpected value [Ada] within element [#name]")
	fails(t, browser.Try().AssertFocused("email").Err(), "Expected element [email] to be focused, but it wasn't")
	fails(t, browser.Try().AssertNotFocused("name").Err(), "Expected element [name] not to be focused, but it was")
	fails(t, browser.Try().AssertInputPresent("phone").Err(), "for selector")
	fails(t, browser.Try().AssertInputPresentWith("phone", 100).Err(), "Waited 100ms")
	fails(t, browser.Try().AssertInputMissing("bio").Err(), "Saw unexpected element")
	fails(t, browser.Try().AssertInputMissingWith("bio", 100).Err(), "Saw unexpected element")
}

func TestTheStateOfAVueComponentIsAsserted(t *testing.T) {
	browser := shim(t)

	browser.
		Visit("/shim/forms").
		AssertVueWith("count", 3, "#profile").
		AssertVueWith("user.role", "admin", "#profile").
		AssertVueIsNotWith("count", 4, "#profile").
		AssertVueContainsWith("items", "b", "#profile").
		AssertVueDoesntContainWith("items", "c", "#profile").
		AssertVueDoesNotContainWith("items", "c", "#profile").
		Press("Save").
		AssertVueWith("count", 4, "#profile").
		AssertVueContainsWith("items", "c", "#profile")
	if items := browser.VueAttribute("#profile", "items"); !reflect.DeepEqual(items, []any{"a", "b", "c"}) {
		t.Errorf("the items of the component are %v", items)
	}

	fails(t, browser.Try().AssertVueWith("count", 3, "#profile").Err(), "Vue attribute for key [count] mismatched")
	fails(t, browser.Try().AssertVueIsNotWith("count", 4, "#profile").Err(), "Vue attribute for key [count] should not equal [4]")
	fails(t, browser.Try().AssertVueContainsWith("items", "d", "#profile").Err(), "is not an array that contains [d]")
	fails(t, browser.Try().AssertVueContainsWith("count", 4, "#profile").Err(), "is not an array that contains [4]")
	fails(t, browser.Try().AssertVueDoesntContainWith("items", "c", "#profile").Err(), "should not contain [c]")
	fails(t, browser.Try().AssertVueDoesNotContainWith("items", "c", "#profile").Err(), "should not contain [c]")
	fails(t, erring(browser, func(browser *puth.Browser) { browser.VueAttribute("#missing", "count") }), "")

	// Without a selector the component is the one of the prefix of the resolver.
	browser.
		SetResolverPrefix("#profile").
		AssertVue("count", 4).
		AssertVueIsNot("count", 3).
		AssertVueContains("items", "a").
		AssertVueDoesntContain("items", "d").
		AssertVueDoesNotContain("items", "d")
	if count := browser.VueAttribute(nil, "count"); count != float64(4) {
		t.Errorf("the count of the component is %v", count)
	}

	fails(t, browser.Try().AssertVue("count", 3).Err(), "Vue attribute for key [count] mismatched")
	fails(t, browser.Try().AssertVueIsNot("count", 4).Err(), "should not equal [4]")
	fails(t, browser.Try().AssertVueContains("items", "d").Err(), "is not an array that contains [d]")
	fails(t, browser.Try().AssertVueDoesntContain("items", "a").Err(), "should not contain [a]")
	fails(t, browser.Try().AssertVueDoesNotContain("items", "a").Err(), "should not contain [a]")
}
