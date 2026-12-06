# @puth/client-go

## 0.1.1

### Patch Changes

- e8b83f2: The parameter of `waitForLocation` is named `url` instead of `selector`, and the one of `assertPathIs` and `assertPathIsNot` is `path` instead of `scheme`. Only a call with named arguments notices. The internal `_assertLocationProperty` and `_assertQueryStringParameter` return nothing, as their signatures say, instead of a handle of the page.

## 0.1.0

### Minor Changes

- 71f10c7: The Go client `go.puth.io` and its Laravel Go integration `go.puth.io/laravel`. A test starts its browsers with `puth.NewBrowser(t)`, and a portal answers their requests on the goroutine of the test, or beside it with `puth.Concurrent()`. `puthlaravel.NewBrowser(t, client)` starts a browser that the application of a `laraveltest.Client` answers, with `ActingAs`, `Guest` and `As` on it.
