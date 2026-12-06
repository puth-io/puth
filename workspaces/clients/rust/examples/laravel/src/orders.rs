//! A page that uses what a test replaces: a service, the HTTP client, an event and a queued job.

use std::sync::Mutex;

use laravel::container::Inject;
use laravel::event::{self, Event};
use laravel::http::client;
use laravel::model::create;
use laravel::prelude::*;
use laravel::queue::{Queueable, job};
use laravel::view::Html;

use crate::models::Note;

/// Where the stock of an item is asked for. Nothing listens there, so the stock is unknown unless a test fakes the
/// request.
pub const STOCK_URL: &str = "http://127.0.0.1:1/stock";

/// Names the way an item is shipped, and keeps what it was asked for.
pub struct Shipping {
    rate: String,
    asked: Mutex<Vec<String>>,
}

impl Shipping {
    pub fn new(rate: &str) -> Self {
        Self { rate: rate.to_owned(), asked: Mutex::default() }
    }

    pub fn rate(&self, item: &str) -> String {
        self.asked.lock().unwrap().push(item.to_owned());
        self.rate.clone()
    }

    pub fn asked(&self) -> Vec<String> {
        self.asked.lock().unwrap().clone()
    }
}

#[derive(Event)]
pub struct OrderPlaced {
    pub item: String,
}

/// Leaves a note, which is how a test sees that the listener ran.
pub async fn record_order(event: Event<OrderPlaced>) -> laravel::Result<()> {
    create!(Note { body: format!("Order placed: {}", event.item) }).await?;

    Ok(())
}

/// Leaves a note, which is how a test sees that the job ran.
#[derive(Queueable)]
pub struct PackOrder {
    pub item: String,
}

#[job]
impl PackOrder {
    async fn handle(self) -> laravel::Result<()> {
        create!(Note { body: format!("Packed: {}", self.item) }).await?;

        Ok(())
    }
}

pub fn routes(route: &mut Router) {
    route.get("/orders", show);
    route.post("/orders", store);
}

async fn show(session: Session, shipping: Inject<Shipping>) -> laravel::Result<Html> {
    let token = session.token();
    let shipping = shipping.rate("Widget");
    let stock = match client::get(STOCK_URL).await {
        Ok(response) if response.successful() => format!("In stock: {}", response.text()),
        _ => "Stock unknown".to_owned(),
    };
    let log: String = Note::all().await?.iter().map(|note| format!("<li>{}</li>", note.body)).collect();

    Ok(Html::raw(format!(
        r#"<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Orders</title></head>
<body>
  <h1>Orders</h1>
  <p id="shipping">{shipping}</p>
  <p id="stock">{stock}</p>
  <ul id="log">{log}</ul>
  <form method="post" action="/orders">
    <input type="hidden" name="_token" value="{token}">
    <input name="item">
    <button type="submit">Order</button>
  </form>
</body>
</html>"#
    )))
}

#[laravel::input]
struct Order {
    item: String,
}

async fn store(request: Request) -> laravel::Result<Redirect> {
    let Order { item } = request.parse()?;
    event::dispatch(OrderPlaced { item: item.clone() }).await?;
    PackOrder { item }.dispatch().await?;

    Ok(Redirect::to("/orders"))
}
