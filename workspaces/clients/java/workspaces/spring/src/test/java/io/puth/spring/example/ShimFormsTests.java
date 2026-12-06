package io.puth.spring.example;

import io.puth.client.RemoteObject;
import io.puth.client.remote.Browser;
import io.puth.spring.PuthTest;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;

import java.util.List;
import java.util.Map;

import static io.puth.spring.example.Shim.fails;
import static io.puth.spring.example.Shim.list;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Typing, choosing and pressing, and the assertions about fields. The Vue assertions read the same page. */
@SpringBootTest
@AutoConfigureMockMvc
@PuthTest(timeout = 750)
class ShimFormsTests {
    @Test
    void text_is_typed(Browser browser) {
        browser.visit("/shim/forms")
                .type("name", "Grace")
                .assertInputValue("name", "Grace")
                .assertSeeIn("#echo", "Grace")
                .append("name", " Hopper")
                .assertInputValue("name", "Grace Hopper")
                .typeSlowly("bio", "Slow")
                .typeSlowly("bio", "Slower", 5)
                .assertInputValue("bio", "Slower")
                .appendSlowly("bio", " and")
                .appendSlowly("bio", " on", 5)
                .assertInputValue("bio", "Slower and on")
                .clear("bio")
                .assertInputValue("bio", "")
                .assertInputValueIsNot("name", "Ada");

        assertEquals("Grace Hopper", browser.inputValue("name"));
        assertEquals("Grace Hopper", browser.value("#name"));
        assertEquals("Set", browser.value("#name", "Set").value("#name"));

        fails(() -> browser.type("locked", "Text"), "Element [locked] is not actionable");
        fails(() -> browser.type("missing", "Text"), "for selector [");
        fails(() -> browser.typeSlowly("missing", "Text"), "for selector [");
        fails(() -> browser.typeSlowly("locked", "Text", 5), "is not actionable");
        fails(() -> browser.append("locked", "Text"), "is not actionable");
        fails(() -> browser.appendSlowly("missing", "Text"), "for selector [");
        fails(() -> browser.appendSlowly("locked", "Text", 5), "is not actionable");
        fails(() -> browser.clear("locked"), "is not actionable");
        fails(() -> browser.assertInputValue("name", "Ada"), "Expected value [Ada] for the [name] input does not equal the actual value [Set]");
        fails(() -> browser.assertInputValueIsNot("name", "Set"), "for the [name] input");
        fails(() -> browser.inputValue("missing"), "for selector [");
        fails(() -> browser.value("#missing"), "for selector [body #missing]");
        fails(() -> browser.value("#missing", "Text"), "for selector [body #missing]");
    }

    @Test
    void keys_are_sent(Browser browser) {
        browser.visit("/shim/forms").keys("#name", new String[]{"{end}", "!"}).assertInputValue("name", "Ada!");
        browser.keys("#name", "{enter}").assertSeeIn("#key", "Enter").assertSeeIn("#sent", "Sent");

        fails(() -> browser.keys("#missing", "a"), "for selector [body #missing]");
    }

    @Test
    void boxes_are_checked(Browser browser) {
        browser.visit("/shim/forms")
                .assertNotChecked("terms")
                .assertChecked("newsletter")
                .assertChecked("newsletter", "weekly")
                .assertNotChecked("terms", "yes")
                .assertIndeterminate("#partial")
                .check("terms")
                .assertChecked("terms")
                .check("terms")
                .assertChecked("terms")
                .uncheck("terms")
                .assertNotChecked("terms")
                .check("terms", "yes")
                .assertChecked("terms")
                .uncheck("newsletter", "weekly")
                .assertNotChecked("newsletter");

        fails(() -> browser.assertChecked("newsletter"), "Expected checkbox [newsletter] to be checked, but it wasn't");
        fails(() -> browser.assertChecked("newsletter", "weekly"), "Expected checkbox [newsletter] to be checked");
        fails(() -> browser.assertNotChecked("terms"), "Checkbox [terms] was unexpectedly checked");
        fails(() -> browser.assertNotChecked("terms", "yes"), "Checkbox [terms] was unexpectedly checked");
        fails(() -> browser.assertIndeterminate("newsletter"), "");
        fails(() -> browser.assertIndeterminate("terms", "yes"), "Checkbox [terms] was unexpectedly checked");
        fails(() -> browser.check("missing"), "for selector [");
        fails(() -> browser.check("terms", "no"), "for selector [");
        fails(() -> browser.uncheck("missing"), "for selector [");
        fails(() -> browser.uncheck("terms", "no"), "for selector [");

        browser.uncheck("#partial").assertIndeterminate("#partial", null);
    }

