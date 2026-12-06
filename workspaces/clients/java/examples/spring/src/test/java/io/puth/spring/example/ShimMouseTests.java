package io.puth.spring.example;

import io.puth.client.remote.Browser;
import io.puth.spring.PuthTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;

import java.util.List;
import java.util.Map;

import static io.puth.spring.example.Shim.fails;
import static io.puth.spring.example.Shim.number;

/** Clicks, the mouse and dragging. */
@SpringBootTest
@AutoConfigureMockMvc
@PuthTest(timeout = 750)
class ShimMouseTests {
    @Test
    void elements_are_clicked(Browser browser) {
        browser.visit("/shim/mouse")
                .click("#target")
                .assertSeeIn("#clicks", "Clicks: 1")
                .click("#target", Map.of("count", 2))
                .assertSeeIn("#clicks", "Clicks: 3")
                .assertSeeIn("#double", "Double clicks: 1")
                // Without a selector the click goes to where the mouse is.
                .click()
                .assertSeeIn("#clicks", "Clicks: 4")
                .clickLink("Click me")
                .assertFragmentIs("clicked")
                .clickLink("Target", "button")
                .assertSeeIn("#clicks", "Clicks: 5")
                .clickAtXPath("//button[@id='target']")
                .assertSeeIn("#clicks", "Clicks: 6");

        fails(() -> browser.click("#missing"), "for selector [body #missing]");
        fails(() -> browser.click("#missing", Map.of()), "for selector [body #missing]");
        fails(() -> browser.clickLink("Not a link"), "for selector");
        fails(() -> browser.clickLink("Click me", "button"), "for selector");
        fails(() -> browser.clickAtXPath("//button[@id='missing']"), "for selector");
    }

    @Test
    void a_point_is_clicked(Browser browser) {
        browser.visit("/shim/mouse");

        Map<String, Object> point = browser.clickablePoint("#target");
        int x = (int) number(point.get("x"));
        int y = (int) number(point.get("y"));

        browser.clickAtPoint(x, y).assertSeeIn("#clicks", "Clicks: 1").assertSeeIn("#point", "Point: " + x + "," + y);
        // A click next to the button is not one on it.
        browser.clickAtPoint(1, 1).assertSeeIn("#clicks", "Clicks: 1").assertSeeIn("#point", "Point: 1,1");
    }

    @Test
    void other_buttons_and_keys_are_used(Browser browser) {
        // Without a selector these also go to where the mouse is.
        browser.visit("/shim/mouse")
                .doubleClick("#target")
                .assertSeeIn("#double", "Double clicks: 1")
                .doubleClick()
                .assertSeeIn("#double", "Double clicks: 2")
                .rightClick("#target")
                .assertSeeIn("#right", "Right clicks: 1")
                .rightClick()
                .assertSeeIn("#right", "Right clicks: 2")
                .controlClick("#target")
                .assertSeeIn("#control", "Control clicks: 1")
                .controlClick()
                .assertSeeIn("#control", "Control clicks: 2")
                .mouseover("#hover")
                .assertSeeIn("#hovered", "Hovered: yes");

        fails(() -> browser.doubleClick("#missing"), "for selector [body #missing]");
        fails(() -> browser.rightClick("#missing"), "for selector [body #missing]");
        fails(() -> browser.controlClick("#missing"), "for selector [body #missing]");
        fails(() -> browser.mouseover("#missing"), "for selector [body #missing]");
    }

    @Test
    void the_mouse_is_held_and_released(Browser browser) {
        browser.visit("/shim/mouse")
                .clickAndHold("#target")
                .assertSeeIn("#held", "Held: yes")
                .releaseMouse()
                .assertSeeIn("#held", "Held: no")
                .clickAndHold()
                .assertSeeIn("#held", "Held: yes")
                .releaseMouse()
                .assertSeeIn("#held", "Held: no");

        fails(() -> browser.clickAndHold("#missing"), "for selector [body #missing]");
    }

    @Test
    void elements_are_dragged(Browser browser) {
        browser.visit("/shim/mouse").drag("#draggable", "#dropzone").assertSeeIn("#dropped", "Dropped: yes");

        browser.dragOffset("#handle", 30, 20).assertTextIs("#delta", "Delta: 30,20");
        browser.dragRight("#handle", 25).assertTextIs("#delta", "Delta: 25,0");
        browser.dragLeft("#handle", 25).assertTextIs("#delta", "Delta: -25,0");
        browser.dragDown("#handle", 15).assertTextIs("#delta", "Delta: 0,15");
        browser.dragUp("#handle", 15).assertTextIs("#delta", "Delta: 0,-15");

        List<Executable> drags = List.of(
                () -> browser.drag("#missing", "#dropzone"),
                () -> browser.drag("#draggable", "#missing"),
                () -> browser.dragOffset("#missing", 1, 1),
                () -> browser.dragRight("#missing", 1),
                () -> browser.dragLeft("#missing", 1),
                () -> browser.dragDown("#missing", 1),
                () -> browser.dragUp("#missing", 1)
        );
        for (Executable drag : drags) {
            fails(drag, "for selector [body #missing]");
        }
    }

    // The server can't move the mouse by an offset, and says so. The Go and Rust clients leave the method out.
    @Test
    void the_mouse_is_not_moved_by_an_offset(Browser browser) {
        fails(() -> browser.visit("/shim/mouse").moveMouse(10, 10), "is not supported by Puth");
    }
}
