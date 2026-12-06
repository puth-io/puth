# JavaScript example

A small application without a framework, tested in a browser with the [Puth client for JavaScript](../../client) and
[Vitest](https://vitest.dev). It is the example for the client and the test suite of its browser methods.

The application is one fetch handler, `createApp().fetch` in [`src/app.ts`](src/app.ts). It answers the browser inside
each test, so the tests need a Puth instance but no server for the application. A test gets an application and a
browser of its own from the fixtures of [`test/support.ts`](test/support.ts):

```ts
import {test} from './support';

test('the browser sees what the test wrote', async ({app, browser}) => {
    app.notes.push({author: 'the test', body: 'Written without a browser'});

    await browser.visit('/notes').assertSee('Written without a browser');
});
```

## Tests

| File | Covers |
| --- | --- |
| `test/app.test.ts` | The test and its browsers sharing the state of the application, and browsers with cookies of their own |
| `test/shim_*.test.ts` | Every browser method, once passing and once failing |
| `test/shim_coverage.test.ts` | That no browser method is left out |

The pages under `pages/shim` are what the tests of the browser methods run against. They load Vue from the `vue`
package, in its build for development: Puth's Vue assertions read the component of an element, which the production
build does not attach.

## Running

From the root of the repository, with a Puth instance and the built client:

```bash
docker compose up --build --wait puth
npm install
npm -w @puth/client run build
npm -w @puth/example-js run test
```

The instance is the one of `PUTH_INSTANCE_URL`, or http://127.0.0.1:7345.
