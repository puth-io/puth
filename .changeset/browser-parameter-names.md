---
'puth': patch
'@puth/client': patch
'@puth/client-php': patch
'@puth/client-java': patch
'@puth/client-rust': patch
'@puth/client-go': patch
---

The parameter of `waitForLocation` is named `url` instead of `selector`, and the one of `assertPathIs` and `assertPathIsNot` is `path` instead of `scheme`. Only a call with named arguments notices. The internal `_assertLocationProperty` and `_assertQueryStringParameter` return nothing, as their signatures say, instead of a handle of the page.
