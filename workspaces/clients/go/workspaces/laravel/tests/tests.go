package tests

import (
	"testing"

	"go.laravel.com/laraveltest"
	puthlaravel "go.puth.io/laravel"

	"app/bootstrap"
)

// New builds the application for a test, which also answers the browsers that the test starts.
func New(t testing.TB, with ...laraveltest.Option) *laraveltest.Client {
	with = append([]laraveltest.Option{
		laraveltest.Env(map[string]string{
			"APP_ENV":   "testing",
			"APP_DEBUG": "true",
			// Every test builds a database of its own in memory.
			"DATABASE_URL":   "sqlite::memory:",
			"SESSION_DRIVER": "database",
		}),
		laraveltest.RefreshDatabase,
	}, with...)

	client := laraveltest.New(t, bootstrap.Options(), with...)
	puthlaravel.Use(t, client)

	return client
}
