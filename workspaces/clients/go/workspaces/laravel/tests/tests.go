package tests

import (
	"testing"

	"go.laravel.com/laraveltest"

	"app/bootstrap"
)

// New builds the application for a test. It also answers the browsers that the test starts with
// puthlaravel.NewBrowser(t, client).
func New(t testing.TB, with ...laraveltest.Option) *laraveltest.Client {
	with = append([]laraveltest.Option{
		laraveltest.Env(map[string]string{
			"APP_ENV":   "testing",
			"APP_DEBUG": "true",
			// Every test builds a database of its own in memory.
			"DATABASE_URL":   "sqlite::memory:",
			"SESSION_DRIVER": "database",
			// A queued job runs when it is dispatched.
			"QUEUE_CONNECTION": "sync",
		}),
		laraveltest.RefreshDatabase,
	}, with...)

	return laraveltest.New(t, bootstrap.Options(), with...)
}
