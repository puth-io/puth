//! A form with validation, as an Inertia page.

use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;

use crate::models::Member;

pub fn routes(route: &mut Router) {
    route.get("/register", show);
    route.post("/register", store);
}

async fn show() -> laravel::Result<Page> {
    let members = Member::all().await?;

    Ok(inertia::render("Register", props! { members }))
}

#[laravel::input(fills = Member)]
#[validate(anyone)]
struct Register {
    #[validate(required, max_length(20))]
    name: String,
    #[validate(required, email, unique(Member::email))]
    email: String,
    #[validate(min_value(18))]
    age: i32,
    #[serde(default)]
    #[validate(accepted)]
    #[fill(skip)]
    terms: bool,
}

async fn store(Valid(form): Valid<Register>) -> laravel::Result<Redirect> {
    let member = create!(Member { ..form }).await?;
    inertia::flash("status", format!("Registered {}", member.name))?;

    Ok(Redirect::to("/register"))
}
