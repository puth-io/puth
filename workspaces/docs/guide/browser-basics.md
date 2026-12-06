---
title: Browser basics
description: Navigate pages, inspect the current URL and work with frames.
sdks: [java, js, rust, go]
---

# Browser basics

A Browser wraps a page or an iframe.

<SdkContent sdk="laravel">

Examples run inside a `$this->browse()` callback. Follow [Laravel setup](./laravel) for a complete test.

</SdkContent>

<SdkContent sdk="php">

Create `$context` with `\Puth\Context::create($serverUrl)`, then use `$context->createBrowserShim()` to obtain `$browser`. See [Getting started](./getting-started#connect-a-client) for a complete example.

</SdkContent>

<SdkContent sdk="java">

Examples use the `Browser` parameter of a test with `PuthExtension`, or with `@PuthTest` in a Spring Boot test. Every call runs when it is called and returns the browser, like `browser.visit(url).assertSee("Welcome")`. See [Java client](./java) for optional parameters and failures.

</SdkContent>

<SdkContent sdk="js">

Examples use the `browser` fixture of `test` from `@puth/client/vitest`. Every call returns a promise. Calls that return the browser chain under one `await`, like `await browser.visit(url).assertSee('Welcome')`. See [JS client](./js) for chains, optional parameters and failures.

</SdkContent>

<SdkContent sdk="rust">

Examples use the `browser` argument of a `#[puth::test]`. Calls build a chain that runs once it is awaited, like `browser.visit(url).assert_see("Welcome").await`. See [Rust client](./rust) for chains, method names and optional parameters.

</SdkContent>

<SdkContent sdk="go">

Examples use a `browser` from `puth.NewBrowser(t)`. Every call runs when it is called and returns the browser, like `browser.Visit(url).AssertSee("Welcome")`. See [Go client](./go) for method names, optional parameters and failures.

</SdkContent>

## Navigate a page

```php
$browser->visit('https://app.test');
$browser->clickLink('Settings');
$browser->waitForLocation('/settings');
$browser->assertTitleContains('Settings');
```
```java
browser.visit("https://app.test");
browser.clickLink("Settings");
browser.waitForLocation("/settings");
browser.assertTitleContains("Settings");
```
```ts
await browser.visit('https://app.test')
    .clickLink('Settings')
    .waitForLocation('/settings')
    .assertTitleContains('Settings');
```
```rust
browser
    .visit("https://app.test")
    .click_link("Settings")
    .wait_for_location("/settings")
    .assert_title_contains("Settings")
    .await;
```
```go
browser.
	Visit("https://app.test").
	ClickLink("Settings").
	WaitForLocation("/settings").
	AssertTitleContains("Settings")
```

`$browser->refresh()` reloads the current page. `$browser->back()` and `$browser->forward()` navigate its history. Use `$browser->blank()` to load `about:blank`, or `$browser->setContent(html)` to replace the current document with HTML supplied by your test.

For application pages that update asynchronously, wait for the expected [URL, element or text](./waiting-and-sync) before continuing.

## Inspect the URL and page

Read the current address when your test needs to use it, such as checking a redirect destination or extracting a path:

| Method | Result for `https://app.test:8443/orders?status=open` |
| --- | --- |
| `$browser->url()` | `https://app.test:8443/orders?status=open` |
| `$browser->scheme()` | `https` |
| `$browser->host()` | `app.test` |
| `$browser->path()` | `/orders` |
| `$browser->port()` | `8443` |

For ordinary HTTP and HTTPS URLs without an explicit port, `$browser->port()` returns `80` or `443`. `$browser->title()` reads the document title and `$browser->content()` returns its HTML.

When you only need to check navigation, use an [assertion](./assertions) such as `$browser->assertPathIs('/orders')` instead of reading and comparing the path yourself.

## Set the viewport

Choose a viewport size to exercise responsive layouts:

```php
$browser->resize(390, 844);
$browser->visit('https://app.test');
$browser->assertVisible('#mobile-menu');
```
```java
browser.resize(390, 844);
browser.visit("https://app.test");
browser.assertVisible("#mobile-menu");
```
```ts
await browser.resize(390, 844)
    .visit('https://app.test')
    .assertVisible('#mobile-menu');
```
```rust
browser.resize(390, 844).visit("https://app.test").assert_visible("#mobile-menu").await;
```
```go
browser.Resize(390, 844).Visit("https://app.test").AssertVisible("#mobile-menu")
```

`$browser->viewport()` reads the current viewport. `$browser->maximize()`, `$browser->bounds()`, `$browser->setBounds()` and `$browser->move()` control the browser window. These helpers operate on pages, not iframe-scoped browsers.

## Work inside an iframe

<SdkContent sdk="laravel">

`$browser->withinFrame()` runs a callback scoped to an iframe, then lets you continue on the outer page:

```php
$browser->withinFrame('#checkout-frame', function ($frame) {
    $frame->click('#pay');
});
$browser->assertSee('Order');
```

</SdkContent>

<SdkContent sdk="php">

`$browser->_withinIframe()` returns a separate Browser wrapper scoped to the iframe. Keep the outer Browser to continue on the page:

```php
$frame = $browser->_withinIframe('#checkout-frame');
$frame->click('#pay');
$browser->assertSee('Order');
```

</SdkContent>

<SdkContent sdk="java">

`browser.withinIframe()` returns a separate Browser scoped to the iframe. Keep the outer Browser to continue on the page:

```java
Browser frame = browser.withinIframe("#checkout-frame");
frame.click("#pay");
browser.assertSee("Order");
```

</SdkContent>

<SdkContent sdk="js">

`browser.withinIframe()` returns a separate Browser scoped to the iframe. Keep the outer Browser to continue on the page:

```ts
const frame = await browser.withinIframe('#checkout-frame');
await frame.click('#pay');
await browser.assertSee('Order');
```

</SdkContent>

<SdkContent sdk="rust">

`browser.within_iframe()` returns a separate Browser scoped to the iframe. Keep the outer Browser to continue on the page:

```rust
let frame = browser.within_iframe("#checkout-frame").await;
frame.click("#pay").await;
browser.assert_see("Order").await;
```

</SdkContent>

<SdkContent sdk="go">

`browser.WithinIframe()` returns a separate Browser scoped to the iframe. Keep the outer Browser to continue on the page:

```go
frame := browser.WithinIframe("#checkout-frame")
frame.Click("#pay")
browser.AssertSee("Order")
```

</SdkContent>

## Evaluate JavaScript

Use `$browser->evaluate()` to read state that is not exposed through an existing helper. Code runs in the browser page:

```php
$count = $browser->evaluate('document.querySelectorAll(".item").length');
```
```java
var count = browser.evaluate("document.querySelectorAll(\".item\").length");
```
```ts
const count = await browser.evaluate('document.querySelectorAll(".item").length');
```
```rust
let count = browser.evaluate("document.querySelectorAll(\".item\").length").await;
```
```go
count := browser.Evaluate(`document.querySelectorAll(".item").length`)
```

The source of a function is called with the arguments, like in Puppeteer:

```php
$sum = $browser->evaluate('(a, b) => a + b', [1, 2]);
```
```java
var sum = browser.evaluate("(a, b) => a + b", new Object[]{1, 2});
```
```ts
const sum = await browser.evaluate('(a, b) => a + b', [1, 2]);
```
```rust
let sum = browser.evaluate_with("(a, b) => a + b", [1, 2]).await;
```
```go
sum := browser.EvaluateWith("(a, b) => a + b", []int{1, 2})
```

## Browser lifecycle

<SdkContent sdk="laravel">

Laravel's test case creates browsers for `$this->browse()` callbacks and destroys the test context during teardown.

</SdkContent>

<SdkContent sdk="php">

Call `$browser->quit()` to close its browser context. When finished with the Puth test context, call `$context->destroy()` to release remaining resources. Use a `finally` block so cleanup runs after failures too.

</SdkContent>

<SdkContent sdk="java">

`PuthExtension` closes the browsers of a test and ends their context when the test ends, also when it failed. There is nothing to call. With a [session of your own](./java#other-test-frameworks), call `session.end(failed)`.

</SdkContent>

<SdkContent sdk="js">

The Vitest fixture closes the browsers of a test and ends their context when the test ends, also when it failed. There is nothing to call. With a [session of your own](./js#other-test-runners), call `await session.end({failed})`.

</SdkContent>

<SdkContent sdk="rust">

`#[puth::test]` closes the browsers of a test and ends their context when the test returned or panicked. With a [context of your own](./rust#without-the-attribute), call `context.destroy().await`.

</SdkContent>

<SdkContent sdk="go">

The browsers of a test are closed and their context ends when the test ends, also when it failed. There is nothing to call.

</SdkContent>

<SdkCall php="$browser-&gt;clone(site?, options?)" laravel="$browser-&gt;clone(site?, options?)" rust="browser.clone_browser()" go="browser.Clone()" /> creates another wrapper around the same page or a supplied page/frame. It copies timeout settings; it does not open a new page or copy custom resolver settings.
