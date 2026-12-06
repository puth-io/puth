package routes

import (
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

// The pages that the tests of the browser methods run against. Their components are in resources/js/pages/Shim.
func shim(route *routing.Router) {
	route.Inertia("/shim/elements", "Shim/Elements")
	route.Inertia("/shim/forms", "Shim/Forms")
	route.Inertia("/shim/mouse", "Shim/Mouse")
	route.Inertia("/shim/waiting", "Shim/Waiting")
	route.Inertia("/shim/dialogs", "Shim/Dialogs")
	// What the iframe of the elements page shows, and its link that opens a second page.
	route.Get("/shim/frame", func(*web.Request) *web.Response {
		return web.HTML(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Frame</title></head>
<body><h1>Inside the frame</h1><input name="inner" value="Framed"></body>
</html>`)
	})
}
