---
'@puth/client-java': minor
---

Signatures of the generated `Browser` that were wrong from Java are fixed. `isPage()` returns a `boolean` and `resolveSelectOptions()` a `String[]`, `waitUntil()` and `waitUntilAttribute()` return the browser so they chain, the `resolveFor…` methods return their element, `screenshot()` is declared as `byte[]`, and `attribute()` returns an `Object`, since a property can be a boolean or missing. A parameter that takes a string, an int or null is a `String` or an `Integer` instead of an `Object`, like the timeout of `waitFor("#late", 700)` and the selector of `click()`.

Fixed: a method that returns a list threw a `ClassCastException` when the list was empty or held objects, like `openPages()`, `getSnapshotsByType()` and `evaluate()` with a list of expressions that return objects. A method that returns a value returned the browser when the server had nothing to return, like `attribute()` of a property that does not exist and `evaluate("undefined")`; it returns `null` now.
