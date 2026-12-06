---
'@puth/client': minor
---

A test no longer builds its context by hand. `start()` creates the session of a test, `session.browser()` starts browsers at 1280x720 with typed options, and `session.end({failed})` marks the context as failed and destroys it. For Vitest, `@puth/client/vitest` exports a `test` whose `browser` fixture does all of it: `test('loads', async ({browser}) => …)`. The context is named after the test and grouped by its file.

The portal is new: `portal: ['http://app.test', handler]` answers the requests of the browser inside the test with a fetch handler, such as `app.fetch` of Hono, so the application needs no server and shares its state with the test. A path like `visit('/login')` is resolved against that URL.

A call that the instance could not run rejects with a `PuthError` that has its `code`, and both it and `ExpectationFailedError` name the call in `step`. An instance that cannot be reached rejects with an `InstanceUnreachableError` that names its URL instead of `fetch failed`.

Return types of the generated `Browser` that were wrong are fixed: `isPage()` is a `boolean`, `resolveSelectOptions()` a `string[]`, the `resolveFor…` methods return their element, `waitUntil()` and `waitUntilAttribute()` chain, `attribute()` is `any`, since a property can be a boolean or missing, and `value(selector, value)` chains while `value(selector)` is a `string`.
