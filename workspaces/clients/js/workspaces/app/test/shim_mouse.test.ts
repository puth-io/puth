import {fails, test} from './support';

// Clicks, the mouse and dragging.

test('elements are clicked', async ({browser}) => {
    await browser
        .visit('/shim/mouse')
        .click('#target')
        .assertSeeIn('#clicks', 'Clicks: 1')
        .click('#target', {count: 2})
        .assertSeeIn('#clicks', 'Clicks: 3')
        .assertSeeIn('#double', 'Double clicks: 1')
        // Without a selector the click goes to where the mouse is.
        .click()
        .assertSeeIn('#clicks', 'Clicks: 4')
        .clickLink('Click me')
        .assertFragmentIs('clicked')
        .clickLink('Target', 'button')
        .assertSeeIn('#clicks', 'Clicks: 5')
        .clickAtXPath("//button[@id='target']")
        .assertSeeIn('#clicks', 'Clicks: 6');

    await fails(browser.click('#missing'), 'for selector [body #missing]');
    await fails(browser.click('#missing', {count: 2}), 'for selector [body #missing]');
    await fails(browser.clickLink('Not a link'), 'for selector');
    await fails(browser.clickLink('Click me', 'button'), 'for selector');
    await fails(browser.clickAtXPath("//button[@id='missing']"), 'for selector');
});

test('a point is clicked', async ({browser}) => {
    await browser.visit('/shim/mouse');

    const point = await browser.clickablePoint('#target');
    const [x, y] = [Math.trunc(point.x), Math.trunc(point.y)];

    await browser.clickAtPoint(x, y).assertSeeIn('#clicks', 'Clicks: 1').assertSeeIn('#point', `Point: ${x},${y}`);
    // A click next to the button is not one on it.
    await browser.clickAtPoint(1, 1).assertSeeIn('#clicks', 'Clicks: 1').assertSeeIn('#point', 'Point: 1,1');
});

test('other buttons and keys are used', async ({browser}) => {
    await browser
        .visit('/shim/mouse')
        .doubleClick('#target')
        .assertSeeIn('#double', 'Double clicks: 1')
        .doubleClick()
        .assertSeeIn('#double', 'Double clicks: 2')
        .rightClick('#target')
        .assertSeeIn('#right', 'Right clicks: 1')
        .rightClick()
        .assertSeeIn('#right', 'Right clicks: 2')
        .controlClick('#target')
        .assertSeeIn('#control', 'Control clicks: 1')
        .controlClick()
        .assertSeeIn('#control', 'Control clicks: 2')
        .mouseover('#hover')
        .assertSeeIn('#hovered', 'Hovered: yes');

    await fails(browser.doubleClick('#missing'), 'for selector [body #missing]');
    await fails(browser.rightClick('#missing'), 'for selector [body #missing]');
    await fails(browser.controlClick('#missing'), 'for selector [body #missing]');
    await fails(browser.mouseover('#missing'), 'for selector [body #missing]');
});

test('the mouse is held and released', async ({browser}) => {
    await browser
        .visit('/shim/mouse')
        .clickAndHold('#target')
        .assertSeeIn('#held', 'Held: yes')
        .releaseMouse()
        .assertSeeIn('#held', 'Held: no')
        .clickAndHold()
        .assertSeeIn('#held', 'Held: yes')
        .releaseMouse()
        .assertSeeIn('#held', 'Held: no');

    await fails(browser.clickAndHold('#missing'), 'for selector [body #missing]');
});

test('the mouse is not moved by an offset', async ({browser}) => {
    // Dusk has this method, and Puth cannot have it: the mouse of the browser is only moved to a point.
    await fails(browser.visit('/shim/mouse').moveMouse(10, 10), 'moveMouse() is not supported by Puth');
});

test('elements are dragged', async ({browser}) => {
    await browser.visit('/shim/mouse').drag('#draggable', '#dropzone').assertSeeIn('#dropped', 'Dropped: yes');

    await browser.dragOffset('#handle', 30, 20).assertTextIs('#delta', 'Delta: 30,20');
    await browser.dragRight('#handle', 25).assertTextIs('#delta', 'Delta: 25,0');
    await browser.dragLeft('#handle', 25).assertTextIs('#delta', 'Delta: -25,0');
    await browser.dragDown('#handle', 15).assertTextIs('#delta', 'Delta: 0,15');
    await browser.dragUp('#handle', 15).assertTextIs('#delta', 'Delta: 0,-15');

    for (const drag of [
        () => browser.drag('#missing', '#dropzone'),
        () => browser.drag('#draggable', '#missing'),
        () => browser.dragOffset('#missing', 1, 1),
        () => browser.dragRight('#missing', 1),
        () => browser.dragLeft('#missing', 1),
        () => browser.dragDown('#missing', 1),
        () => browser.dragUp('#missing', 1),
    ]) {
        await fails(drag(), 'for selector [body #missing]');
    }
});
