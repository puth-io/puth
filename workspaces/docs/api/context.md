---
title: Context
description: Context lifecycle and server helpers.
sdks: [java, js, rust, go]
---

# Context

The Context object manages the browser session lifecycle and server-side helpers.

<SdkContent sdk="laravel">

In Laravel tests, access it as `$this->context`.

</SdkContent>

<SdkContent sdk="php">

In standalone PHP, create it with `\Puth\Context::create($serverUrl, $options)`.

</SdkContent>

<SdkContent sdk="java">

`PuthExtension` and `@PuthTest` create a context for each test and end it with the test. A `Context` parameter of the test method gives it to the test, and so does `session.context()` of a [session of your own](/guide/java#other-test-frameworks). Context options are passed with `PuthExtension.create().context(key, value)` or `new SessionOptions().context(key, value)`. `Context.create(serverUrl, options)` creates one without a session, which the test then has to destroy.

</SdkContent>

<SdkContent sdk="js">

The Vitest fixture creates a context for each test and ends it with the test. `(await puth.session()).context` gives it to the test, and so does `session.context` of a [session of your own](/guide/js#other-test-runners). Context options are passed as `context` of `puthOptions` or of `start()`, like `start({context: {frames: true}})`. `await Context.create(serverUrl, options)` creates one without a session, which the test then has to destroy.

</SdkContent>

<SdkContent sdk="rust">

`#[puth::test]` creates a context for each test and ends it with the test. Create one yourself with `Context::create(url).await`, with options set before the `await`. The Rust `Context` is written by hand and has `create_browser()`, `test_failed()`, `destroy()` and `assertion_count()`; see [Without the attribute](/guide/rust#without-the-attribute). The other calls on this page are not available in Rust yet.

</SdkContent>

<SdkContent sdk="go">

The Go client has no `Context`. The first `puth.NewBrowser(t)` of a test creates its context, and a cleanup of the test marks it as failed when the test failed and destroys it; see [Browsers](/guide/go#browsers). The calls on this page are not available in Go yet.

</SdkContent>

## Browser lifecycle

- <SdkCall php="$context-&gt;createBrowserShim(options?, shimOptions?)" laravel="$context-&gt;createBrowserShim(options?, shimOptions?)" rust="context.create_browser_with(options, browser_options)" go="puth.NewBrowser(t, options...)" /> creates a Browser shim around a page in a new browser context. The first argument configures browser creation; the second configures shim options such as timeouts.
- <SdkCall php="$context-&gt;destroy(options?)" laravel="$context-&gt;destroy(options?)" rust="context.destroy()" /> tear down the context (supports delayed destroy).

## Test status

- `$context->testFailed()` mark the test as failed.
- `$context->testSuccess()` mark the test as success.
- `$context->testSucceeded()` alias for success.

## Snapshots

- `$context->getSnapshotsByType(type)` return snapshots for a given type.

## Temporary files

- `$context->saveTemporaryFile(name, content)` uploads **base64-encoded** content to a temporary file on the server and returns its path. The file is removed during context cleanup.

## Portal settings

The `portal` and `detour` options are set when the context is created and cannot be changed afterwards. See [portal and detours](/guide/portal) for the options and each client's defaults.
