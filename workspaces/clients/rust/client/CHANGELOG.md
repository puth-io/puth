# @puth/client-rust

## 0.2.1

### Patch Changes

- e8b83f2: The parameter of `waitForLocation` is named `url` instead of `selector`, and the one of `assertPathIs` and `assertPathIsNot` is `path` instead of `scheme`. Only a call with named arguments notices. The internal `_assertLocationProperty` and `_assertQueryStringParameter` return nothing, as their signatures say, instead of a handle of the page.

## 0.2.0

### Minor Changes

- 70786b9: The `laravel` feature needs Laravel Rust 0.2. An application on Laravel Rust 0.1 stays on `puth` 0.1.
- 136434e: `acting_as` no longer sets a `puth_login` cookie in the browser. The instance names the browser of every portal request, and the test keeps the login by that id, so it needs an instance with the `portal-browser-id` capability. A portal handler of another application finds the id as the `portal::BrowserId` extension of the request, and `Browser::id` returns it.
  
  `login_as` and `logout` of a browser are renamed to `acting_as` and `guest`, the names of Laravel Rust, and the trait `LoginAs` to `ActingAs`.

### Patch Changes

- 199038c: Every context asks to be recorded, so the tests of `#[puth::test]` show up in the GUI also when the server does not run in debug mode. `.snapshot(false)` turns it off for a context.
