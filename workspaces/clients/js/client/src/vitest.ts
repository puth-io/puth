/**
 * Puth for Vitest: a `test` whose `browser` is started for the test and closed when it ends.
 *
 *   import {test} from '@puth/client/vitest';
 *
 *   test('the page loads', async ({browser}) => {
 *       await browser.visit('https://example.com').assertSee('Example Domain');
 *   });
 *
 * Rules:
 * - A test has one session, however many browsers it starts. The first browser starts it, so a test without a
 *   browser never reaches the instance.
 * - The session is named after the test and grouped by its file. When the test ends it is marked as failed if the
 *   test failed, and destroyed.
 * - `test.override({puthOptions: {...}})` sets the options of the sessions of a file or a `describe`.
 */
import {test as base} from 'vitest';
import {chain, type Chain} from './RemoteObject';
import {type BrowserOptions, type Session, type SessionOptions, start} from './Session';
import {type Browser} from './generated';

/** What a test has of Puth besides its first browser. */
export class Puth {
    private started?: Promise<Session>;

    /** @internal */
    constructor(private readonly options: SessionOptions) {}

    /** The session of the test, which the first call starts. */
    session(): Promise<Session> {
        return this.started ??= start(this.options);
    }

    /** Starts another browser for the test. Its options come after those of `puthOptions.browser`. */
    browser(options: BrowserOptions = {}): Chain<Browser> {
        return chain(this.session().then(session => session.browser(options)));
    }

    /** @internal */
    async end(failed: boolean) {
        if (this.started !== undefined) {
            // A session that could not be started failed the test already.
            const session = await this.started.catch(() => undefined);
            await session?.end({failed});
        }
    }
}

export interface PuthFixtures {
    /** The options of the session of each test. Set them with `test.override({puthOptions: {...}})`. */
    puthOptions: SessionOptions;
    /** Starts further browsers, and has the session of the test. */
    puth: Puth;
    /** A browser of the test. */
    browser: Browser;
}

export const test = base.extend<PuthFixtures>({
    puthOptions: {},
    puth: async ({puthOptions, task}, use) => {
        const names: string[] = [];
        for (let suite = task.suite; suite !== undefined && suite.name !== '' && suite.type === 'suite'; suite = suite.suite) {
            names.unshift(suite.name);
        }

        const puth = new Puth({
            name: [...names, task.name].join(' > '),
            group: task.file?.name,
            ...puthOptions,
        });

        await use(puth);
        await puth.end(task.result?.state === 'fail' || (task.result?.errors?.length ?? 0) > 0);
    },
    browser: async ({puth}, use) => {
        await use(await puth.browser());
    },
});

export {type BrowserOptions, type Session, type SessionOptions} from './Session';
export {browserId, type PortalHandler} from './Portal';
