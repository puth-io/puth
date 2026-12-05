---
title: Cookies
description: Read, write and delete browser cookies with Puth.
sdks: [java, js, rust, go]
---

# Cookies

Use cookies to set up browser state or check values written by your application. Puth's core cookie helpers operate on raw values and work on pages, not iframe-scoped browsers.

## Read and write cookies

Visit the target origin before reading its cookies. Pass an array of cookie definitions to `$browser->setCookie()`; include a URL or domain to identify where each cookie belongs.

```php
$browser->visit('https://app.test');
$browser->setCookie([
    ['name' => 'preference', 'value' => 'dark', 'url' => 'https://app.test'],
]);
$cookie = $browser->getCookieByName('preference');
```
```java
browser.visit("https://app.test");
browser.setCookie(new Object[]{
    Map.of("name", "preference", "value", "dark", "url", "https://app.test"),
});
Object cookie = browser.getCookieByName("preference");
```
```ts
await browser.visit('https://app.test');
await browser.setCookie([
    { name: 'preference', value: 'dark', url: 'https://app.test' },
]);
const cookie = await browser.getCookieByName('preference');
```
```rust
browser
    .visit("https://app.test")
    .set_cookie(json!([{ "name": "preference", "value": "dark", "url": "https://app.test" }]))
    .await;
let cookie = browser.get_cookie_by_name("preference").await;
```
```go
browser.
	Visit("https://app.test").
	SetCookie([]map[string]any{{"name": "preference", "value": "dark", "url": "https://app.test"}})
cookie := browser.GetCookieByName("preference")
```

`$browser->getCookieByName()` returns the cookie object when it exists. Inspect that object for its value, domain and path.

## Check a cookie

<SdkContent sdk="laravel">

Use Laravel's plain-cookie assertions for raw values set through `$browser->setCookie()`:

```php
$browser->assertHasPlainCookie('preference');
$browser->assertPlainCookieValue('preference', 'dark');
```

Laravel's encrypted-cookie helpers are described separately in [Laravel cookies](./laravel-cookies).

</SdkContent>

<SdkContent sdk="php">

The generated PHP API includes raw-cookie assertions. They currently share the [standalone assertion-binding limitation](./getting-started#connect-a-client); the calls below show their signatures:

```php
$browser->_assertHasCookie('preference');
$browser->_assertCookieValue('preference', 'dark');
```

These assertions do not encrypt or decrypt cookie values.

</SdkContent>

<SdkContent sdk="java">

Raw-cookie assertions throw when the check fails. They do not encrypt or decrypt cookie values.

```java
browser.assertHasCookie("preference")
    .assertCookieValue("preference", "dark");
```

</SdkContent>

<SdkContent sdk="js">

Raw-cookie assertions reject when the check fails. They do not encrypt or decrypt cookie values.

```ts
await browser.assertHasCookie('preference')
    .assertCookieValue('preference', 'dark');
```

</SdkContent>

<SdkContent sdk="rust">

Raw-cookie assertions panic when the check fails. They do not encrypt or decrypt cookie values.

```rust
browser.assert_has_cookie("preference").assert_cookie_value("preference", "dark").await;
```

</SdkContent>

<SdkContent sdk="go">

Raw-cookie assertions fail the test when the check fails. They do not encrypt or decrypt cookie values.

```go
browser.AssertHasCookie("preference").AssertCookieValue("preference", "dark")
```

</SdkContent>

## Delete a cookie

Remove a cookie for the current page:

```php
$browser->deleteCookie('preference');
```
```java
browser.deleteCookie("preference");
```
```ts
await browser.deleteCookie('preference');
```
```rust
browser.delete_cookie("preference").await;
```
```go
browser.DeleteCookie("preference")
```

<SdkContent sdk="laravel">

```php
$browser->assertPlainCookieMissing('preference');
```

</SdkContent>

<SdkContent sdk="php">

```php
$browser->_assertCookieMissing('preference');
```

</SdkContent>

<SdkContent sdk="java">

```java
browser.assertCookieMissing("preference");
```

</SdkContent>

<SdkContent sdk="js">

```ts
await browser.assertCookieMissing('preference');
```

</SdkContent>

<SdkContent sdk="rust">

```rust
browser.assert_cookie_missing("preference").await;
```

</SdkContent>

<SdkContent sdk="go">

```go
browser.AssertCookieMissing("preference")
```

</SdkContent>

If a name exists under several domains or paths, pass cookie definitions with the matching domain/path to `$browser->deleteCookie()` instead of a name alone.
