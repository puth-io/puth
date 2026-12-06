import {afterAll, assert, describe} from 'vitest';
import {test} from '../src/vitest';
import {form, listed} from './helper';

describe('Vitest fixture', () => {
    const ids: Record<string, string> = {};
    let started = 0;

    test('starts a browser for the test', async ({browser, puth}) => {
        await browser.setContent(form).assertSee('Hello World');

        ids.named = (await puth.session()).context.getRepresentation().id;
    });

    test('starts further browsers in the session of the test', async ({browser, puth}) => {
        const phone = await puth.browser({viewport: [390, 844]});

        assert.strictEqual(await browser.evaluate('window.innerWidth'), 1280);
        assert.strictEqual(await phone.evaluate('window.innerWidth'), 390);
        assert.strictEqual(await puth.browser().setContent(form).title(), 'Form');
    });

    test('does not reach the instance without a browser', async ({puth}) => {
        assert.isDefined(puth);
        started++;
    });

    // The test fails on purpose, to see what the fixture tells the instance.
    test.fails('marks the context of a failed test', async ({browser, puth}) => {
        ids.failed = (await puth.session()).context.getRepresentation().id;

        await browser.setTimeout(100).setContent(form).assertSee('Goodbye');
    });

    describe('with options', () => {
        test.override({puthOptions: {
            portal: ['http://app.test', request => new Response(`You asked for ${new URL(request.url).pathname}`)],
            browser: {viewport: [500, 600]},
        }});

        test('uses the options of its describe', async ({browser}) => {
            await browser.visit('/hello').assertSee('You asked for /hello');

            assert.strictEqual(await browser.evaluate('window.innerWidth'), 500);
        });
    });

    afterAll(async () => {
        assert.strictEqual(started, 1);

        const named = await listed(ids.named);
        assert.strictEqual(named.name, 'Vitest fixture > starts a browser for the test');
        assert.strictEqual(named.group, 'test/vitest.test.ts');
        assert.notStrictEqual(named.status, 'failed');

        assert.strictEqual((await listed(ids.failed)).status, 'failed');
    });
});
