import {assert, describe, expect, it} from 'vitest';
import {ExpectationFailedError, InstanceUnreachableError, PuthError, type Session, start} from '../src';
import {form, listed} from './helper';

// The session without a test runner, as any runner can use it.
async function during(options: Parameters<typeof start>[0], run: (session: Session) => Promise<void>) {
    const session = await start(options);
    try {
        await run(session);
    } finally {
        await session.end();
    }
}

describe('Session', () => {
    it('starts browsers that chain their steps', () => during({name: 'chains'}, async (session) => {
        const browser = await session.browser();

        assert.strictEqual(
            await browser.setContent(form).assertSee('Hello World').type('#name', 'Grace').assertInputValue('#name', 'Grace'),
            browser,
        );
        assert.strictEqual(await browser.title(), 'Form');
        assert.strictEqual(await session.browser().setContent('<h1>Second</h1>').text('h1'), 'Second');
    }));

    it('starts browsers with their options, after those of the session', () => during({browser: {viewport: [500, 600], timeout: 200}}, async (session) => {
        const first = await session.browser();
        const second = await session.browser({viewport: [700, 600]});

        assert.strictEqual(await first.evaluate('window.innerWidth'), 500);
        assert.strictEqual(await second.evaluate('window.innerWidth'), 700);

        // The timeout of 200 ms is the one of this wait.
        const started = Date.now();
        await expect(second.setContent(form).waitFor('#missing')).rejects.toBeInstanceOf(ExpectationFailedError);
        assert.isBelow(Date.now() - started, 2000);
    }));

    it('starts browsers at 1280x720', () => during({}, async (session) => {
        assert.deepEqual(await session.browser().evaluate('[window.innerWidth, window.innerHeight]'), [1280, 720]);
    }));

    it('names the step that failed', () => during({browser: {timeout: 200}}, async (session) => {
        const browser = await session.browser().setContent(form);

        const expectation = await browser.assertSee('Goodbye').type('#name', 'Skipped').catch(error => error);
        assert.instanceOf(expectation, ExpectationFailedError);
        // A parameter that the test left out is shown with the default that was sent for it.
        assert.strictEqual(expectation.step, 'assertSee("Goodbye", false)');
        // The step after the failure did not run.
        await browser.assertInputValue('#name', 'Ada');

        // A call that the instance cannot run, here because the server has no such method.
        const unknown = await (browser as any).callFunc('unknownMethod', ['#name']).catch((error: unknown) => error);
        assert.instanceOf(unknown, PuthError);
        assert.strictEqual(unknown.step, 'unknownMethod("#name")');
    }));

    it('names and groups its context, and marks it as failed', async () => {
        const session = await start({name: 'a failing test', group: 'session.test.ts'});
        const id = session.context.getRepresentation().id;
        await session.browser().setContent(form);

        await session.end({failed: true});
        // Ending twice does nothing.
        await session.end();

        const context = await listed(id);
        assert.strictEqual(context.name, 'a failing test');
        assert.strictEqual(context.group, 'session.test.ts');
        assert.strictEqual(context.status, 'failed');
    });

    it('passes further options to the context', async () => {
        const session = await start({name: 'named', context: {test: {name: 'renamed'}, group: 'further'}});
        await session.end();

        const context = await listed(session.context.getRepresentation().id);
        assert.strictEqual(context.name, 'renamed');
        assert.strictEqual(context.group, 'further');
    });

    it('has the context of the test', () => during({}, async (session) => {
        const browser = await session.browser().setContent(form);

        await session.context.enableFrames();
        await session.context.disableFrames();
        assert.strictEqual(await browser.title(), 'Form');
    }));

    it('says that the instance could not be reached', async () => {
        const unreachable = await start({instance: 'http://127.0.0.1:1'}).catch(error => error);

        assert.instanceOf(unreachable, InstanceUnreachableError);
        assert.strictEqual(unreachable.message, 'Could not reach the Puth instance at http://127.0.0.1:1.');
    });
});
