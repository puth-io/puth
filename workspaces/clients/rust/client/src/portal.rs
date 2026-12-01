//! The portal lets the test process answer the requests of the browser, so the application under test needs no
//! server of its own and shares its state with the test.

use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use serde_json::{Map, Value, json};

use crate::{Error, Result};

/// A request of the browser, with its absolute URL.
pub type Request = http::Request<Vec<u8>>;
pub type Response = http::Response<Vec<u8>>;

type Answer = Pin<Box<dyn Future<Output = Response> + Send>>;

/// Answers the requests of the browser.
#[derive(Clone)]
pub struct Handler(Arc<dyn Fn(Request) -> Answer + Send + Sync>);

impl Handler {
    pub fn new<F, Fut>(handle: F) -> Self
    where
        F: Fn(Request) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = Response> + Send + 'static,
    {
        Self(Arc::new(move |request| Box::pin(handle(request))))
    }

    pub(crate) fn handle(&self, request: Request) -> Answer {
        (self.0)(request)
    }
}

/// How the requests of the browser reach the handler.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Transport {
    /// Over a socket of their own, at any time.
    #[default]
    Socket,
    /// As the answer to a call of the test, so only while the test waits for a browser. Every Puth instance
    /// supports this.
    Calls,
}

/// Reads a request as the server sends it: `{psuri, method, url, headers, data}` with the body as base64.
pub(crate) fn request(wire: &Value) -> Result<(String, Request)> {
    let invalid = |what: &str| Error::protocol(format!("the portal request has no valid {what}: {wire}"));
    let text = |key: &str| wire.get(key).and_then(Value::as_str).ok_or_else(|| invalid(key));

    let url: http::Uri = text("url")?.parse().map_err(|_| invalid("url"))?;
    let mut request = http::Request::builder().method(text("method")?);

    let headers = wire.get("headers").and_then(Value::as_object);
    for (name, value) in headers.into_iter().flatten() {
        request = request.header(name, value.as_str().unwrap_or_default());
    }
    // The server leaves the host out, which is the one of the URL.
    if let (Some(authority), false) = (url.authority(), headers.is_some_and(|headers| headers.contains_key("host"))) {
        request = request.header(http::header::HOST, authority.as_str());
    }

    let body = BASE64.decode(wire.get("data").and_then(Value::as_str).unwrap_or_default()).map_err(|_| invalid("data"))?;

    Ok((text("psuri")?.to_owned(), request.uri(url).body(body).map_err(|_| invalid("headers"))?))
}

/// Writes a response as the server reads it, with the body as base64 and every value of a repeated header.
pub(crate) fn response(psuri: &str, response: Response) -> Value {
    let (parts, body) = response.into_parts();

    let mut headers = Map::new();
    for (name, value) in &parts.headers {
        let value = Value::from(String::from_utf8_lossy(value.as_bytes()).into_owned());
        match headers.entry(name.as_str()).or_insert_with(|| json!([])) {
            Value::Array(values) => values.push(value),
            _ => unreachable!("every entry is an array"),
        }
    }

    json!({
        "type": "PortalResponse",
        "psuri": psuri,
        "status": parts.status.as_u16(),
        "headers": headers,
        "body": BASE64.encode(body),
    })
}

/// The answer for a request that the handler could not answer, which fails in the browser.
pub(crate) fn failure(psuri: &str, message: &str) -> Value {
    json!({ "type": "PortalResponse", "psuri": psuri, "error": { "reason": "Failed", "message": message } })
}
