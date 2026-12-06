package migrations

import (
	"context"

	"go.laravel.com/db"
	"go.laravel.com/schema"
	"go.laravel.com/session"
)

var All = []db.Migration{
	{Name: "0001_01_01_000000_create_notes_table", Run: createNotesTable},
	{Name: "0001_01_01_000001_create_users_table", Run: createUsersTable},
	{Name: "0001_01_01_000002_create_members_table", Run: createMembersTable},
}

func createNotesTable(ctx context.Context) error {
	err := schema.Create(ctx, "notes", func(table *schema.Blueprint) {
		table.ID()
		table.String("body")
		table.Timestamps()
	})
	if err != nil {
		return err
	}

	return session.CreateTable(ctx)
}

func createUsersTable(ctx context.Context) error {
	return schema.Create(ctx, "users", func(table *schema.Blueprint) {
		table.ID()
		table.String("name")
		table.String("email").Unique()
		table.String("password")
		table.RememberToken()
		table.Timestamps()
	})
}

func createMembersTable(ctx context.Context) error {
	return schema.Create(ctx, "members", func(table *schema.Blueprint) {
		table.ID()
		table.String("name")
		table.String("email").Unique()
		table.Integer("age")
		table.Timestamps()
	})
}
