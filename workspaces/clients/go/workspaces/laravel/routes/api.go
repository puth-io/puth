package routes

import (
	"sync"

	"go.laravel.com/config"
	"go.laravel.com/date"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

var (
	ticking sync.Mutex
	ticks   = map[string]int{}
)

// Ticks returns how often the page with the given id asked for /api/tick, which it does on its own every 100ms.
// The id of a page is its #page element.
func Ticks(page string) int {
	ticking.Lock()
	defer ticking.Unlock()

	return ticks[page]
}

func API(route *routing.Router, cfg *config.Config) {
	route.Get("/year", func(r *web.Request) *web.Response {
		return web.JSON(map[string]int{"year": date.Now(r).Year()})
	})
	route.Get("/greeting", func(*web.Request) *web.Response {
		return web.JSON(map[string]string{"greeting": "Hello from the API"})
	})
	route.Get("/tick", func(r *web.Request) *web.Response {
		ticking.Lock()
		defer ticking.Unlock()
		ticks[r.URL.Query().Get("page")]++

		return web.JSON(map[string]int{"ticks": ticks[r.URL.Query().Get("page")]})
	})
}
