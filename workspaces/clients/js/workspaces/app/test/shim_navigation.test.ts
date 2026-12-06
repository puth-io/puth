import {assert} from 'vitest';
import {fails, test, url} from './support';

// Navigation, the URL, pages and frames.

test('visit opens a URL', async ({browser}) => {
    await browser.visit('/shim/elements').assertPathIs('/shim/elements');
    assert.strictEqual(await browser.blank().url(), 'about:blank');

    await fails(browser.visit('http://127.0.0.1:1/'), 'net::ERR_');
});

test('the content of a page is set', async ({browser}) => {
    await browser.setContent('<title>Set</title><h1>Content</h1>').assertTitle('Set').assertSee('Content');
    await browser.setContent('<h1>Again</h1>', {waitUntil: 'load'}).assertSee('Again').assertDontSee('Content');

    await fails(browser.setContent('<h1>Never</h1>', {waitUntil: 'never'}), '');
});

test('the history is walked', async ({browser}) => {
    await browser.visit('/shim/elements').visit('/shim/forms').back().assertPathIs('/shim/elements');
    await browser.forward().assertPathIs('/shim/forms');
    await browser.back({waitUntil: 'load'}).assertPathIs('/shim/elements');
    await browser.forward({waitUntil: 'load'}).assertPathIs('/shim/forms');

    await browser.type('name', 'Changed').assertInputValue('name', 'Changed').refresh().assertInputValue('name', 'Ada');
    await browser.type('name', 'Changed').refresh({waitUntil: 'load'}).assertInputValue('name', 'Ada');
});

test('the parts of the URL are read', async ({browser}) => {
    const {protocol, hostname, port: explicit} = new URL(url);
    const scheme = protocol.slice(0, -1);
    const port = explicit || '80';

    await browser.visit('/shim/elements?page=2');

    assert.strictEqual(await browser.url(), `${url}/shim/elements?page=2`);
    assert.strictEqual(await browser.scheme(), scheme);
    assert.strictEqual(await browser.host(), hostname);
    assert.strictEqual(await browser.port(), port);
    assert.strictEqual(await browser.path(), '/shim/elements');
    assert.strictEqual(await browser.title(), 'Elements');
    assert.include(await browser.content(), '<h1>Elements</h1>');

    await browser.assertSchemeIs(scheme).assertSchemeIsNot('ftp').assertHostIs(hostname).assertHostIsNot('example.com');
    await browser.assertPortIs(port).assertPortIsNot('1');

    await fails(browser.assertSchemeIs('ftp'), 'does not equal expected scheme [ftp]');
    await fails(browser.assertSchemeIsNot(scheme), 'should not equal the actual value');
    await fails(browser.assertHostIs('example.com'), 'does not equal expected host [example.com]');
    await fails(browser.assertHostIsNot(hostname), 'should not equal the actual value');
    await fails(browser.assertPortIs('1'), 'does not equal expected port [1]');
    await fails(browser.assertPortIsNot(port), 'should not equal the actual value');
});

test('the title and the URL are asserted', async ({browser}) => {
    await browser
        .visit('/shim/elements')
        .assertTitle('Elements')
        .assertTitleContains('Elem')
        .assertUrlIs('/shim/elements')
        .assertUrlIs(`${url}/shim/elements`)
        .assertUrlIs('/shim/elements', {timeout: 2000});

    await fails(browser.assertTitle('Forms'), 'Expected title [Forms] does not equal actual title [Elements]');
    await fails(browser.assertTitleContains('Forms'), 'Did not see expected value [Forms] within title');
    await fails(browser.assertUrlIs('/shim/forms'), 'does not equal expected URL [/shim/forms]');
    await fails(browser.assertUrlIs('/shim/forms', {timeout: 100}), 'does not equal expected URL');
});

test('the path is asserted', async ({browser}) => {
    await browser
        .visit('/shim/elements')
        .assertPathIs('/shim/elements')
        .assertPathIs('/shim/*')
        .assertPathIsNot('/shim/forms')
        .assertPathBeginsWith('/shim')
        .assertPathEndsWith('/elements')
        .assertPathContains('im/el');

    await fails(browser.assertPathIs('/shim/forms'), 'does not equal expected path [/shim/forms]');
    await fails(browser.assertPathIsNot('/shim/elements'), 'should not equal the actual value');
    await fails(browser.assertPathBeginsWith('/forms'), 'does not begin with expected path [/forms]');
    await fails(browser.assertPathEndsWith('/forms'), 'does not end with expected path [/forms]');
    await fails(browser.assertPathContains('forms'), 'does not contain the expected string [forms]');
});

test('the query string and the fragment are asserted', async ({browser}) => {
    await browser
        .visit('/shim/elements?page=2&sort=name#details')
        .assertQueryStringHas('page')
        .assertQueryStringHas('sort', 'name')
        .assertQueryStringHas('sort', null)
        .assertQueryStringMissing('filter')
        .assertFragmentIs('details')
        .assertFragmentIs('det*')
        .assertFragmentBeginsWith('det')
        .assertFragmentIsNot('summary');

    await fails(browser.assertQueryStringHas('filter'), 'Did not see expected query string parameter [filter]');
    await fails(browser.assertQueryStringHas('page', '3'), 'had value [2], but expected [3]');
    await fails(browser.assertQueryStringMissing('page'), 'Found unexpected query string parameter [page]');
    await fails(browser.assertFragmentIs('summary'), 'does not equal expected fragment [summary]');
    await fails(browser.assertFragmentBeginsWith('sum'), 'does not begin with expected fragment [sum]');
    await fails(browser.assertFragmentIsNot('details'), 'Actual fragment [details]');
});

