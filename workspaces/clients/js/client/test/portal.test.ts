import {assert, describe, expect, it} from 'vitest';
import {browserId, type PortalHandler, type Session, start} from '../src';

// No server listens here: the test answers what the browser asks of it.
const app = 'http://app.test';

// An application that keeps a name in a cookie, counts its ticks and says who asked.
function application() {
    const state = {ticks: 0, waiting: 0, aborted: 0, hook: () => {}};

    const handler: PortalHandler = async (request) => {
        const url = new URL(request.url);
        const html = (body: string) => new Response(body, {headers: {'Content-Type': 'text/html'}});

        if (request.method === 'POST' && url.pathname === '/name') {
            const name = new URLSearchParams(await request.text()).get('name');
            const headers = new Headers({Location: '/'});
            headers.append('Set-Cookie', `name=${name}; Path=/`);
            headers.append('Set-Cookie', 'saved=yes; Path=/');

            return new Response(null, {status: 303, headers});
        }
        if (url.pathname === '/tick') {
            return new Response(String(++state.ticks));
        }
        if (url.pathname === '/hook') {
            state.hook();

            return new Response('The hook returned');
        }
        if (url.pathname === '/never') {
            state.waiting++;
            return new Promise((_, reject) => request.signal.addEventListener('abort', () => {
                state.aborted++;
                reject(request.signal.reason);
            }));
        }
        if (url.pathname === '/bytes') {
            return new Response(new Uint8Array(await request.arrayBuffer()).reverse());
        }
        if (url.pathname === '/polling') {
            return html(`<p id="ticks">none</p><script>
                setInterval(() => fetch('/tick').then(
                    async (response) => document.getElementById('ticks').textContent = 'ticks ' + await response.text(),
                    () => document.getElementById('ticks').textContent = 'failed',
                ), 50)
            </script>`);
        }

        const name = /(?:^|; )name=([^;]*)/.exec(request.headers.get('cookie') ?? '')?.[1] ?? 'nobody';

        return html(`<p>Hello ${name}</p><p>Host ${request.headers.get('host') ?? url.host}</p><p>Path ${url.pathname}${url.search}</p>
            <p>Browser ${browserId(request)}</p>
            <form method="post" action="/name"><input name="name"><button>Save</button></form>`);
    };

    return {state, handler};
}

async function during(options: Parameters<typeof start>[0], run: (session: Session) => Promise<void>) {
    const session = await start(options);
    try {
        await run(session);
    } finally {
        await session.end();
    }
}

describe('Portal', () => {
    it('answers the browser inside the test', () => during({portal: [app, application().handler]}, async (session) => {
        const browser = await session.browser();

        await browser.visit('/hello?from=test')
            .assertSee('Host app.test')
            .assertSee('Path /hello?from=test')
            .assertSee(`Browser ${browser.id}`)
            // A form with a body, a redirect and two cookies of one response.
            .type('name', 'Taylor')
            .press('Save')
            .assertSee('Hello Taylor')
            .assertCookieValue('saved', 'yes');
    }));

    it('gives every browser its own cookies', () => during({portal: [app, application().handler]}, async (session) => {
        const first = await session.browser();
        const second = await session.browser();

        await first.visit('/').type('name', 'Taylor').press('Save').assertSee('Hello Taylor');
        await second.visit('/').assertSee('Hello nobody').assertSee(`Browser ${second.id}`);
    }));

    it('answers every browser with its own handler', () => during({portal: [app, () => new Response('First')]}, async (session) => {
        const first = await session.browser();
        const second = await session.browser({portal: () => new Response('Second')});

        await first.visit('/').assertSee('First');
        await second.visit('/').assertSee('Second');
        // A page of a browser is answered like the browser.
        await first.clone().visit('/again').assertSee('First');
    }));

    it('answers while the test awaits anything', () => during({portal: [app, application().handler]}, async (session) => {
        const {state, handler} = application();
        const browser = await session.browser({portal: handler});

        await browser.visit('/polling');
        const before = state.ticks;
        await new Promise(resolve => setTimeout(resolve, 500));

        assert.isAbove(state.ticks, before);
        await browser.waitForText('ticks');
    }));

    it('passes bodies as bytes in both directions', () => during({portal: [app, application().handler]}, async (session) => {
        const browser = await session.browser().visit('/');

        const reversed = await browser.evaluate(`fetch('/bytes', {method: 'POST', body: new Uint8Array([0, 255, 128, 10])})
            .then(response => response.arrayBuffer())
            .then(buffer => [...new Uint8Array(buffer)])`);

        assert.deepEqual(reversed, [10, 128, 255, 0]);
    }));

    it('fails the request of a handler that throws, and the end of the session', async () => {
        const {state, handler} = application();
        state.hook = () => {
            throw new Error('unexpected call to the mock');
        };
        const session = await start({portal: [app, handler]});

        const browser = await session.browser().visit('/');
        assert.strictEqual(await browser.evaluate(`fetch('/hook').then(() => 'answered', () => 'failed')`), 'failed');

        await expect(session.end()).rejects.toThrow('unexpected call to the mock');
    });

    it('aborts what is still asked when the session ends', async () => {
        const {state, handler} = application();
        const session = await start({portal: [app, handler]});

        const browser = await session.browser().visit('/');
        await browser.evaluate(`void fetch('/never')`);
        // The request reaches the handler some time after the call that sent it returned.
        await expect.poll(() => state.waiting, {timeout: 5000}).toBe(1);
        assert.strictEqual(state.aborted, 0);

        await session.end();
        assert.strictEqual(state.aborted, 1);
    });

    it('leaves other URLs to the network', () => during({portal: [app, application().handler]}, async (session) => {
        const browser = await session.browser().visit('/');

        assert.strictEqual(await browser.evaluate(`fetch('http://127.0.0.1:1/').then(() => 'answered', () => 'failed')`), 'failed');
        assert.strictEqual(session.portalUrl, app);
    }));
});
