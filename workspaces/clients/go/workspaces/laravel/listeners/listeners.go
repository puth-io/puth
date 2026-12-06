package listeners

import (
	"context"

	laravel "go.laravel.com"
	"go.laravel.com/model"

	"app/events"
	"app/models"
)

var All = []laravel.Listener{
	laravel.Listen(RecordOrder),
}

// RecordOrder leaves a note, which is how a test sees that the listener ran.
func RecordOrder(ctx context.Context, e events.OrderPlaced) error {
	return model.Create(ctx, &models.Note{Body: "Order placed: " + e.Item})
}
