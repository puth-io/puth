package routes

import (
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/routing"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
)

// A form with validation, as an Inertia page.
func members(route *routing.Router) {
	route.Get("/register", showRegister)
	route.Post("/register", register)
}

func showRegister(r *web.Request) *web.Response {
	members, err := model.Query[models.Member]().Get(r)
	if err != nil {
		return web.Fail(err)
	}

	return inertia.Render("Register", inertia.Props{"members": members})
}

type registration struct {
	Name  string `json:"name"`
	Email string `json:"email"`
	Age   int    `json:"age"`
	Terms bool   `json:"terms"`
}

func (f *registration) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rule.Required, rule.Max(20)),
		rule.Field(&f.Email, rule.Required, rule.Email, model.Unique[models.Member]()),
		rule.Field(&f.Age, rule.Min(18)),
		rule.Field(&f.Terms, rule.Accepted),
	)
}

func register(r *web.Request) *web.Response {
	form, err := r.Validate[registration]()
	if err != nil {
		return web.Fail(err)
	}

	member := models.Member{Name: form.Name, Email: form.Email, Age: form.Age}
	if err := model.Create(r, &member); err != nil {
		return web.Fail(err)
	}
	inertia.Flash(r, "status", "Registered "+member.Name)

	return web.Redirect("/register")
}
