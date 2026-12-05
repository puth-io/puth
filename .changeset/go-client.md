---
"@puth/client-go": minor
"@puth/client-go-laravel": minor
---

The Go client `go.puth.io` and its Laravel Go integration `go.puth.io/laravel`. A test starts its browsers with `puth.NewBrowser(t)`, and a portal answers their requests on the goroutine of the test, or beside it with `puth.Concurrent()`. `puthlaravel.NewBrowser(t, client)` starts a browser that the application of a `laraveltest.Client` answers, with `ActingAs`, `Guest` and `As` on it.