    @Test
    void radios_are_selected(Browser browser) {
        browser.visit("/shim/forms")
                .assertRadioSelected("plan", "pro")
                .assertRadioNotSelected("plan", "free")
                .radio("plan", "free")
                .assertRadioSelected("plan", "free")
                .assertRadioNotSelected("plan", "pro");

        fails(() -> browser.assertRadioSelected("plan", "pro"), "Expected radio [plan] to be selected, but it wasn't");
        fails(() -> browser.assertRadioNotSelected("plan", "free"), "Radio [plan] was unexpectedly selected");
        fails(() -> browser.assertRadioNotSelected("plan"), "Radio [plan] was unexpectedly selected");
        fails(() -> browser.radio("plan", "enterprise"), "for selector [");

        browser.radio("plan", "pro").assertRadioNotSelected("plan");
    }

    @Test
    void options_are_selected(Browser browser) {
        browser.visit("/shim/forms")
                .assertSelected("size", "m")
                .assertNotSelected("size", "l")
                .select("size", "l")
                .assertSelected("size", "l")
                .assertNotSelected("size", "m")
                .select("tags", new String[]{"a", "c"})
                .assertSelected("tags", new String[]{"a", "c"})
                .assertNotSelected("tags", "b")
                .assertSelectHasOptions("size", new String[]{"s", "m", "l"})
                .assertSelectHasOption("size", "xl")
                .assertSelectMissingOptions("size", new String[]{"xs", "xxl"})
                .assertSelectMissingOption("size", "xs");

        String[] sizes = {"s", "m", "l", "xl"};
        assertArrayEquals(sizes, browser.resolveSelectOptions("size"));
        // Without a value, one of the options is selected.
        Object selected = browser.select("size").value("select[name=size]");
        assertTrue(List.of(sizes).contains(selected), () -> selected + " was selected");

        browser.select("size", "l");
        fails(() -> browser.assertSelected("size", "m"), "Expected value [m] to be selected for [size], but it wasn't");
        fails(() -> browser.assertNotSelected("size", "l"), "Unexpected value [l] selected for [size]");
        fails(() -> browser.assertSelectHasOptions("size", new String[]{"s", "xs"}), "Expected options [s,xs] for selection field [size] to be available");
        fails(() -> browser.assertSelectHasOption("size", "xs"), "Expected options [xs] for selection field [size]");
        fails(() -> browser.assertSelectMissingOptions("size", new String[]{"xs", "s"}), "Unexpected options [xs,s] for selection field [size]");
        fails(() -> browser.assertSelectMissingOption("size", "s"), "Unexpected options [s] for selection field [size]");
        fails(() -> browser.select("missing"), "for selector [");
        fails(() -> browser.select("missing", "s"), "for selector [");
        fails(() -> browser.resolveSelectOptions("missing"), "for selector [");
    }

    @Test
    void buttons_are_pressed(Browser browser) {
        browser.visit("/shim/forms")
                .press("Save")
                .assertSeeIn("#saved", "Saved Ada")
                .press("Reset")
                .assertInputValue("name", "")
                .press("send")
                .assertSeeIn("#sent", "Sent")
                .assertButtonEnabled("Save")
                .assertButtonDisabled("Archive")
                .assertEnabled("name")
                .assertDisabled("locked");

        fails(() -> browser.press("Delete"), "Unable to locate button [Delete]");
        fails(() -> browser.press("Archive"), "Element [Archive] is not actionable");
        fails(() -> browser.assertButtonEnabled("Archive"), "Expected button [Archive] to be enabled, but it wasn't");
        fails(() -> browser.assertButtonDisabled("Save"), "Expected button [Save] to be disabled, but it wasn't");
        fails(() -> browser.assertButtonEnabled("Delete"), "Unable to locate button [Delete]");
        fails(() -> browser.assertEnabled("locked"), "Expected element [locked] to be enabled, but it wasn't");
        fails(() -> browser.assertDisabled("name"), "Expected element [name] to be disabled, but it wasn't");

        browser.visit("/shim/waiting").pressAndWaitFor("Work").assertButtonEnabled("Work");
        fails(() -> browser.pressAndWaitFor("Delete"), "Unable to locate button [Delete]");
    }

    @Test
    void values_focus_and_presence_of_fields_are_asserted(Browser browser) {
        browser.visit("/shim/forms")
                .assertValue("#name", "Ada")
                .assertValueIsNot("#name", "Grace")
                .click("#name")
                .assertFocused("name")
                .assertNotFocused("email")
                .assertInputPresent("bio")
                .assertInputPresent("size", 100)
                .assertInputMissing("phone")
                .assertInputMissing("phone", 100);

        fails(() -> browser.assertValue("#name", "Grace"), "Did not see expected value [Grace] within element [#name]");
        fails(() -> browser.assertValueIsNot("#name", "Ada"), "Saw unexpected value [Ada] within element [#name]");
        fails(() -> browser.assertFocused("email"), "Expected element [email] to be focused, but it wasn't");
        fails(() -> browser.assertNotFocused("name"), "Expected element [name] not to be focused, but it was");
        fails(() -> browser.assertInputPresent("phone"), "for selector");
        fails(() -> browser.assertInputPresent("phone", 100), "Waited 100ms");
        fails(() -> browser.assertInputMissing("bio"), "Saw unexpected element");
        fails(() -> browser.assertInputMissing("bio", 100), "Saw unexpected element");
    }

