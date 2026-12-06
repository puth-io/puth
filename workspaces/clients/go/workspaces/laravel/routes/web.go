package routes

import (
	"fmt"
	"html"
	"net/http"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/model"
	"go.laravel.com/routing"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
)

func Web(route *routing.Router, cfg *config.Config) {
	route.Get("/", home)
	route.Post("/name", storeName)
	route.Get("/notes", notes)
	route.Post("/notes", storeNote)
	members(route)
	shim(route)
	orders(route)
	route.Get("/dashboard", dashboard)
	route.Post("/logout", logout)
}

func home(r *web.Request) *web.Response {
	status, _ := r.Session().Value[string]("status")

	return web.HTML(fmt.Sprintf(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Laravel Go</title>
  <!-- The lines that are filled after the load keep their height, so that they don't move the form under a click. -->
  <style>p { min-height: 1.2em; }</style>
</head>
<body>
  <h1>Laravel Go</h1>
  <p id="name">%s</p>
  <p id="status">%s</p>
  <p id="greeting"></p>
  <p id="ticks"></p>
  <p id="year"></p>
  <p id="page"></p>
  <form method="post" action="/name">
    <input type="hidden" name="_token" value="%s">
    <input name="name">
    <button type="submit">Save</button>
  </form>
  <script>
    fetch('/api/greeting').then(response => response.json()).then(data => {
      document.querySelector('#greeting').textContent = data.greeting;
    });
    fetch('/api/year').then(response => response.json()).then(data => {
      document.querySelector('#year').textContent = 'Year ' + data.year;
    });
    const page = document.querySelector('#page').textContent = crypto.randomUUID();
    setInterval(() => fetch('/api/tick?page=' + page).then(response => response.json()).then(data => {
      document.querySelector('#ticks').textContent = 'Ticks: ' + data.ticks;
    }), 100);
  </script>
</body>
</html>`, html.EscapeString(config.From(r).App.Name), html.EscapeString(status), r.Session().Token()))
}

type name struct {
	Name string `json:"name"`
}

func (f *name) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Name, rule.Required))
}

func storeName(r *web.Request) *web.Response {
	form, err := r.Validate[name]()
	if err != nil {
		return web.Fail(err)
	}

	return web.Redirect("/").With("status", "Hello "+form.Name)
}

func notes(r *web.Request) *web.Response {
	all, err := model.Query[models.Note]().Get(r)
	if err != nil {
		return web.Fail(err)
	}

	var items strings.Builder
	for _, note := range all {
		fmt.Fprintf(&items, "<li>%s</li>", html.EscapeString(note.Body))
	}

	return web.HTML(fmt.Sprintf(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Notes</title></head>
<body>
  <h1>Notes</h1>
  <ul>%s</ul>
  <form method="post" action="/notes">
    <input type="hidden" name="_token" value="%s">
    <input name="body">
    <button type="submit">Add</button>
  </form>
</body>
</html>`, items.String(), r.Session().Token()))
}

type newNote struct {
	Body string `json:"body"`
}

func (f *newNote) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Body, rule.Required))
}

func storeNote(r *web.Request) *web.Response {
	form, err := r.Validate[newNote]()
	if err != nil {
		return web.Fail(err)
	}
	if err := model.Create(r, &models.Note{Body: form.Body}); err != nil {
		return web.Fail(err)
	}

	return web.Redirect("/notes")
}

// Guests get a 401, since the application has no login page.
func dashboard(r *web.Request) *web.Response {
	if !auth.Check(r) {
		return web.Abort(http.StatusUnauthorized)
	}

	return web.HTML(fmt.Sprintf(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Dashboard</title></head>
<body>
  <h1>Dashboard of %s</h1>
  <form method="post" action="/logout">
    <input type="hidden" name="_token" value="%s">
    <button type="submit">Log out</button>
  </form>
</body>
</html>`, html.EscapeString(auth.User[models.User](r).Name), r.Session().Token()))
}

func logout(r *web.Request) *web.Response {
	if err := auth.Logout(r); err != nil {
		return web.Fail(err)
	}

	return web.Redirect("/dashboard")
}
