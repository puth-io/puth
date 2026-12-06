package routes

import (
	"fmt"
	"html"
	"strings"

	"go.laravel.com/event"
	"go.laravel.com/httpclient"
	"go.laravel.com/model"
	"go.laravel.com/queue"
	"go.laravel.com/routing"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/events"
	"app/jobs"
	"app/models"
	"app/services"
)

// A page that uses what a test replaces: a service, the HTTP client, an event and a queued job.
func orders(route *routing.Router) {
	route.Get("/orders", showOrders)
	route.Post("/orders", storeOrder)
}

func showOrders(r *web.Request) *web.Response {
	stock := "Stock unknown"
	if res, err := httpclient.Get(r, services.From(r).StockURL); err == nil && res.Successful() {
		stock = "In stock: " + res.Text()
	}

	notes, err := model.Query[models.Note]().Get(r)
	if err != nil {
		return web.Fail(err)
	}
	var log strings.Builder
	for _, note := range notes {
		fmt.Fprintf(&log, "<li>%s</li>", html.EscapeString(note.Body))
	}

	return web.HTML(fmt.Sprintf(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Orders</title></head>
<body>
  <h1>Orders</h1>
  <p id="shipping">%s</p>
  <p id="stock">%s</p>
  <ul id="log">%s</ul>
  <form method="post" action="/orders">
    <input type="hidden" name="_token" value="%s">
    <input name="item">
    <button type="submit">Order</button>
  </form>
</body>
</html>`, html.EscapeString(services.From(r).Shipping.Rate(r, "Widget")), html.EscapeString(stock), log.String(), r.Session().Token()))
}

type order struct {
	Item string `json:"item"`
}

func (f *order) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Item, rule.Required))
}

func storeOrder(r *web.Request) *web.Response {
	form, err := r.Validate[order]()
	if err != nil {
		return web.Fail(err)
	}
	if err := event.Dispatch(r, events.OrderPlaced{Item: form.Item}); err != nil {
		return web.Fail(err)
	}
	if _, err := queue.Dispatch(r, jobs.PackOrder{Item: form.Item}); err != nil {
		return web.Fail(err)
	}

	return web.Redirect("/orders")
}