    @Test
    void the_state_of_a_vue_component_is_asserted(Browser browser) {
        browser.visit("/shim/forms")
                .assertVue("count", 3, "#profile")
                .assertVue("user.role", "admin", "#profile")
                .assertVueIsNot("count", 4, "#profile")
                .assertVueContains("items", "b", "#profile")
                .assertVueDoesntContain("items", "c", "#profile")
                .assertVueDoesNotContain("items", "c", "#profile")
                .press("Save")
                .assertVue("count", 4, "#profile")
                .assertVueContains("items", "c", "#profile");
        assertEquals(List.of("a", "b", "c"), list(browser.vueAttribute("#profile", "items")));

        fails(() -> browser.assertVue("count", 3, "#profile"), "Vue attribute for key [count] mismatched");
        fails(() -> browser.assertVueIsNot("count", 4, "#profile"), "Vue attribute for key [count] should not equal [4]");
        fails(() -> browser.assertVueContains("items", "d", "#profile"), "is not an array that contains [d]");
        fails(() -> browser.assertVueContains("count", 4, "#profile"), "is not an array that contains [4]");
        fails(() -> browser.assertVueDoesntContain("items", "c", "#profile"), "should not contain [c]");
        fails(() -> browser.assertVueDoesNotContain("items", "c", "#profile"), "should not contain [c]");
        fails(() -> browser.vueAttribute("#missing", "count"), "");

        // Without a selector the component is the one of the prefix of the resolver.
        browser.setResolverPrefix("#profile")
                .assertVue("count", 4)
                .assertVueIsNot("count", 3)
                .assertVueContains("items", "a")
                .assertVueDoesntContain("items", "d")
                .assertVueDoesNotContain("items", "d");
        assertEquals(4, browser.vueAttribute(null, "count"));

        fails(() -> browser.assertVue("count", 3), "Vue attribute for key [count] mismatched");
        fails(() -> browser.assertVueIsNot("count", 4), "should not equal [4]");
        fails(() -> browser.assertVueContains("items", "d"), "is not an array that contains [d]");
        fails(() -> browser.assertVueDoesntContain("items", "a"), "should not contain [a]");
        fails(() -> browser.assertVueDoesNotContain("items", "a"), "should not contain [a]");
    }

    // The methods below are what the ones above are made of on the server. The Go and Rust clients leave them out,
    // so they are only tested here.
    @Test
    void fields_are_resolved(Browser browser) {
        browser.visit("/shim/forms");

        assertEquals("name", browser.resolveForTyping("name").getPropertyValue("name"));
        assertEquals("yes", browser.resolveForChecking("terms").getPropertyValue("value"));
        assertEquals("weekly", browser.resolveForChecking("newsletter", "weekly").getPropertyValue("value"));
        assertEquals("free", browser.resolveForRadioSelection("plan").getPropertyValue("value"));
        assertEquals("pro", browser.resolveForRadioSelection("plan", "pro").getPropertyValue("value"));
        assertEquals("size", browser.resolveForSelection("size").getPropertyValue("name"));
        assertEquals("save", browser.resolveForField("save").getPropertyValue("name"));
        assertEquals("send", ((RemoteObject) browser.resolveForButtonPress("Send")).getPropertyValue("name"));

        fails(() -> browser.resolveForTyping("missing"), "for selector [");
        fails(() -> browser.resolveForChecking("missing"), "for selector [");
        fails(() -> browser.resolveForChecking("terms", "no"), "for selector [");
        fails(() -> browser.resolveForRadioSelection("missing"), "for selector [");
        fails(() -> browser.resolveForRadioSelection("plan", "enterprise"), "for selector [");
        fails(() -> browser.resolveForSelection("missing"), "for selector [");
        fails(() -> browser.resolveForField("missing"), "for selector [");
        fails(() -> browser.resolveForButtonPress("Delete"), "Unable to locate button [Delete]");
    }

    @Test
    void text_is_typed_and_boxes_are_checked_with_options(Browser browser) {
        browser.visit("/shim/forms")
                ._type("name", " Lovelace")
                .assertInputValue("name", "Ada Lovelace")
                ._type("name", "Grace", Map.of("clear", true))
                .assertInputValue("name", "Grace")
                ._check(true, "terms")
                .assertChecked("terms")
                ._check(false, "newsletter", "weekly")
                .assertNotChecked("newsletter");

        fails(() -> browser._type("locked", "Text"), "is not actionable");
        fails(() -> browser._type("missing", "Text", Map.of("clear", true)), "for selector [");
        fails(() -> browser._check(true, "missing"), "for selector [");
        fails(() -> browser._check(true, "terms", "no"), "for selector [");
    }
}
