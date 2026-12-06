---
title: JS client
description: Write browser tests in JavaScript and TypeScript with @puth/client and its Vitest fixture.
---

# JS client

::: warning Beta
The JS client is tested in CI, but its API may still change.
:::

The `@puth/client` package drives a browser from a test in JavaScript or TypeScript. Its `Browser` methods are generated from the server source, like those of the other clients. `@puth/client/vitest` exports a `test` whose `browser` is started for the test and ends with it, and `start()` does the same for [other test runners](#other-test-runners). The package has no dependencies.

<div class="steps">

## Install the package

```sh
npm install --save-dev @puth/client
```

The package needs Node 22 or newer. The Vitest fixture needs Vitest 5.

## Start the server

Run a Puth server as described in [Getting started](./getting-started#start-the-server). Tests connect to `http://127.0.0.1:7345`; set `PUTH_INSTANCE_URL` to use another instance.

## Write a test

```ts
import {test} from '@puth/client/vitest';

test('the page loads', async ({browser}) => {
    await browser.visit('https://playground.puth.dev').assertSee('Puth');
});
```

## Run your tests

```sh
npx vitest run
```

Open the Puth GUI to follow each test while it runs. Tests are listed by their name, with the names of their `describe` blocks before it, and grouped by their file.

</div>

## Browsers

`test` of `@puth/client/vitest` is the `test` of Vitest with two more fixtures. `browser` is a browser that is started for the test and closed when it ends. `puth` starts further browsers, each with a session of its own in Chrome:

```ts
import {test} from '@puth/client/vitest';

test('two visitors', async ({browser, puth}) => {
    const second = await puth.browser();

    await browser.visit('https://example.com').assertTitle('Example Domain');
    await second.visit('https://example.com/missing').assertDontSee('Example Domain');
});
```

All browsers of a test belong to one context on the instance, so the GUI shows them as one test. A test that failed is marked as failed on the instance. A test that uses neither fixture never reaches the instance.

`puth.browser` takes options:

```ts
const phone = await puth.browser({viewport: [390, 844], timeout: 2000});
```

| Option | Default | Sets |
| --- | --- | --- |
| `viewport: [width, height]` | 1280x720 | The size of the page in pixels. |
| `headless` | `true` | Whether the browser runs without a window. |
| `timeout` | 3000 | How long a call waits for what it needs, like an element or a text, in milliseconds. |
| `timeoutMultiplier` | 1 | What a timeout passed to a call is multiplied with; 1000 makes those timeouts seconds. |
| `resolverPrefix` | `body` | The selector that every [resolved selector](./selectors-and-resolvers) is searched in. |
| `fitOnFailure` | `true` | Whether the window grows to the page before the screenshot of a failed test. |
| `actionability` | `true` | Whether [actions wait](./waiting-and-sync#automatic-waiting) until their element can be used. |
| `portal` | | The [handler](#several-browsers) that answers this browser instead of the one of the test. |
| `launch` | | Further launch options of the browser, as Puppeteer names them. |
| `shim` | | Further options of the returned `Browser`, as the server names them. |

### Options for every browser of a test

The fixture `puthOptions` holds the options of the test. `test.override` sets it for a file or a `describe`. The options under `browser` are those of every browser, also of the `browser` fixture:

```ts
test.override({puthOptions: {browser: {timeout: 5000}}});
```

| Option | Default | Sets |
| --- | --- | --- |
| `instance` | `PUTH_INSTANCE_URL` | The Puth instance of the test. |
| `name` | The name of the test | The name that the GUI shows. |
| `group` | The file of the test | What the GUI groups the test by. |
| `snapshot` | `true` | Whether the instance [records](#recording) the test. |
| `portal: [url, handler]` | | The application that [answers the browsers](#answer-requests-from-the-test) of the test. |
| `context` | | Further [context options](/api/context), as the server names them, like `frames` and `timeouts`. |
| `browser` | | The options that every browser of the test starts with. |

`puthOptions` is a fixture, so a `test.extend` of your own can also build it from other fixtures; the [example application](#example-application) does so.

## Chains

Methods are named like those of the other clients. Every call returns a promise. Calls that return the browser can be chained under one `await`: they run one after another and stop at the first that fails. A method that returns a value ends the chain with that value:

```ts
await browser
    .visit('https://app.test/login')
    .type('email', 'ada@example.com')
    .type('password', 'secret')
    .press('Log in')
    .assertPathIs('/dashboard');

const heading = await browser.text('h1');
```

## Optional parameters

Optional parameters have defaults and can be left out. Signatures in this documentation mark them with `?`. To pass one that comes after another, pass the default of those before it; a timeout or a selector that should keep its default is `null`:

```ts
await browser.waitFor('.result');
await browser.waitFor('.result', 10_000);

await browser.assertSee('welcome', true); // ignores case
await browser.waitForText('welcome', null, true);
await browser.click('#save', {force: true});
```

## Failures

An assertion that does not hold rejects with an `ExpectationFailedError`, which has `expected` and `actual` where the instance sent them. A call that the instance could not run, for example because an element was not found, rejects with a `PuthError`, which has the `code` of the instance if there is one. Both name the call in `step`, like `assertSee("Welcome", false)`.

A test that does not catch them fails, as with any rejected promise. Handle the rejection for steps that may fail:

```ts
const banner = await browser.waitFor('.cookie-banner', 500).then(() => true, () => false);
if (banner) {
    await browser.press('Accept');
}
```

```ts
import {ExpectationFailedError} from '@puth/client';

try {
    await browser.assertSee('Welcome');
} catch (error) {
    if (error instanceof ExpectationFailedError) {
        console.log(error.step, error.expected, error.actual);
    }
}
```

## Recording

The GUI and [snapshots](./ci-cd) show what a context recorded: its commands, the DOM of its pages, console output and requests. The JS client turns recording on for every test. `snapshot: false` in `puthOptions` turns it off, unless the server runs in debug mode, which records everything.

## Answer requests from the test

[Portal](./portal) lets the test process answer the requests of the browser, so an application needs no server of its own and shares its state with the test. The `portal` option takes the URL of the application and a fetch handler, a function from a `Request` to a `Response` or a promise of one:

```ts
import {test} from '@puth/client/vitest';

test.override({puthOptions: {
    portal: ['http://app.test', request => new Response(`You asked for ${new URL(request.url).pathname}`)],
}});

test('the application answers', async ({browser}) => {
    await browser.visit('/hello').assertSee('You asked for /hello');
});
```

`app.fetch` of Hono and of other frameworks that follow the fetch standard is such a handler. Paths like `/hello` are resolved against the URL of the portal. Requests to other URLs load normally. The handler answers each request with one whole response; see the [limits of portal](./portal#limits). The instance needs the `portal-socket` and `portal-browser-id` capabilities, which a current server has. The portal needs the global `WebSocket` of Node 22.

### On the event loop of the test

A handler runs on the event loop of the test. So the test and its handlers never run at the same time, and what they share needs no lock: a mock, a fake, the state of the application.

A handler may run whenever the test awaits anything, not only a call on its browser. A page that polls is answered while the test awaits a timer. Nothing is answered while the test blocks the event loop with synchronous work.

A handler that throws, or that returns something else than a `Response`, fails its request in the browser. The error is kept and fails the test when it ends, unless the test failed already, so a test does not pass over it.

The `signal` of a request aborts when the browser gave up on it and when the test ends. A handler that holds its request open should listen to it.

### Several browsers

Every browser of a test has the same portal URL and cookies of its own. The handler may differ per browser:

```ts
test.override({puthOptions: {portal: ['http://app.test', guest]}});

test('an admin and a visitor', async ({browser, puth}) => {
    const admin = await puth.browser({portal: asAdmin});
});
```

One handler can also tell the browsers apart: `browserId(request)` of `@puth/client` returns the id of the browser that sent a request, also for its tabs and frames. It equals the `id` of the browser that the test started.

## Other test runners

The fixture is built on a session, which any runner can use. `start()` takes the options of [`puthOptions`](#options-for-every-browser-of-a-test):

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

| Call | Does |
| --- | --- |
| `start(options)` | Creates the context of the test on the instance. |
| `session.browser(options)` | Starts a browser, with the options of [Browsers](#browsers). |
| `session.context` | The [Context](/api/context) of the test, for what a browser does not have, like `handoff(browser)` and `enableFrames()`. |
| `session.end({failed})` | Marks the test as failed if `failed` is set, closes its browsers and ends its recording. It throws the first error of a portal handler, unless `failed` is set. Ending twice does nothing. |

With the Vitest fixture, `await puth.session()` returns the session of the test.

`Context.create(url, options)` and `context.createBrowserShim()` still exist below the session. A context that is created this way has no name, no default viewport and no portal, and the test has to destroy it.

## Example application

`workspaces/clients/js/workspaces/app` in the Puth repository is a small application behind the portal, without a framework, with tests that call every method of the browser. Use it as a starting point or to check your setup.
