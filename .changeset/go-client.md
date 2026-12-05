---
"@puth/client-go": minor
"@puth/client-go-laravel": minor
---

The Go client `go.puth.io` and its Laravel Go integration `go.puth.io/laravel`. A test starts its browsers with `puth.NewBrowser(t)`, and a portal answers their requests on the goroutine of the test, or beside it with `puth.Concurrent()`. `puthlaravel.Use(t, client)` lets the application of a `laraveltest.Client` answer them.
