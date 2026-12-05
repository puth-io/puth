---
title: Selectors and resolvers
description: How Puth resolves selectors before querying the page.
sdks: [java, js, rust, go]
---

# Selectors and resolvers

Selectors are CSS by default. High-level lookups such as `$browser->click()`, `$browser->find()` and `$browser->waitForTextIn()` use the resolver so you can keep tests tidy and stable. Some low-level waits accept raw CSS instead; see [waiting and sync](./waiting-and-sync).

## Resolver basics

- Default prefix: `body` (selectors are scoped under body).
- Default finder: `puth` (used by `@` shortcuts).

Add a stable attribute to your application markup:

```html
<button puth="save">Save changes</button>
```

`@name` expands to `[puth="name"]`, so the test does not depend on layout classes or button wording.

```php
$browser->click('@save');
// resolves to: body [puth="save"]
```
```java
browser.click("@save");
// resolves to: body [puth="save"]
```
```ts
await browser.click('@save');
// resolves to: body [puth="save"]
```
```rust
browser.click("@save").await;
// resolves to: body [puth="save"]
```
```go
browser.Click("@save")
// resolves to: body [puth="save"]
```

## Prefix and page elements

You can change the prefix and define reusable selectors:

```php
$browser->setResolverPrefix('#app');
$browser->setResolverPageElements([
        '@nav' => 'nav[role="navigation"]',
        '@save' => 'button[type="submit"]',
    ]);
$browser->click('@save');
```
```java
browser.setResolverPrefix("#app")
    .setResolverPageElements(Map.of(
        "@nav", "nav[role=\"navigation\"]",
        "@save", "button[type=\"submit\"]"
    ))
    .click("@save");
```
```ts
await browser.setResolverPrefix('#app');
await browser.setResolverPageElements({
    '@nav': 'nav[role="navigation"]',
    '@save': 'button[type="submit"]',
});
await browser.click('@save');
```
```rust
browser
    .set_resolver_prefix("#app")
    .set_resolver_page_elements(json!({
        "@nav": "nav[role=\"navigation\"]",
        "@save": "button[type=\"submit\"]",
    }))
    .click("@save")
    .await;
```
```go
browser.
	SetResolverPrefix("#app").
	SetResolverPageElements(map[string]string{
		"@nav":  `nav[role="navigation"]`,
		"@save": `button[type="submit"]`,
	}).
	Click("@save")
```

## Special cases

- `xpath//...` uses XPath selectors.
- Selectors ending with `[]` are invalid.
- When running on Bun, XPath is only supported on the root document.

## Finder helpers

- `$browser->resolver(selector)` returns the resolved selector string.
- `$browser->find(selector)` waits for a match and returns it; a timeout can throw. Hidden-element wait options can return null.
- `$browser->findAll(selector)` returns all matches.
- `$browser->_findOrFail(selector)` returns all matches or throws.
- `$browser->_firstOrFail(selector)` returns the first match or throws.

<SdkContent sdk="rust">

The Rust client does not return elements, so of these it has `browser.resolver(selector)` only. Read from an element with `browser.text(selector)`, `browser.attribute(selector, name)` or `browser.value(selector)`.

</SdkContent>

<SdkContent sdk="go">

The Go client does not return elements, so of these it has `browser.Resolver(selector)` only. Read from an element with `browser.Text(selector)`, `browser.Attribute(selector, name)` or `browser.Value(selector)`.

</SdkContent>

Use [browser basics](./browser-basics) for frame scoping and the [Browser reference](/api/browser) for the selected client’s methods. Laravel page and component wrappers are described under [Laravel integration](./laravel).
