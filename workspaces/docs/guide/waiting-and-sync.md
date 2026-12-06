---
title: Waiting and sync
description: Timeouts and wait helpers.
sdks: [java, js, rust, go]
---

# Waiting and sync

Wait for a specific result when an interaction starts an asynchronous update. This keeps a test tied to application state instead of a fixed delay:

```php
$browser->press('Save');
$browser->waitForTextIn('#status', 'Saved');
```
```java
browser.press("Save");
browser.waitForTextIn("#status", "Saved");
```
```ts
await browser.press('Save')
    .waitForTextIn('#status', 'Saved');
```
```rust
browser.press("Save").wait_for_text_in("#status", "Saved").await;
```
```go
browser.Press("Save").WaitForTextIn("#status", "Saved")
```

## Automatic waiting

Most waiting happens without asking for it, following the model of [Cypress](https://docs.cypress.io/app/core-concepts/retry-ability).

- **Assertions and waits** run again until they pass or their timeout runs out.
- **Reads** such as `text()` and `attribute()` run again when the page changes under them.
- **Actions** such as `click()` and `type()` wait until their element is visible, enabled, attached, not moving and not covered, and for typing also not readonly. If it never gets there, the error says why, for example `Element [#save] is not actionable: it is covered by <div#modal>`. An action is never repeated once it reached the page, because that could submit a form twice.
- **Page loads** pause calls until the next document loaded, for up to `timeouts.pageLoad` milliseconds (30000 by default).

An action succeeds even if the page closes because of it. Work that could not happen because the page closed fails with `PageClosed`.

A page can announce a navigation just after the action that caused it returned, for example after a submitted form. Before the next call that does not retry on its own, Puth therefore checks with the page once, which takes well under a millisecond, and then pauses for the page load. A navigation that starts later, from a timer or after a request finished, cannot be detected this way. Follow such an action with a wait or an assertion for the next page:

```php
$browser->press('Continue')->assertPathIs('/next')->type('name', 'Puth');
```
```java
browser.press("Continue").assertPathIs("/next").type("name", "Puth");
```
```ts
await browser.press('Continue').assertPathIs('/next').type('name', 'Puth');
```
```rust
browser.press("Continue").assert_path_is("/next").type_("name", "Puth").await;
```
```go
browser.Press("Continue").AssertPathIs("/next").Type("name", "Puth")
```

`timeouts.actionSettle` additionally holds back that call for the given milliseconds after an action, `0` by default. Both timeouts are context options:

```php
$context = \Puth\Context::create('http://127.0.0.1:7345', ['timeouts' => ['actionSettle' => 50]]);
```
```java
@RegisterExtension
PuthExtension puth = PuthExtension.create().context("timeouts", Map.of("actionSettle", 50));
```
```ts
test.override({puthOptions: {context: {timeouts: {actionSettle: 50}}}});
```
```rust
let context = Context::create("http://127.0.0.1:7345").option("timeouts", json!({ "actionSettle": 50 })).await;
```

Pass `force` to `click` to skip the checks, or set the `actionability` Browser option to `false` to skip them for a whole Browser.

## Timeouts

Browser wait timeouts are in milliseconds. The default Browser timeout is 3000 ms.

- `$browser->setTimeout(ms)` sets the base timeout used by wait helpers.
- `$browser->setTimeoutMultiplier(factor)` scales explicit timeouts in helpers that use the Browser timeout resolver. It applies to this Browser instance, not every browser.

<SdkContent sdk="java">

Both can also be set when the browser is started, with `session.browser(new BrowserOptions().timeout(5000).timeoutMultiplier(2))`, and the timeout for every browser of a class with `PuthExtension.create().timeout(5000)`. A timeout of a call is a parameter of one of its overloads, like `browser.waitFor("#done", 10_000)`.

</SdkContent>

<SdkContent sdk="js">

Both can also be set when the browser is started, with `puth.browser({timeout: 5000, timeoutMultiplier: 2})`, and for every browser with `test.override({puthOptions: {browser: {timeout: 5000}}})`. A timeout of a call is one of its optional parameters, like `browser.waitFor('#done', 10_000)`.

</SdkContent>

<SdkContent sdk="rust">

Both can also be set when the browser is started, with `puth::test::browser().timeout(5000).timeout_multiplier(2).await`. A timeout of a call is the last parameter of its `_with` form, like `browser.wait_for_with("#done", Some(10_000))`.

</SdkContent>

<SdkContent sdk="go">

Both can also be set when the browser is started, with `puth.NewBrowser(t, puth.Timeout(5000), puth.TimeoutMultiplier(2))`. A timeout of a call is a parameter of its `With` form, like `browser.WaitForWith("#done", 10_000)`.

</SdkContent>

```php
$browser->setTimeout(5000)->setTimeoutMultiplier(2);
```
```java
browser.setTimeout(5000).setTimeoutMultiplier(2);
```
```ts
await browser.setTimeout(5000).setTimeoutMultiplier(2);
```
```rust
browser.set_timeout(5000).set_timeout_multiplier(2).await;
```
```go
browser.SetTimeout(5000).SetTimeoutMultiplier(2)
```

## Element waits

A hidden element can still exist in the DOM. Use `$browser->waitUntilMissing()` when it only needs to disappear from view; use `$browser->waitForNotPresent()` when it must be removed entirely.

- `$browser->waitFor(selector, timeout?)` waits for visible.
- `$browser->waitUntilMissing(selector, timeout?)` waits for hidden.
- `$browser->waitForNotPresent(selector, options?)` waits until not in DOM.
- `$browser->waitForText(text, timeout?, ignoreCase?)` waits for text anywhere.
- `$browser->waitForTextIn(selector, text, timeout?, ignoreCase?)` waits for text in a selector.
- `$browser->waitUntilMissingText(text, timeout?, ignoreCase?)` waits for text to disappear.
- `$browser->waitUntilMissingTextIn(selector, text, timeout?, ignoreCase?)` waits for text to disappear in a selector.

```php
$browser->waitFor('[puth="toast"]');
$browser->waitUntilMissing('[puth="toast"]');
```
```java
browser.waitFor("[puth=\"toast\"]");
browser.waitUntilMissing("[puth=\"toast\"]");
```
```ts
await browser.waitFor('[puth="toast"]')
    .waitUntilMissing('[puth="toast"]');
```
```rust
browser.wait_for("[puth=\"toast\"]").wait_until_missing("[puth=\"toast\"]").await;
```
```go
browser.WaitFor(`[puth="toast"]`).WaitUntilMissing(`[puth="toast"]`)
```

Use CSS selectors for `$browser->waitFor()` and `$browser->waitUntilMissing()`: these server helpers pass selectors directly to Puppeteer. Unlike `$browser->click()` and `$browser->waitForTextIn()`, they do not expand `@` shortcuts or apply the resolver prefix. Attribute and enabled/disabled waits also need CSS selectors.

## Other waits

- `$browser->waitForLink(text, timeout?)` waits for a displayed link that contains the text.
- `$browser->waitForInput(name, timeout?)` waits for input/select/textarea by name.
- `$browser->waitForLocation(url, timeout?)` waits until the URL matches.
- `$browser->waitForEvent(type, target?, timeout?)` waits for a DOM event.

```php
$browser->waitForLocation('/checkout');
```
```java
browser.waitForLocation("/checkout");
```
```ts
await browser.waitForLocation('/checkout');
```
```rust
browser.wait_for_location("/checkout").await;
```
```go
browser.WaitForLocation("/checkout")
```

## Custom waits

The clients expose the server’s wait helper as `$browser->_waitUntil()`. Use it to pass arguments and explicit Puppeteer options. It waits until the page function returns a truthy value:

```php
$browser->_waitUntil(
    '() => window.__booted === true',
    [],
    'App did not boot in time',
    ['timeout' => 5000],
);
```
```java
browser.waitUntil(
    "() => window.__booted === true",
    new Object[]{},
    "App did not boot in time",
    Map.of("timeout", 5000)
);
```
```ts
await browser.waitUntil(
    '() => window.__booted === true',
    [],
    'App did not boot in time',
    { timeout: 5000 },
);
```
```rust
browser
    .wait_until_with(
        "() => window.__booted === true",
        json!([]),
        Some("App did not boot in time"),
        json!({ "timeout": 5000 }),
    )
    .await;
```
```go
browser.WaitUntilWith(
	"() => window.__booted === true",
	[]any{},
	"App did not boot in time",
	map[string]any{"timeout": 5000},
)
```

<SdkContent sdk="laravel">

Laravel also provides `$browser->waitUntil($script, $seconds, $message)`. Its wrapper signature differs from `$browser->_waitUntil($pageFunction, $args, $message, $options)` above. Use the underscored form when passing explicit Puppeteer options.

</SdkContent>

Other server helpers (see the [Browser reference](/api/browser)):

- `$browser->_waitUntil(pageFunction, args?, message?, options?)`
- `$browser->waitUntilAttribute(selector, attribute, value, message, options?)`
- `$browser->waitUntilEnabled(selector, options?)`
- `$browser->waitUntilDisabled(selector, options?)`