test('the steps behind the assertions of the location are called', async ({browser}) => {
    await browser.visit('/shim/elements?page=2');

    // They wait until the location is as expected, or is not with `false`, and fail without a message of their own.
    await browser._assertLocationProperty('pathname', '/shim/*');
    await browser._assertLocationProperty('pathname', '/shim/forms', false);
    // The last parameter is what is cut off the end, here the colon of the protocol.
    await browser._assertLocationProperty('protocol', 'http', true, 1);
    await browser._assertQueryStringParameter('page');
    await browser._assertQueryStringParameter('page', '2');
    await browser._assertQueryStringParameter('filter', null, false);

    await fails(browser._assertLocationProperty('pathname', '/shim/forms'), 'Waiting failed: 750ms exceeded');
    await fails(browser._assertLocationProperty('pathname', '/shim/*', false), 'Waiting failed: 750ms exceeded');
    await fails(browser._assertQueryStringParameter('filter'), 'Did not see expected query string parameter [filter]');
    await fails(browser._assertQueryStringParameter('page', '3'), 'Waiting failed: 750ms exceeded');
    await fails(browser._assertQueryStringParameter('page', null, false), 'Found unexpected query string parameter [page]');
});

test('a change of the location is waited for', async ({browser}) => {
    await browser.visit('/shim/waiting').press('Go').waitForLocation('/shim/elements').assertQueryStringHas('from');
    await browser.visit('/shim/waiting').press('Go').waitForLocation('/shim/elements', 700);

    await fails(browser.waitForLocation('/shim/forms'), 'does not equal expected URL [/shim/forms]');
    await fails(browser.waitForLocation('/shim/forms', 100), 'does not equal expected URL [/shim/forms]');
});

test('pages are listed and switched to', async ({browser}) => {
    await browser.visit('/shim/elements').click('#new-tab');
    let pages = await browser.openPages();
    while (pages.length !== 2 || pages[1].title === '') {
        pages = await browser.pause(50).openPages();
    }
    assert.deepEqual(pages[0], {index: 0, url: await browser.url(), title: 'Elements'});

    // The page that the page opened is answered by the application too.
    assert.strictEqual(pages[1].title, 'Frame');
    const second = await browser.onPage(1);
    await second.assertPathIs('/shim/frame').assertSee('Inside the frame').visit('/shim/forms').assertTitle('Forms');
    assert.isTrue(await second.isPage());
    await browser.assertPathIs('/shim/elements');

    await fails(browser.onPage(5), 'There is no open page with index [5]');
});

test('a frame is a browser of its own', async ({browser}) => {
    const frame = await browser.visit('/shim/elements').withinIframe('#frame');
    await frame.assertSee('Inside the frame').assertInputValue('inner', 'Framed').assertDontSee('Elements');
    assert.isFalse(await frame.isPage());
    assert.isTrue(await browser.isPage());

    await fails(browser.withinIframe('#box'), 'has no frame attached');
    await fails(browser.withinIframe('#missing'), 'for selector [body #missing]');
    await fails(frame.refresh(), 'Calling [refresh] on an iframe is not supported');
    await fails(frame.back(), 'Calling [back] on an iframe is not supported');
    await fails(frame.forward(), 'Calling [forward] on an iframe is not supported');
});

test('a clone is the same page', async ({browser}) => {
    const clone = await browser.visit('/shim/forms').clone();
    await clone.type('name', 'Grace');

    await browser.assertInputValue('name', 'Grace');
});

test('scripts run in the page', async ({browser}) => {
    await browser.visit('/shim/elements');

    assert.strictEqual(await browser.evaluate('document.title'), 'Elements');
    assert.deepEqual(await browser.evaluate(['1 + 1', '2 + 2']), [2, 4]);
    assert.strictEqual(await browser.evaluate('(a, b) => a + b', [1, 2]), 3);
    await browser.assertScript("document.querySelectorAll('li').length === 3").assertScript('document.title', 'Elements');
    await browser.assertSourceHas('<h1>Elements</h1>').assertSourceMissing('<h1>Forms</h1>');

    await fails(browser.evaluate("(() => { throw new Error('boom') })()"), 'boom');
    await fails(browser.evaluate("() => { throw new Error('boom') }", []), 'boom');
    await fails(browser.assertScript('1 === 2'), 'JavaScript expression [1 === 2] mismatched');
    await fails(browser.assertScript('document.title', 'Forms'), 'JavaScript expression [document.title] mismatched');
    await fails(browser.assertSourceHas('<h1>Forms</h1>'), 'Did not find expected source code');
    await fails(browser.assertSourceMissing('<h1>Elements</h1>'), 'Found unexpected source code');
});

test('a pause waits and quit ends the browser', async ({browser}) => {
    await browser.visit('/shim/elements');

    const started = Date.now();
    await browser.pause(300);
    assert.isAtLeast(Date.now() - started, 300);

    await browser.quit();
    await fails(browser.title(), '');
});
