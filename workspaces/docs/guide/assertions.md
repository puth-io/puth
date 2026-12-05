---
title: Assertions
description: Check navigation, page content, form state and element visibility.
sdks: [java, js, rust, go]
---

# Assertions

Assertions check browser state and fail the test when the result differs from what you expect. The server supplies assertion helpers through every client. Assertion failures are reported as exceptions to the test process.

<SdkContent sdk="rust">

In Rust, awaiting a chain panics when an assertion fails, which fails the test. See [Failures](./rust#failures) to get a `Result` instead.

</SdkContent>

<SdkContent sdk="go">

In Go, an assertion that fails ends the test with `t.Fatal`. See [Failures](./go#failures) to get an `error` instead.

</SdkContent>

<SdkContent sdk="php">

The PHP client currently expects a bound Laravel test case when processing assertion metadata. The signatures below describe its generated API, but standalone tests should check returned values in PHP until that client limitation is resolved. See [standalone setup](./getting-started#connect-a-client).

</SdkContent>

## Check navigation

```php
$browser->visit('https://app.test/settings');
$browser->assertTitleContains('Settings');
$browser->assertPathIs('/settings');
```
```java
browser.visit("https://app.test/settings");
browser.assertTitleContains("Settings");
browser.assertPathIs("/settings");
```
```ts
await browser.visit('https://app.test/settings')
    .assertTitleContains('Settings')
    .assertPathIs('/settings');
```
```rust
browser
    .visit("https://app.test/settings")
    .assert_title_contains("Settings")
    .assert_path_is("/settings")
    .await;
```
```go
browser.
	Visit("https://app.test/settings").
	AssertTitleContains("Settings").
	AssertPathIs("/settings")
```

Use `$browser->assertTitle()` for an exact title match and `$browser->assertTitleContains()` for a partial match. URL helpers let you check the path, host, scheme, port, query parameters or fragment independently.

```php
$browser->assertPathIs('/orders');
$browser->assertQueryStringHas('status', 'open');
```
```java
browser.assertPathIs("/orders");
browser.assertQueryStringHas("status", "open");
```
```ts
await browser.assertPathIs('/orders')
    .assertQueryStringHas('status', 'open');
```
```rust
browser.assert_path_is("/orders").assert_query_string_has_with("status", Some("open")).await;
```
```go
browser.AssertPathIs("/orders").AssertQueryStringHasWith("status", "open")
```

`$browser->assertUrlIs()` accepts a full URL or a path. A full URL without a query string can match a page that has query parameters, so assert those parameters separately when they matter.

## Check content

Use `$browser->assertSee()` for page text and `$browser->assertSeeIn()` to limit the check to a particular element. Both pass when the text is contained; `$browser->assertTextIs()` passes only when it is all of the element's text, apart from whitespace:

```php
$browser->assertSee('Dashboard');
$browser->assertSeeIn('#account-menu', 'Sign out');
$browser->assertTextIs('#status', 'Saved');
$browser->assertDontSeeIn('#alerts', 'Payment failed');
```
```java
browser.assertSee("Dashboard");
browser.assertSeeIn("#account-menu", "Sign out");
browser.assertTextIs("#status", "Saved");
browser.assertDontSeeIn("#alerts", "Payment failed");
```
```ts
await browser.assertSee('Dashboard')
    .assertSeeIn('#account-menu', 'Sign out')
    .assertTextIs('#status', 'Saved')
    .assertDontSeeIn('#alerts', 'Payment failed');
```
```rust
browser
    .assert_see("Dashboard")
    .assert_see_in("#account-menu", "Sign out")
    .assert_text_is("#status", "Saved")
    .assert_dont_see_in("#alerts", "Payment failed")
    .await;
```
```go
browser.
	AssertSee("Dashboard").
	AssertSeeIn("#account-menu", "Sign out").
	AssertTextIs("#status", "Saved").
	AssertDontSeeIn("#alerts", "Payment failed")
```

Use `$browser->assertSourceHas()` for HTML source and `$browser->assertScript(expression, expected)` for a JavaScript result. If content loads asynchronously, see [waiting and sync](./waiting-and-sync).

## Check form state

```php
$browser->type('email', 'you@example.com');
$browser->check('terms');
$browser->select('country', 'US');
$browser->assertInputValue('email', 'you@example.com');
$browser->assertChecked('terms');
$browser->assertSelected('country', 'US');
```
```java
browser.type("email", "you@example.com");
browser.check("terms");
browser.select("country", "US");
browser.assertInputValue("email", "you@example.com");
browser.assertChecked("terms");
browser.assertSelected("country", "US");
```
```ts
await browser.type('email', 'you@example.com')
    .check('terms')
    .select('country', 'US')
    .assertInputValue('email', 'you@example.com')
    .assertChecked('terms')
    .assertSelected('country', 'US');
```
```rust
browser
    .type_("email", "you@example.com")
    .check("terms")
    .select_with("country", "US")
    .assert_input_value("email", "you@example.com")
    .assert_checked("terms")
    .assert_selected("country", "US")
    .await;
```
```go
browser.
	Type("email", "you@example.com").
	Check("terms").
	SelectWith("country", "US").
	AssertInputValue("email", "you@example.com").
	AssertChecked("terms").
	AssertSelected("country", "US")
```

Other helpers check radio selections, available select options, enabled or disabled buttons, and focused fields. See the [Browser reference](/api/browser#assertions) for the method list.

## Visibility and presence

These checks answer different questions:

| Assertion | Expected state |
| --- | --- |
| `$browser->assertVisible(selector)` | The element is visible. |
| `$browser->assertMissing(selector)` | The element is hidden or absent. |
| `$browser->assertPresent(selector)` | The element exists, including when hidden. |
| `$browser->assertNotPresent(selector)` | The element does not exist in the DOM. |

Use presence checks when an element's existence matters independently of its display state.

## Links and cookies

`$browser->assertSeeLink(text)` and `$browser->assertDontSeeLink(text)` check for a displayed link that contains the text, as in Dusk. `$browser->clickLink(text)` clicks the link whose whole text it is.

For cookies, use the [cookie assertions](./cookies#check-a-cookie) documented for the selected client.

For attribute checks, Vue state assertions and the remaining helpers, see the [Browser reference](/api/browser#assertions).
