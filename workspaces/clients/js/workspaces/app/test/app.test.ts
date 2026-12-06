import {assert} from 'vitest';
import {test} from './support';

// The application runs inside the test, so the test and its browsers see the same state.

test('the browser sees what the test wrote', async ({app, browser}) => {
    await browser.visit('/notes').assertTitle('Notes').assertCount('li', 0);

    app.notes.push({author: 'the test', body: 'Written without a browser'});

    await browser.refresh().assertSeeIn('li', 'Written without a browser by the test');
});

test('the test sees what the browser wrote', async ({app, browser}) => {
    await browser.visit('/notes').type('body', 'Typed in a browser').press('Add').assertSeeIn('li', 'Typed in a browser');

    assert.deepEqual(app.notes, [{author: 'guest', body: 'Typed in a browser'}]);
});

test('every browser has cookies of its own', async ({app, browser, puth}) => {
    const second = await puth.browser();

    await browser.visit('/').assertSeeIn('#greeting', 'Hello guest').type('name', 'Ada').press('Save').assertSeeIn('#greeting', 'Hello Ada');
    await second.visit('/').assertSeeIn('#greeting', 'Hello guest').type('name', 'Grace').press('Save').assertSeeIn('#greeting', 'Hello Grace');

    await browser.clickLink('Notes').type('body', 'First').press('Add').assertSee('First by Ada');
    await second.clickLink('Notes').assertSee('First by Ada').type('body', 'Second').press('Add').assertSee('Second by Grace');

    assert.deepEqual(app.notes, [{author: 'Ada', body: 'First'}, {author: 'Grace', body: 'Second'}]);
});

test('every test has an application of its own', async ({app, browser}) => {
    assert.deepEqual(app.notes, []);

    await browser.visit('/missing').assertTitle('Not found');
});
