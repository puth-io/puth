use std::collections::HashMap;
use std::sync::Mutex;

use laravel::auth::{Auth, Authenticated};
use laravel::prelude::*;
use laravel::model::create;
use laravel::view::Html;
use serde_json::json;

use crate::models::{Note, User};

static TICKS: Mutex<Option<HashMap<String, u64>>> = Mutex::new(None);

/// How often the page with the given id asked for `/api/tick`, which it does on its own every 100ms. The id of a
/// page is its `#page` element.
pub fn ticks(page: &str) -> u64 {
    TICKS.lock().unwrap().as_ref().and_then(|ticks| ticks.get(page).copied()).unwrap_or(0)
}

#[laravel::query]
struct Tick {
    page: String,
}

pub fn web(route: &mut Router) {
    route.get("/", home);
    route.post("/name", store);
    route.get("/notes", notes);
    route.post("/notes", store_note);
    crate::members::routes(route);
    crate::shim::routes(route);
    crate::orders::routes(route);
    route.get("/dashboard", dashboard);
    route.post("/logout", logout);
}

pub fn api(route: &mut Router) {
    route.get("/year", async || Json(json!({ "year": laravel::now().year() })));
    route.get("/greeting", async || Json(json!({ "greeting": "Hello from the API" })));
    route.get("/tick", async |Query(Tick { page }): Query<Tick>| {
        let mut ticks = TICKS.lock().unwrap();
        let ticks = ticks.get_or_insert_default().entry(page).or_default();
        *ticks += 1;

        Json(json!({ "ticks": *ticks }))
    });
}

async fn home(session: Session) -> Html {
    let status = session.get::<String>("status").unwrap_or_default();
    let token = session.token();
    let name = laravel::config().app.name.clone();

    Html::raw(format!(
        r#"<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Laravel Rust</title>
  <!-- The lines that are filled after the load keep their height, so that they don't move the form under a click. -->
  <style>p {{ min-height: 1.2em; }}</style>
</head>
<body>
  <h1>Laravel Rust</h1>
  <p id="name">{name}</p>
  <p id="status">{status}</p>
  <p id="greeting"></p>
  <p id="ticks"></p>
  <p id="year"></p>
  <p id="page"></p>
  <form method="post" action="/name">
    <input type="hidden" name="_token" value="{token}">
    <input name="name">
    <button type="submit">Save</button>
  </form>
  <script>
    fetch('/api/greeting').then(response => response.json()).then(data => {{
      document.querySelector('#greeting').textContent = data.greeting;
    }});
    fetch('/api/year').then(response => response.json()).then(data => {{
      document.querySelector('#year').textContent = 'Year ' + data.year;
    }});
    const page = document.querySelector('#page').textContent = crypto.randomUUID();
    setInterval(() => fetch('/api/tick?page=' + page).then(response => response.json()).then(data => {{
      document.querySelector('#ticks').textContent = 'Ticks: ' + data.ticks;
    }}), 100);
  </script>
</body>
</html>"#
    ))
}

#[laravel::input]
struct Name {
    name: String,
}

async fn store(request: Request) -> laravel::Result<Redirect> {
    let Name { name } = request.parse()?;

    Ok(Redirect::to("/").with("status", format!("Hello {name}")))
}

async fn notes(session: Session) -> laravel::Result<Html> {
    let token = session.token();
    let notes: String = Note::all().await?.iter().map(|note| format!("<li>{}</li>", note.body)).collect();

    Ok(Html::raw(format!(
        r#"<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Notes</title></head>
<body>
  <h1>Notes</h1>
  <ul>{notes}</ul>
  <form method="post" action="/notes">
    <input type="hidden" name="_token" value="{token}">
    <input name="body">
    <button type="submit">Add</button>
  </form>
</body>
</html>"#
    )))
}

#[laravel::input]
struct NewNote {
    body: String,
}

async fn store_note(request: Request) -> laravel::Result<Redirect> {
    let NewNote { body } = request.parse()?;
    create!(Note { body }).await?;

    Ok(Redirect::to("/notes"))
}

/// Guests get a 401, since the application has no login page.
async fn dashboard(user: Authenticated<User>, session: Session) -> Html {
    let token = session.token();
    let name = &user.name;

    Html::raw(format!(
        r#"<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Dashboard</title></head>
<body>
  <h1>Dashboard of {name}</h1>
  <form method="post" action="/logout">
    <input type="hidden" name="_token" value="{token}">
    <button type="submit">Log out</button>
  </form>
</body>
</html>"#
    ))
}

async fn logout(auth: Auth<User>) -> laravel::Result<Redirect> {
    auth.logout().await?;

    Ok(Redirect::to("/dashboard"))
}
