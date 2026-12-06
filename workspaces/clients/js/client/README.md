# Puth JS client

Browser tests for JavaScript and TypeScript with [Puth](https://puth.io). The tests drive a real Chrome through a Puth
instance, and every test is recorded with its commands, snapshots and network requests for the Puth GUI.

```ts
import {test} from '@puth/client/vitest';

test('the page loads', async ({browser}) => {
    await browser.visit('https://example.com').assertSee('Example Domain');
});
```

## Installation

```bash
npm install --save-dev @puth/client
```

The package needs Node 22 or newer and has no dependencies. The Vitest fixture needs Vitest 5.

The tests need a running Puth instance. Start one with Docker or npm:

```bash
docker run -it --rm -p 127.0.0.1:7345:7345 ghcr.io/puth-io/puth
```

```bash
npm install --global puth
puth start
```

Tests connect to `http://127.0.0.1:7345`. Set `PUTH_INSTANCE_URL` to use another instance.

## Writing tests

`test` of `@puth/client/vitest` is the `test` of Vitest with two more fixtures. `browser` is a browser that is started
for the test and closed when it ends. `puth` starts further browsers, which take options:

```ts
import {test} from '@puth/client/vitest';

test('two visitors', async ({browser, puth}) => {
    const phone = await puth.browser({viewport: [390, 844], timeout: 2000});

    await browser.visit('https://example.com').assertTitle('Example Domain');
    await phone.visit('https://example.com/missing').assertDontSee('Example Domain');
});
```

The test is named and grouped by its file on the instance, and a test that failed is marked as failed there. A test that
uses neither fixture never reaches the instance. Browsers default to a viewport of 1280x720. Timeouts are in
milliseconds.

`test.override` sets the options for a file or a `describe`. The options under `browser` are those of every browser:

```ts
test.override({puthOptions: {browser: {timeout: 1000}}});
```

### Chains

Every call returns a promise. Calls that return the browser can be chained under one `await`: they run one after
another and stop at the first that fails. A method that returns a value ends the chain with that value.

```ts
await browser
    .visit('https://example.com/login')
    .type('email', 'ada@example.com')
    .type('password', 'secret')
    .press('Log in')
    .assertPathIs('/dashboard');

const heading = await browser.text('h1');
```

### Failures

An assertion that does not hold rejects with an `ExpectationFailedError`, which has `expected` and `actual` where the
instance sent them. A call that the instance could not run rejects with a `PuthError`. Both name the call in `step`.

```ts
const banner = await browser.waitFor('.cookie-banner', 500).then(() => true, () => false);
```

## Answering requests from the test

The portal answers the requests of the browser from the test process, so an application needs no server and shares its
state with the test. It takes the URL of the application and a fetch handler, a function from a `Request` to a
`Response`:

```ts
test.override({puthOptions: {
    portal: ['http://app.test', request => new Response(`You asked for ${new URL(request.url).pathname}`)],
}});

test('hello', async ({browser}) => {
    await browser.visit('/hello').assertSee('You asked for /hello');
});
```

`app.fetch` of Hono and of other frameworks that follow the fetch standard is such a handler. A path like `/hello` is
resolved against the URL of the portal. Every browser has its own cookies, `browserId(request)` is the `browser.id` of the browser that
sent a request, and `puth.browser({portal: handler})` gives one browser a handler of its own.

A handler that throws fails its request in the browser and the test when it ends. The `signal` of a request aborts when
the browser gave up on it.

## Other test runners

The fixture is built on a session, which any runner can use:

```ts
import {start} from '@puth/client';

const session = await start({name: 'the page loads', group: 'pages'});
try {
    const browser = await session.browser();
    await browser.visit('https://example.com').assertSee('Example Domain');
    await session.end();
} catch (error) {
    await session.end({failed: true});
    throw error;
}
```

`session.context` is the context of the test on the instance, for calls like `handoff(browser)`.

## Example

[`workspaces/app`](../workspaces/app) is a small application behind the portal, with tests that call every method of
the browser.

## Development

`src/generated` is written by `node bin/codegen-clients.js` from the server source; don't edit it by hand. The tests need
a Puth instance:

```bash
npm -w @puth/client run test
```

## License

MIT
