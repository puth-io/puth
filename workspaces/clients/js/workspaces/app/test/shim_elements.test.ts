import {assert} from 'vitest';
import {fails, test, url} from './support';

// Reading and asserting what a page shows, selectors, cookies and the window.

test('text and attributes are read', async ({browser}) => {
    await browser.visit('/shim/elements');

    assert.strictEqual(await browser.text('#greeting'), 'Hello World');
    assert.strictEqual(await browser.attribute('#box', 'title'), 'A box');
    assert.strictEqual<unknown>(await browser.attribute('#box', 'hidden'), false);
    // The instance has no value for an attribute that the element lacks.
    assert.strictEqual<unknown>(await browser.attribute('#box', 'unknown'), null);

    await fails(browser.text('#missing'), 'for selector [body #missing]');
    await fails(browser.attribute('#missing', 'title'), 'for selector [body #missing]');
});

test('text is asserted', async ({browser}) => {
    await browser
        .visit('/shim/elements')
        .assertSee('Hello World')
        .assertSee('hello world', true)
        .assertDontSee('Hidden text')
        .assertDontSee('hello world', false)
        .assertSeeIn('#list', 'Two')
        .assertSeeIn('#list', 'two', true)
        .assertDontSeeIn('#list', 'Four')
        .assertDontSeeIn('#list', 'two', false)
        .assertTextIs('#greeting', 'Hello World')
        .assertTextIs('#greeting', '  Hello \n World ')
        .assertSeeAnythingIn('#list')
        .assertSeeNothingIn('#empty')
        .assertCount('#list li', 3)
        .assertCount('#list span', 0);

    await fails(browser.assertSee('Goodbye'), 'Did not see expected text [Goodbye] within element []');
    await fails(browser.assertSee('hello world', false), 'Did not see expected text [hello world]');
    await fails(browser.assertDontSee('Hello World'), 'Saw unexpected text [Hello World] within element []');
    await fails(browser.assertDontSee('hello world', true), 'Saw unexpected text [hello world]');
    await fails(browser.assertSeeIn('#list', 'Four'), 'Did not see expected text [Four] within element [#list]');
    await fails(browser.assertSeeIn('#list', 'two', false), 'Did not see expected text [two] within element [#list]');
    await fails(browser.assertDontSeeIn('#list', 'Two'), 'Saw unexpected text [Two] within element [#list]');
    await fails(browser.assertDontSeeIn('#list', 'two', true), 'Saw unexpected text [two] within element [#list]');
    await fails(browser.assertTextIs('#greeting', 'Hello'), 'Expected text [Hello] in element [#greeting], but found [Hello World]');
    await fails(browser.assertSeeAnythingIn('#empty'), 'within element [#empty]');
    await fails(browser.assertSeeNothingIn('#list'), 'within element [#list]');
    await fails(browser.assertCount('#list li', 2), 'Expected [2] elements matching selector [#list li], but found [3]');
    await fails(browser.assertSeeIn('#missing', 'Two'), 'for selector [body #missing]');
});

test('links are asserted', async ({browser}) => {
    await browser
        .visit('/shim/elements')
        // A link is seen by a part of its text, as in Dusk.
        .assertSeeLink('Forms')
        .assertSeeLink('New')
        .assertSeeLink('Home', '#home-link', {timeout: 2000})
        .assertDontSeeLink('Missing')
        .assertDontSeeLink('/shim/forms')
        .assertDontSeeLink('Forms', '#home-link', {timeout: 2000});

    await fails(browser.assertSeeLink('Missing'), 'Did not see expected link [Missing] within [body].');
    await fails(browser.assertSeeLink('Forms', '#home-link', {timeout: 100}), 'Did not see expected link [Forms]');
    await fails(browser.assertDontSeeLink('Forms'), 'Saw unexpected link [Forms] within [body].');
    await fails(browser.assertDontSeeLink('Home', '#home-link', {timeout: 100}), 'Saw unexpected link [Home]');
});

