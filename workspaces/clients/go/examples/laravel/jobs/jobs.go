package jobs

import (
	"context"

	"go.laravel.com/model"

	"app/models"
)

var All = []any{
	PackOrder{},
}

// PackOrder leaves a note, which is how a test sees that the job ran.
type PackOrder struct {
	Item string
}

func (j PackOrder) Handle(ctx context.Context) error {
	return model.Create(ctx, &models.Note{Body: "Packed: " + j.Item})
}
