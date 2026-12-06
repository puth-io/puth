# @puth/client

## 0.4.0

### Minor Changes

- b87b041: A test no longer builds its context by hand. `start()` creates the session of a test, `session.browser()` starts browsers at 1280x720 with typed options, and `session.end({failed})` marks the context as failed and destroys it. For Vitest, `@puth/client/vitest` exports a `test` whose `browser` fixture does all of it: `test('loads', async ({browser}) => …)`. The context is named after the test and grouped by its file.
  
  The portal is new: `portal: ['http://app.test', handler]` answers the requests of the browser inside the test with a fetch handler, such as `app.fetch` of Hono, so the application needs no server and shares its state with the test. A path like `visit('/login')` is resolved against that URL.
  
  A call that the instance could not run rejects with a `PuthError` that has its `code`, and both it and `ExpectationFailedError` name the call in `step`. An instance that cannot be reached rejects with an `InstanceUnreachableError` that names its URL instead of `fetch failed`.
  
  Return types of the generated `Browser` that were wrong are fixed: `isPage()` is a `boolean`, `resolveSelectOptions()` a `string[]`, the `resolveFor…` methods return their element, `waitUntil()` and `waitUntilAttribute()` chain, `attribute()` is `any`, since a property can be a boolean or missing, and `value(selector, value)` chains while `value(selector)` is a `string`.

### Patch Changes

- e8b83f2: The parameter of `waitForLocation` is named `url` instead of `selector`, and the one of `assertPathIs` and `assertPathIsNot` is `path` instead of `scheme`. Only a call with named arguments notices. The internal `_assertLocationProperty` and `_assertQueryStringParameter` return nothing, as their signatures say, instead of a handle of the page.

## 0.3.1

### Patch Changes

- b89a621: The clients are licensed under MIT, so they can be added to a project like any other test dependency. The server, the GUI, the core and the MCP server state the licence they already had, FSL-1.1-MIT, in their package and ship its text.

## 0.3.0

### Minor Changes

- 78ecfc2: Recorded frames are off by default, since the GUI shows the recorded DOM. Turn them on with the context option `frames`, with `Context.enableFrames()` and `disableFrames()` while a test runs, or in Laravel with the `PuthEnableFrames` trait. MCP sessions keep recording them, and `puth_context` takes the last address from the recorded navigations. Frames are stored as Chrome sends them and the GUI crops them to the viewport, so Puth no longer depends on `sharp`.

## 0.2.0

### Minor Changes

- 7436000: - `evaluate()` calls the source of a function with its arguments, like Puppeteer: `evaluate('(a, b) => a + b', [1, 2])` returns `3`. Other sources stay expressions.
  - The new `pause(milliseconds)` waits on the server, so the portal keeps answering requests of the page meanwhile. In PHP it is `_pause()`; Laravel's `pause()`, and therefore `waitUsing()`, use it instead of `usleep()`.
  - A selector that starts with the resolver prefix is no longer prefixed again, so `text('body')` no longer looks for `body body`.
  - `clickAtXPath()` accepts parenthesised expressions such as `(//button)[last()]`.
  - Binary results such as screenshots are sent as `application/octet-stream`, so the PHP and Java clients save PNG bytes instead of `GenericObject(…)`, and the JS client returns a `Uint8Array` instead of failing to parse JSON.

## 0.1.1

### Patch Changes

- d47a549: Publish the package with its build. Version 0.1.0 contained only `package.json` and the licence, so it could not be imported.

## 0.1.0

### Minor Changes

- cf13b4d: Add `assertTextIs()`, which passes only when an element contains exactly the given text, ignoring surrounding and repeated whitespace. `assertSeeIn()` keeps checking that the text is contained.
- 8903ec4: Chain Browser calls under one `await`, like `await browser.visit(url).type('email', 'ada@example.com').assertSee('Welcome')`. The calls run in order and stop at the first failure, and a call that returns a value ends the chain. `Context.create()` chains too, so `await Context.create(url).createBrowserShim()` returns a Browser.
- 1fc99c3: Add generated, typed `Context` and `Browser` classes, like the PHP and Java clients have. Use `Context.create(client, options)` to get started. The existing dynamic API keeps working.

### Patch Changes

- 33dc85c: Reject calls whose expectation failed with an `ExpectationFailedError`. Failed Browser assertions used to look like successful calls.
- e0c9813: Add `GET /health` and `GET /context/:id/snapshot`, and answer calls on unknown or destroyed contexts with a structured `ContextNotFound` error. Add `Browser.openPages()` and `Browser.onPage(index)`. The `track: ['network']` context option records network summaries without a debug server, and uncaught page errors are now recorded as console errors. Client request errors no longer go to stdout.
- e6f04bb: Create contexts with a `create` factory in every client: `await Context.create('http://127.0.0.1:7345')` in TypeScript, `Context::create($url, $options)` in PHP and `Context.create(url, options)` in Java. The TypeScript factory now also takes the URL of a Puth instance instead of a `RemotePuthClient`, and the options are optional everywhere. The PHP and Java constructors keep working.
- e9aa8d8: Add `Context.handoff()` and `$browser->handoff()` in Laravel. A test can set up what it needs, then hand its browser to another client while it keeps answering portal requests, and continues once the browser is released. `GET /contexts` lists what an instance knows about, and `GET /context/:id/snapshot` now also serves finished contexts. Failed requests record why they failed.

## 0.0.2

### Patch Changes

- e87f57e: Add an awaitable remote property deletion helper and make remote property mutations deterministic.
- b97ad4f: Fix the `--disable-cors` option so Docker's default configuration permits GUI WebSocket connections. Log CORS allowlisted origins on startup when CORS is enabled. Fix portal and JavaScript client URL construction so HTTP URLs retain their protocol separator. Make `clickLink` select links by visible text.

## 0.0.1

### Patch Changes

- c26b29f: Publish the current client build for runtime compatibility.