test('attributes are asserted', async ({browser}) => {
    await browser
        .visit('/shim/elements')
        .assertAttribute('#box', 'title', 'A box')
        .assertAttributeMissing('#box', 'lang')
        .assertAttributeContains('#box', 'class', 'primary')
        .assertAttributeDoesntContain('#box', 'class', 'secondary')
        .assertAriaAttribute('#box', 'expanded', 'true')
        .assertDataAttribute('#box', 'state', 'open');

    await fails(browser.assertAttribute('#box', 'title', 'Another'), 'Did not see expected attribute [title] within element [#box]');
    await fails(browser.assertAttributeMissing('#box', 'title'), 'Saw unexpected attribute [title] within element [#box]');
    await fails(browser.assertAttributeContains('#box', 'class', 'secondary'), "Attribute 'class' does not contain [secondary]");
    await fails(browser.assertAttributeDoesntContain('#box', 'class', 'primary'), "Attribute 'class' contains [primary]");
    await fails(browser.assertAriaAttribute('#box', 'expanded', 'false'), 'Did not see expected attribute [aria-expanded]');
    await fails(browser.assertDataAttribute('#box', 'state', 'closed'), 'Did not see expected attribute [data-state]');
});

test('presence and visibility are asserted', async ({browser}) => {
    await browser
        .visit('/shim/elements')
        .assertVisible('#box')
        .assertVisible('#box', {timeout: 2000})
        .assertMissing('#nowhere')
        // As in Dusk, an element that is in the page but not displayed is missing.
        .assertMissing('#hidden')
        .assertMissing('#nowhere', {timeout: 2000})
        .assertPresent('#hidden')
        .assertPresent('#box', {timeout: 2000})
        .assertNotPresent('#nowhere')
        .assertNotPresent('#nowhere', {timeout: 2000});

    await fails(browser.assertVisible('#hidden'), 'for selector [body #hidden]');
    await fails(browser.assertVisible('#hidden', {timeout: 100}), 'Waited 100ms for selector [body #hidden]');
    await fails(browser.assertMissing('#box'), 'Saw unexpected element [#box]');
    await fails(browser.assertMissing('#box', {timeout: 100}), 'Saw unexpected element [#box]');
    await fails(browser.assertPresent('#nowhere'), 'for selector [body #nowhere]');
    await fails(browser.assertPresent('#nowhere', {timeout: 100}), 'Waited 100ms for selector [body #nowhere]');
    await fails(browser.assertNotPresent('#hidden'), '');
    await fails(browser.assertNotPresent('#hidden', {timeout: 100}), '');
});

test('selectors are resolved', async ({browser}) => {
    await browser.visit('/shim/elements');

    assert.strictEqual(await browser.resolver('#box'), 'body #box');
    assert.strictEqual(await browser.resolver('@marked'), 'body [puth="marked"]');
    assert.strictEqual(await browser.text('@marked'), 'Marked');
    assert.strictEqual(await browser.text('.note'), 'Scoped note');

    await browser.setResolverPrefix('#scoped').assertCount('.note', 1);
    assert.strictEqual(await browser.resolver('.note'), '#scoped .note');
    await fails(browser.text('#box'), 'for selector [#scoped #box]');

    await browser.setResolverPrefix('body').setResolverPageElements({'@title': 'h1'}).assertSeeIn('@title', 'Elements');
    assert.strictEqual(await browser.resolver('@title'), 'body h1');

    await fails(browser.resolver('li[]'), 'can not end with');
});

test('elements are found', async ({browser}) => {
    await browser.visit('/shim/elements');

    // What is found is an element of Puppeteer on the instance, which is called like one.
    const box = await browser.find('#box');
    assert.strictEqual(await box.evaluate('(element) => element.title'), 'A box');
    assert.lengthOf(await browser.findAll('#list li'), 3);
    assert.lengthOf(await browser.findAll(['#list li', '.note'], {timeout: 700}), 5);
    assert.lengthOf(await browser.findOrFail('.note'), 2);
    const first = await browser.firstOrFail('#list li');
    assert.strictEqual(await first.evaluate('(element) => element.innerText'), 'One');

    await fails(browser.find('#nowhere'), 'for selector [body #nowhere]');
    await fails(browser.find('#nowhere', {timeout: 100}), 'Waited 100ms for selector [body #nowhere]');
    await fails(browser.findAll('#nowhere'), 'for selector [body #nowhere]');
    await fails(browser.findOrFail('#nowhere'), 'for selector [body #nowhere]');
    await fails(browser.firstOrFail('#nowhere'), 'for selector [body #nowhere]');
});

test('timeouts are changed', async ({browser}) => {
    await browser.visit('/shim/elements');

    await fails(browser.setTimeout(150).waitFor('#nowhere'), 'Waited 150ms');
    await fails(browser.setTimeoutMultiplier(10).waitFor('#nowhere', 20), 'Waited 200ms');
});

