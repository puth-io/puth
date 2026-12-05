import { afterEach, assert, describe, it } from 'vitest';
import Context from '../src/Context';
import { fixtureUrl, makeLocalPuthClient } from './helper';

const cleanups: (() => Promise<unknown>)[] = [];

afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

describe('Portal socket', () => {
    // A page whose requests go to a recording peer. No call is open, so only the socket can receive them.
    async function attached() {
        const client = makeLocalPuthClient();
        cleanups.push(() => client.destroy());

        const puth = client.getPuth();
        let context!: Context;
        puth.on('context:created', (event) => { context = event.context; });
        await puth.contextCreate({ portal: true, detour: false, supports: { portal: { urlPrefixes: [fixtureUrl()] } } });

        const messages: any[] = [];
        let received = Promise.withResolvers<void>();
        const socket = context.attachPortalSocket({
            send(data: string) {
                messages.push(JSON.parse(data));
                received.resolve();
                received = Promise.withResolvers();
            },
        });

        const { context: browserContext } = await context.createBrowserRef();
        const page = (await browserContext.pages())[0];
        const next = async () => {
            if (messages.length === 0) {
                await received.promise;
            }
            return messages.shift();
        };

        return { context, socket, page, next };
    }

    it('answers a request while no call is open', async () => {
        const { context, socket, page, next } = await attached();

        const navigation = page.goto(fixtureUrl('/through-socket'));
        const { type, request } = await next();
        assert.strictEqual(type, 'request');
        assert.strictEqual(request.url, fixtureUrl('/through-socket'));
        assert.strictEqual(context.portalQueue.backlog.length, 0);

        await socket.receive(JSON.stringify({ type: 'response', response: {
            psuri: request.psuri,
            type: 'PortalResponse',
            status: 200,
            headers: { 'Content-Type': 'text/html' },
            body: btoa('<h1>From the socket</h1>'),
        } }));

        assert.strictEqual((await navigation)!.status(), 200);
        assert.strictEqual(await page.$eval('h1', (heading) => heading.textContent), 'From the socket');
    });

    it('answers the first request of a page that a page opened', async () => {
        const { context, socket, page, next } = await attached();
        const answer = (request: any, body: string) => socket.receive(JSON.stringify({ type: 'response', response: {
            psuri: request.psuri,
            type: 'PortalResponse',
            status: 200,
            headers: { 'Content-Type': 'text/html' },
            body: btoa(body),
        } }));

        const navigation = page.goto(fixtureUrl('/opener'));
        await answer((await next()).request, '<a href="/opened" target="_blank">Open</a>');
        await navigation;

        const opened = new Promise<any>((resolve) => page.browserContext().once('targetcreated', resolve));
        await page.click('a');
        // The opener also asks for its icon.
        let { request } = await next();
        while (request.url.endsWith('/favicon.ico')) {
            await answer(request, '');
            ({ request } = await next());
        }
        assert.strictEqual(request.url, fixtureUrl('/opened'));
        await answer(request, '<h1>Opened</h1>');
        // The opened page asks for its icon too.
        void next().then(({ request }) => answer(request, ''));

        const popup = await (await opened).page();
        await popup.waitForSelector('h1');
        assert.strictEqual(await popup.$eval('h1', (heading: Element) => heading.textContent), 'Opened');
        assert.isTrue(context.callStacks.has(popup));
    });

    it('names the browser of a request by the id it was returned with', async () => {
        const { context, socket, page, next } = await attached();
        const answer = (request: any, body = '') => socket.receive(JSON.stringify({ type: 'response', response: {
            psuri: request.psuri,
            type: 'PortalResponse',
            status: 200,
            headers: { 'Content-Type': 'text/html' },
            body: btoa(body),
        } }));
        // The next request that is not for an icon, which a page asks for at any time.
        const request = async () => {
            for (;;) {
                const { request } = await next();
                if (! request.url.endsWith('/favicon.ico')) {
                    return request;
                }
                await answer(request);
            }
        };

        // A browser that was never returned as a shim has no id.
        let navigation = page.goto(fixtureUrl('/unnamed'));
        let sent = await request();
        assert.strictEqual(sent.browser, undefined);
        await answer(sent);
        await navigation;

        const first = await context.createBrowserShim();
        const second = await context.createBrowserShim();
        const firstId = context.returnCached(first).id;
        const secondId = context.returnCached(second).id;
        assert.notStrictEqual(firstId, secondId);

        navigation = second.site.goto(fixtureUrl('/second'));
        sent = await request();
        assert.strictEqual(sent.browser, secondId);
        await answer(sent);
        await navigation;

        navigation = first.site.goto(fixtureUrl('/first'));
        sent = await request();
        assert.strictEqual(sent.browser, firstId);
        await answer(sent, '<a href="/opened" target="_blank">Open</a>');
        await navigation;

        // A shim made from the browser has an id of its own, and its requests keep the one of the browser.
        const clone = first.clone();
        assert.notStrictEqual(context.returnCached(clone).id, firstId);

        // A page that the browser opens is a page of that browser.
        await first.site.click('a');
        sent = await request();
        assert.strictEqual(sent.url, fixtureUrl('/opened'));
        assert.strictEqual(sent.browser, firstId);
        await answer(sent);
    });

    it('does not pause requests to other URLs', async () => {
        const { page } = await attached();

        // No peer answers, so this would hang if the request went through the portal.
        await page.goto('data:text/html,<h1>Direct</h1>');
        assert.strictEqual(await page.$eval('h1', (heading) => heading.textContent), 'Direct');
    });

    it('answers requests in any order', async () => {
        const { socket, page, next } = await attached();

        const navigation = page.goto(fixtureUrl('/'));
        const { request: document } = await next();
        await socket.receive(JSON.stringify({ type: 'response', response: {
            psuri: document.psuri,
            type: 'PortalResponse',
            status: 200,
            headers: { 'Content-Type': 'text/html' },
            body: btoa('<p></p>'),
        } }));
        await navigation;

        const texts = page.evaluate(() => Promise.all(
            ['first', 'second'].map((name) => fetch('/' + name).then((response) => response.text())),
        ));
        // The page also asks for its icon, at any time.
        const requests: any[] = [];
        while (requests.length < 2) {
            const { request } = await next();
            if (! request.url.endsWith('/favicon.ico')) {
                requests.push(request);
            }
        }
        for (const request of requests.reverse()) {
            await socket.receive(JSON.stringify({ type: 'response', response: {
                psuri: request.psuri,
                type: 'PortalResponse',
                status: 200,
                headers: { 'Content-Type': 'text/plain' },
                body: btoa(new URL(request.url).pathname),
            } }));
        }

        assert.deepEqual(await texts, ['/first', '/second']);
    });

    it('fails what is pending when the socket closes', async () => {
        const { context, socket, page, next } = await attached();

        const navigation = page.goto(fixtureUrl('/never-answered')).catch((error) => error);
        await next();
        context.detachPortalSocket(socket);

        assert.include((await navigation).message, 'net::ERR_CONNECTION_CLOSED');
        assert.strictEqual(context.portalSocket, undefined);
    });
});
