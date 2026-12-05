import { afterEach, describe, expect, it, vi } from 'vitest';
import Context from '../src/Context';
import { Call } from '../src/utils/Call';
import { fixtureUrl, makeLocalPuthClient } from './helper';

const cleanups: (() => Promise<unknown>)[] = [];

afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

// A client without a portal socket answers requests only through its open call. That call may be on any page.
describe('Portal requests of several pages', () => {
    async function twoPages() {
        const client = makeLocalPuthClient();
        cleanups.push(() => client.destroy());

        const puth = client.getPuth();
        let context!: Context;
        puth.on('context:created', (event) => { context = event.context; });
        await puth.contextCreate({ portal: true, detour: false, supports: { portal: { urlPrefixes: [fixtureUrl()] } } });

        const { context: browserContext } = await context.createBrowserRef();
        const pageA = (await browserContext.pages())[0];
        const pageB = await browserContext.newPage();

        return { context, pageA, pageB, stackA: context.callStacks.get(pageA)!, queue: context.portalQueue };
    }

    const forwarded = (call: Call) => Promise.race([
        call.response.promise,
        new Promise((resolve) => setTimeout(() => resolve('not forwarded within 3s'), 3000)),
    ]);

    it('sends a request of one page through a call open on another page', async () => {
        const { pageB, stackA, queue } = await twoPages();

        // The test waits on page A, for example for text that a request of page B saves.
        const call = new Call({ function: 'waitForText' }, Promise.withResolvers(), {});
        stackA.activeCall = call;

        const navigation = pageB.goto(fixtureUrl('/from-page-b'));
        const serverRequest = await forwarded(call) as any;
        expect(serverRequest).toMatchObject({
            type: 'ServerRequest',
            value: { request: { url: fixtureUrl('/from-page-b') } },
        });

        await queue.respond({
            psuri: serverRequest.value.request.psuri,
            type: 'PortalResponse',
            status: 200,
            headers: { 'Content-Type': 'text/html' },
            body: btoa('<h1>Page B</h1>'),
        }, { resolve: vi.fn() });

        expect((await navigation)!.status()).toBe(200);
        expect(await pageB.$eval('h1', (heading) => heading.textContent)).toBe('Page B');
    });

    it('sends a request that a page got while no call was open through the next call on another page', async () => {
        const { pageB, stackA, queue } = await twoPages();

        // A click on page B returned, then its page sends a request.
        void pageB.goto(fixtureUrl('/after-the-click')).catch(() => {});
        await vi.waitFor(() => expect(queue.backlog).toHaveLength(1));

        const call = new Call({ function: 'waitForText' }, Promise.withResolvers(), {});
        void stackA.call(call);

        expect(await forwarded(call)).toMatchObject({
            type: 'ServerRequest',
            value: { request: { url: fixtureUrl('/after-the-click') } },
        });
    });
});