test('the page is scrolled', async ({browser}) => {
    await browser.visit('/shim/elements');

    assert.strictEqual(await browser.evaluate('window.scrollY'), 0);
    const point = await browser.clickablePoint('#box');
    assert.isAbove(point.x, 0);
    assert.isAbove(point.y, 0);
    const offset = await browser.clickablePoint('#box', {x: 1, y: 1});
    assert.isBelow(offset.x, point.x);

    assert.isAbove(await browser.scrollIntoView('#far').evaluate('window.scrollY'), 1000);
    assert.isTrue(await browser.scrollTo('#greeting').evaluate('window.scrollY < 1000'));
    assert.isAbove(await browser.scrollTo('#far').evaluate('window.scrollY'), 1000);

    await fails(browser.scrollIntoView('#nowhere'), 'for selector [body #nowhere]');
    await fails(browser.scrollTo('#nowhere'), 'for selector [body #nowhere]');
    await fails(browser.clickablePoint('#nowhere'), 'for selector [body #nowhere]');
    await fails(browser.clickablePoint('#hidden'), '');
});

test('the window is sized', async ({browser}) => {
    await browser.visit('/shim/elements').disableFitOnFailure().enableFitOnFailure();

    assert.deepEqual(await browser.viewport(), {width: 1280, height: 720});
    assert.deepEqual(await browser.resize(800, 600).viewport(), {width: 800, height: 600});
    assert.isAbove((await browser.fitContent().viewport()).height, 3000);

    const bounds = await browser.setBounds({width: 900, height: 700}).bounds();
    assert.strictEqual(bounds.width, 900);
    assert.strictEqual(bounds.height, 700);
    const moved = await browser.move(40, 30).bounds();
    assert.strictEqual(moved.left, 40);
    assert.strictEqual(moved.top, 30);
    assert.notStrictEqual((await browser.maximize().bounds()).width, 900);

    const frame = await browser.withinIframe('#frame');
    await fails(frame.viewport(), 'Calling [viewport] on an iframe is not supported');
    await fails(frame.resize(1, 1), 'Calling [resize] on an iframe is not supported');
    await fails(frame.bounds(), 'Calling [bounds] on an iframe is not supported');
    await fails(frame.setBounds({}), 'Calling [setBounds] on an iframe is not supported');
    await fails(frame.move(1, 1), 'Calling [move] on an iframe is not supported');
    await fails(frame.maximize(), 'Calling [maximize] on an iframe is not supported');
});

test('a screenshot is taken', async ({browser}) => {
    await browser.visit('/shim/elements');

    const png = await browser.screenshot();
    assert.deepEqual([...png.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    const jpeg = await browser.screenshot({type: 'jpeg'});
    assert.deepEqual([...jpeg.subarray(0, 2)], [0xff, 0xd8]);

    await fails(browser.screenshot({type: 'bmp'}), '');
    await fails(browser.withinIframe('#frame').screenshot(), 'Calling [screenshot] on a frame');
});

test('cookies are set, read and deleted', async ({browser}) => {
    await browser.visit('/shim/elements');

    await browser
        .setCookie([{name: 'theme', value: 'dark', url}, {name: 'lang', value: 'en', url}])
        .assertHasCookie('theme')
        .assertCookieValue('theme', 'dark')
        .assertCookieMissing('currency');
    assert.strictEqual((await browser.getCookieByName('theme')).value, 'dark');
    assert.isNull(await browser.getCookieByName('currency'));

    await fails(browser.assertHasCookie('currency'), 'Did not find expected cookie [currency]');
    await fails(browser.assertCookieMissing('theme'), 'Found unexpected cookie [theme]');
    await fails(browser.assertCookieValue('theme', 'light'), 'but expected [light]');

    await browser.deleteCookie('theme').assertCookieMissing('theme').assertHasCookie('lang');
    await browser.deleteCookie([{name: 'lang'}]).assertCookieMissing('lang');

    const frame = await browser.withinIframe('#frame');
    await fails(frame.setCookie([]), 'on a frame is currently not supported');
    await fails(frame.deleteCookie('lang'), 'on a frame is currently not supported');
    await fails(frame.getCookieByName('lang'), 'on a frame is currently not supported');
});
