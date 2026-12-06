// Package services holds what the application reaches other systems with. A test replaces one with
// services.From(client.Context()).
package services

import (
	"context"

	laravel "go.laravel.com"
	"go.laravel.com/config"
)

// Shipping names the way an item is shipped.
type Shipping interface {
	Rate(ctx context.Context, item string) string
}

type Services struct {
	Shipping Shipping
	// Where the stock of an item is asked for. Nothing listens at the default, so the stock is unknown unless a
	// test fakes the request.
	StockURL string
}

func New(env *config.Env, app *laravel.App) Services {
	return Services{
		Shipping: standard{},
		StockURL: env.String("STOCK_URL", "http://127.0.0.1:1/stock"),
	}
}

func From(ctx context.Context) *Services {
	return laravel.ServicesOf[*Services](ctx)
}

type standard struct{}

func (standard) Rate(context.Context, string) string {
	return "Standard shipping"
}
