---
sdks: [java, spring, js, rust, laravel-rust, go, laravel-go]
---

# Portal and detours

Portal intercepts browser requests and sends them to the connected client for handling. Configure matching URLs per context through `supports.portal.urlPrefixes`. Requests that do not match a prefix continue normally.

Portal exists so that the browser sees what the test set up: its mocks and fakes, its database and the user it acts as. It is not a replacement for every server of an application. A service that only pushes updates to the frontend, such as a WebSocket server, stays a service of its own and runs next to the tests as it does in development.

## Context options

| Option | Server default | Behavior |
| --- | --- | --- |
| `portal` | `true` | Enables portal interception for the context. When disabled, no CDP Fetch interception is installed. |
| `detour` | `true` | Allows fallback through `/portal/detour` when a portal request body cannot be read directly, such as an oversized or multipart body. |

Setting `detour` to `false` keeps normal portal handling enabled while preventing the fallback route.

Both options are set when the context is created and cannot be changed afterwards. URL prefix matching applies while portal is enabled.

## Client defaults

<SdkContent sdk="laravel">

The Laravel test case creates contexts with portal and detours disabled. Use `$this->context` to access its context. See [Laravel portal setup](./laravel#portal) for the enabling trait and option overrides.

</SdkContent>

<SdkContent sdk="php">

Standalone contexts enable portal and detours by default. Configure matching prefixes when creating the context:

```php
$context = \Puth\Context::create('http://127.0.0.1:7345', [
    'supports' => ['portal' => ['urlPrefixes' => ['https://app.test/']]],
]);
```

Portal forwards matching requests to the client, so use it only when your client has a request handler configured. A standalone context is not a Laravel application request handler.

</SdkContent>

<SdkContent sdk="java">

A test has portal enabled once it is given a handler, with the URL of the application as its only prefix:

```java
@RegisterExtension
PuthExtension puth = PuthExtension.create()
        .portal("http://app.test", request -> PortalResponse.html("You asked for " + request.path()));
```

The handler is a `PortalHandler`, which turns a `PortalRequest` into a `PortalResponse`; see [Answer requests from the test](./java#answer-requests-from-the-test). Without a handler, a test sets no prefixes and every request loads normally. For a Spring Boot application, `@PuthTest` of the [Spring Boot integration](./spring-boot) brings the handler.

</SdkContent>

<SdkContent sdk="spring">

`@PuthTest` enables portal for its `portal` URL, which is `http://localhost` by default, and answers matching requests with the MockMvc of the test, or sends them to the server that the test started. All other requests load normally. See [Annotate the test](./spring-boot#annotate-the-test) and [Options](./spring-boot#options).

</SdkContent>

<SdkContent sdk="js">

A test has portal enabled once it is given a handler, with the URL of the application as its only prefix:

```ts
test.override({puthOptions: {
    portal: ['http://app.test', request => new Response(`You asked for ${new URL(request.url).pathname}`)],
}});
```

The handler is a fetch handler, a function from a `Request` to a `Response`; see [Answer requests from the test](./js#answer-requests-from-the-test). Without a handler, a test sets no prefixes and every request loads normally.

</SdkContent>

<SdkContent sdk="laravel-rust">

A `#[puth::test]` that takes an `Application` enables portal for the `APP_URL` of the application and answers matching requests with its router, inside the test process. All other requests load normally. See [How a test runs](./laravel-rust#how-a-test-runs).

</SdkContent>

<SdkContent sdk="rust">

A context has portal enabled once it is given a handler, with the URL of the application as its only prefix:

```rust
let context = Context::create("http://127.0.0.1:7345").portal("http://app.test", handler).await;
```

The handler turns each matching `http::Request` into an `http::Response`; see [Answer requests from the test](./rust#answer-requests-from-the-test). Without a handler, a context sets no prefixes and every request loads normally. Requests reach the client over a socket, so they are answered at any time while the test awaits.

</SdkContent>

<SdkContent sdk="laravel-go">

`puthlaravel.NewBrowser(t, client)` enables portal for the `APP_URL` of the application and answers matching requests with the application of the test client, inside the test process. All other requests load normally. See [How a test runs](./laravel-go#how-a-test-runs).

</SdkContent>

<SdkContent sdk="go">

A test has portal enabled once it is given a handler, with the URL of the application as its only prefix:

```go
browser := puth.NewBrowser(t, puth.Portal("http://app.test", handler))
```

The handler is an `http.Handler`; see [Answer requests from the test](./go#answer-requests-from-the-test). Without a handler, a test sets no prefixes and every request loads normally.

</SdkContent>

## When requests are answered

The test process answers a portal request, so it matters what the test is doing when one arrives. With most clients a request is answered while the test is in a call to Puth, and waits otherwise.

<SdkContent sdk="java spring">

Requests reach the Java client over a socket, and the test chooses where they are answered:

| | On the thread of the test (default) | `concurrent()` |
| --- | --- | --- |
| A request is answered | While the test is inside a call on its browser, one at a time. | At any time, each on a thread of its own. |
| What the test and the handler share | Needs no lock, they never run at once. | Has to be safe for threads. |
| What is bound to the thread of the test, like a transaction or a security context | Is the one of the handler too. | Is not the one of the handler. |
| An exception of a handler | Is thrown by the call that it answered. | Fails the request, and the test when it ends. |
| The test sleeps or waits for something else | Nothing is answered until the next call. Use `browser.pause(milliseconds)` to let time pass. | Requests are answered. |

Use `concurrent()` when a page has to be answered while the test is not calling its browser. With `@PuthTest` it is the attribute `concurrent = true`.

</SdkContent>

<SdkContent sdk="js">

Requests reach the JS client over a socket and are answered on the event loop of the test, whenever the test awaits anything, also between calls on the browser. The test and its handlers never run at the same time. Nothing is answered while the test blocks the event loop with synchronous work. A handler that throws fails its request in the browser, and the test when it ends.

</SdkContent>

<SdkContent sdk="rust laravel-rust">

Requests reach the Rust client over a socket and are answered whenever the test awaits, also between calls on the browser.

</SdkContent>

<SdkContent sdk="go laravel-go">

Requests reach the Go client over a socket, and the test chooses where they are answered:

| | On the goroutine of the test (default) | `puth.Concurrent()` |
| --- | --- | --- |
| A request is answered | While the test is inside a call on its browser, one at a time. | At any time, each on a goroutine of its own. |
| What the test and the handler share | Needs no lock, they never run at once. | Needs a lock. |
| `t.Fatal` and mocks that call it, inside a handler | End the test. | Not allowed by Go. |
| A panic of a handler | Is a panic of the test. | Fails the request, and the test with `t.Errorf`. |
| The test sleeps or waits for something else | Nothing is answered until the next call. Use `browser.Pause(milliseconds)` to let time pass. | Requests are answered. |

Use `Concurrent()` when a page has to be answered while the test is not calling its browser, or when a handler holds its request open.

</SdkContent>

## Which browser sent a request

The instance names the browser of every portal request with the id of that browser, also for requests of its tabs and frames. An instance that does so has the `portal-browser-id` capability. A client uses it for what a test sets per browser and the application never sees, like the user a browser acts as.

<SdkContent sdk="rust laravel-rust">

A handler finds the id as the `puth::portal::BrowserId` extension of the request, and it equals `browser.id()`. The Laravel Rust integration keeps the user of `acting_as` by it.

</SdkContent>

<SdkContent sdk="go laravel-go">

`puth.BrowserID(r)` returns the id for a request, and it equals `browser.ID()`. A browser can also have a handler of its own; see [Several browsers](./go#several-browsers). The Laravel Go integration gives every browser a handler of its own, which is how each has its own user.

</SdkContent>

<SdkContent sdk="java spring">

`request.browserId()` returns the id for a `PortalRequest`, and it equals `browser.getId()`. A browser can also have a handler of its own; see [Several browsers](./java#several-browsers).

</SdkContent>

<SdkContent sdk="js">

`browserId(request)` of `@puth/client` returns the id for a request, and it equals the `id` of the browser that the test started. A browser can also have a handler of its own; see [Several browsers](./js#several-browsers).

</SdkContent>

<SdkContent sdk="laravel php">

The PHP client does not read the id yet.

</SdkContent>

## Limits

The client answers a portal request once, with its status, its headers and its whole body. A response cannot be sent in parts, and nothing reaches the page before the response is complete. Requests that rely on an open connection are therefore not supported through portal:

| Request | What happens through portal |
| --- | --- |
| Server-sent events (`EventSource`) and other streamed responses | The page receives nothing while the connection is open. The request fails after `timeouts.portal` milliseconds (120000 by default), and an `EventSource` then connects again. A response that ends earlier arrives in one piece. |
| Long polling | A request that is held longer than `timeouts.portal` fails. Where the client answers one request at a time, as the Laravel integration does and the Java client on the thread of the test, a held request also keeps every other request of the page waiting. |
| WebSockets | Not intercepted. The connection goes to the network and never reaches the test process. |

Two more things follow from the test process answering the requests:

- Requests are answered while the test is in a call to Puth, with the Rust and JS clients whenever the test awaits, and with `Concurrent()` of the Go client and `concurrent()` of the Java client at any time. Otherwise a request that arrives while the test does something else waits until then.
- Request and response bodies are held in memory as a whole. A request body that the browser cannot hand over directly, such as an upload of a file, takes the [detour](#context-options).

### Keep these requests out of portal

Portal matches requests by the start of their URL only, and has no list of exceptions. Keep an endpoint that streams, holds its requests or speaks WebSocket out of the URL prefixes, so that the browser loads it from the network, where something has to serve it:

- Serve it from another origin than the pages of the application, for example another port, as an external service is.
- Or list narrower prefixes that leave its path out, for example `https://app.test/app/` and `https://app.test/build/` instead of `https://app.test/`.

<SdkContent sdk="laravel">

The Laravel test case uses the `APP_URL` of the application as its only prefix. Override `requestInterceptionUrlPrefixes()` in your test case to return narrower ones.

</SdkContent>

<SdkContent sdk="php">

Set the prefixes in `supports.portal.urlPrefixes` when creating the context.

</SdkContent>

<SdkContent sdk="java spring">

The Java client uses the URL of the portal as its only prefix, for a Spring Boot test the `portal` of `@PuthTest`. Serve such an endpoint from another origin.

</SdkContent>

<SdkContent sdk="js">

The JS client uses the URL of the portal as its only prefix. Serve such an endpoint from another origin.

</SdkContent>

<SdkContent sdk="rust laravel-rust">

The Rust client uses the URL of the application as its only prefix, for a Laravel Rust application its `APP_URL`. Serve such an endpoint from another origin.

</SdkContent>

<SdkContent sdk="go laravel-go">

The Go client uses the URL of the application as its only prefix, for a Laravel Go application its `APP_URL`. Serve such an endpoint from another origin.

</SdkContent>
