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
        assert.strictEqual(context.callStacks.get(page)!.portal.queue.backlog.length, 0);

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
        const requests = [(await next()).request, (await next()).request];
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
