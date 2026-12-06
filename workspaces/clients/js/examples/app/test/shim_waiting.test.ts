import {assert} from 'vitest';
import {type Browser, type Chain} from '@puth/client';
import {fails, test} from './support';

// Waiting for what a page does a moment later. The waiting page changes 200ms after "Start" is pressed.

// Returns a function that opens the waiting page again, with or without starting its changes.
function waitingPage(browser: Browser): (started: boolean) => Chain<Browser> {
    return started => started ? browser.visit('/shim/waiting').press('Start') : browser.visit('/shim/waiting');
}

test('elements are waited for', async ({browser}) => {
    const page = waitingPage(browser);

    await page(true).waitFor('#late').assertSeeIn('#late', 'Arrived');
    await page(true).waitFor('#late', 700);
    await page(true).waitUntilMissing('#early').assertNotPresent('#early');
    await page(true).waitUntilMissing('#fading', 700).assertPresent('#fading');
    await page(true).waitForNotPresent('#early');
    await page(true).waitForNotPresent('#early', {timeout: 700});
    await page(true).waitForLink('Late link');
    await page(true).waitForLink('Late', 700);
    await page(true).waitForInput('late_input');
    await page(true).waitForInput('late_input', 700);

    await page(false);
    await fails(browser.waitFor('#late'), 'Waited 750ms for selector [#late]');
    await fails(browser.waitFor('#late', 100), 'Waited 100ms for selector [#late]');
    await fails(browser.waitUntilMissing('#early'), 'Waited 750ms for selector [#early]');
    await fails(browser.waitUntilMissing('#early', 100), 'Waited 100ms for selector [#early]');
    await fails(browser.waitForNotPresent('#fading'), '');
    await fails(browser.waitForNotPresent('#fading', {timeout: 100}), '');
    await fails(browser.waitForLink('Late link'), 'Did not see expected link [Late link] within [body].');
    await fails(browser.waitForLink('Late link', 100), 'Did not see expected link');
    await fails(browser.waitForInput('late_input'), 'Waited 750ms for selector');
    await fails(browser.waitForInput('late_input', 100), 'Waited 100ms for selector');
});

test('text is waited for', async ({browser}) => {
    const page = waitingPage(browser);

    await page(true).waitForText('Arrived');
    await page(true).waitForText(['Arrived', 'Done'], 700, false);
    await page(true).waitForText('arrived', null, true);
    await page(true).waitForTextIn('#status', 'Done');
    await page(true).waitForTextIn('#status', 'done', 700, true);
    await page(true).waitUntilMissingText('Leaving soon');
    await page(true).waitUntilMissingText('leaving soon', 700, true);
    await page(true).waitUntilMissingTextIn('#status', 'Waiting');
    await page(true).waitUntilMissingTextIn('#status', 'waiting', 700, true);

    await page(false);
    await fails(browser.waitForText('Arrived'), 'Waited 750ms for text "Arrived" in selector [body]');
    await fails(browser.waitForText('waiting', 100, false), 'Waited 100ms for text "waiting"');
    await fails(browser.waitForTextIn('#status', 'Done'), 'Waited 750ms for text "Done" in selector [body #status]');
    // The timeout also covers finding #status, which can take longer than 100ms on a busy machine.
    await fails(browser.waitForTextIn('#status', 'waiting', 400, false), 'Waited 400ms for text "waiting"');
    await fails(browser.waitUntilMissingText('Leaving soon'), 'Waited 750ms for text "Leaving soon"');
    await fails(browser.waitUntilMissingText('leaving soon', 100, true), 'Waited 100ms for text "leaving soon"');
    await fails(browser.waitUntilMissingTextIn('#status', 'Waiting'), 'Waited 750ms for text "Waiting" in selector [body #status]');
    await fails(browser.waitUntilMissingTextIn('#status', 'waiting', 400, true), 'Waited 400ms for text "waiting"');
});

test('events are waited for', async ({browser}) => {
    const page = waitingPage(browser);

    // Without a target the event is waited for on the prefix of the resolver, the body.
    await page(true).waitForEvent('pinged').assertSee('Arrived');
    await page(true).waitForEvent('ready-now', 'window', null).assertSee('Arrived');
    await page(true).waitForEvent('pinged', '#emitter', 700).assertSee('Arrived');

    await page(false);
    await fails(browser.waitForEvent('ready-now', 'document', 100), 'Waited 100ms for event [ready-now]');
    await fails(browser.waitForEvent('pinged', '#emitter', null), 'Waited 750ms for event [pinged]');
    await fails(browser.waitForEvent('pinged'), 'Waited 750ms for event [pinged]');
});

test('conditions are waited for', async ({browser}) => {
    const page = waitingPage(browser);

    await page(true).waitUntil('window.ready === true').assertSeeIn('#status', 'Done');
    await browser.assertSee('Arrived');
    await page(true).waitUntil("(state) => document.querySelector('#status').dataset.state === state", ['done'], 'never done', {timeout: 700});
    await page(true).waitUntilAttribute('#status', 'innerText', 'Done', 'the status is never done').assertSeeIn('#status', 'Done');
    await page(true).waitUntilAttribute('#status', 'innerText', ['Done', 'Finished'], 'never', {timeout: 700});
    await page(true).waitUntilEnabled('#slow').assertEnabled('#slow');
    await page(true).waitUntilEnabled('#slow', {timeout: 700});
    await page(true).waitUntilDisabled('#fast').assertDisabled('#fast');
    await page(true).waitUntilDisabled('#fast', {timeout: 700});

    await page(false);
    await fails(browser.waitUntil('window.ready === true', [], null, {timeout: 100}), 'Failed to wait for function to be truthy');
    await fails(browser.waitUntil('window.ready === true', [], 'never ready', {timeout: 100}), 'never ready');
    // The timeout also covers finding the element, which can take longer than 100ms on a busy machine.
    await fails(browser.waitUntilAttribute('#status', 'innerText', 'Done', 'never done', {timeout: 400}), 'never done');
    await fails(browser.waitUntilEnabled('#slow', {timeout: 400}), 'for element to be enabled');
    await fails(browser.waitUntilDisabled('#fast', {timeout: 400}), 'for element to be disabled');
    await fails(browser.waitUntilEnabled('#missing', {timeout: 100}), 'Waited 100ms for selector [#missing]');
});

test('a selector is waited for in a state', async ({browser}) => {
    const page = waitingPage(browser);

    // What the other waits for elements are built on. Its selector is not resolved, so it has no prefix.
    assert.isNotNull(await page(true)._waitFor('#late'));
    assert.isNotNull(await page(true)._waitFor(['#late', '#nowhere'], {state: 'visible', timeout: 700}));
    assert.isNotNull(await page(true)._waitFor('#fading', {state: 'hidden'}));
    assert.isNull(await page(true)._waitFor('#early', {state: 'missing'}));

    await page(false);
    await fails(browser._waitFor('#late'), 'Waited 750ms for selector [#late]');
    await fails(browser._waitFor('#late', {state: 'visible', timeout: 100}), 'Waited 100ms for selector [#late]');
    await fails(browser._waitFor('#fading', {state: 'hidden', timeout: 100}), 'Waited 100ms for selector [#fading]');
    await fails(browser._waitFor('#early', {state: 'missing', timeout: 100}), '');
});
