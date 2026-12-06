import {assert} from 'vitest';
import {ExpectationFailedError, PuthError} from '@puth/client';
import {type SessionOptions, test as base} from '@puth/client/vitest';
import {type App, createApp} from '../src/app';

/** Where the browsers of a test find its application. No server listens there: the portal answers them. */
export const url = 'http://app.test';

/**
 * A test whose `app` is an application of its own, which answers the browsers of the test. The timeout is short, so
 * that a call that is meant to fail does so quickly.
 */
export const test = base
    .extend<{app: App}>({
        app: async ({}, use) => {
            await use(createApp());
        },
    })
    .extend<{puthOptions: SessionOptions}>({
        puthOptions: async ({app}, use) => {
            await use({portal: [url, app.fetch], browser: {timeout: 750}});
        },
    });

/**
 * The call has to fail, with the given text in its message:
 *
 *     await fails(browser.click('#missing'), 'for selector');
 */
export async function fails(call: PromiseLike<unknown>, message: string) {
    let error: unknown;
    try {
        await call;
    } catch (thrown) {
        error = thrown;
    }

    if (error === undefined) {
        assert.fail(`the call should have failed with "${message}"`);
    }
    if (! (error instanceof ExpectationFailedError || error instanceof PuthError)) {
        throw error;
    }
    assert.include(error.message, message);
}
