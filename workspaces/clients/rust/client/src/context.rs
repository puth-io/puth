use std::panic::Location;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::portal::{self, Handler, Transport};
use crate::socket::Socket;
use crate::remote::{self, Representation, Resolved};
use crate::{Browser, Error, Pending, Result};

/// A test on a Puth instance. It owns the browsers the test creates and what the test recorded.
#[derive(Clone)]
pub struct Context {
    inner: Arc<Inner>,
}

struct Inner {
    http: reqwest::Client,
    base_url: String,
    representation: Representation,
    assertions: AtomicU64,
    application: Option<(String, Handler)>,
    /// Kept for as long as the context is used, and closed with its last clone.
    _socket: Option<Socket>,
}

impl Context {
    /// Creates a context on the Puth instance at the given URL.
    #[track_caller]
    pub fn create(base_url: impl Into<String>) -> CreateContext {
        CreateContext {
            base_url: base_url.into(),
            options: Map::new(),
            application: None,
            transport: Transport::default(),
            location: Location::caller(),
        }
    }

    /// Starts a browser and returns its first page.
    #[track_caller]
    pub fn create_browser(&self) -> Pending<Browser> {
        self.create_browser_with(json!({}), json!({}))
    }

    /// Starts a browser with launch options, like `headless` and `defaultViewport`, and options for the returned
    /// [`Browser`], like `timeout`.
    #[track_caller]
    pub fn create_browser_with(&self, options: Value, browser_options: Value) -> Pending<Browser> {
        let context = self.clone();
        let location = Location::caller();

        Pending::new(async move {
            match context.call(context.representation(), "createBrowserShim", vec![options, browser_options]).await {
                Ok(Resolved::Object(representation)) => Ok(Browser::new(context, representation)),
                Ok(other) => Err(Error::protocol(format!("expected a browser, got {other:?}"))),
                Err(error) => Err(error),
            }
            .map_err(|error| error.at("create_browser()".to_owned(), location))
        })
    }

    /// Closes the browsers of the context and ends its recording.
    #[track_caller]
    pub fn destroy(&self) -> Pending<()> {
        let context = self.clone();
        let location = Location::caller();

        Pending::new(async move {
            context
                .call(context.representation(), "destroy", vec![json!({})])
                .await
                .map(drop)
                .map_err(|error| error.at("destroy()".to_owned(), location))
        })
    }

    /// Marks the test of the context as failed, which is how the GUI lists it.
    #[track_caller]
    pub fn test_failed(&self) -> Pending<()> {
        let context = self.clone();
        let location = Location::caller();

        Pending::new(async move {
            context
                .call(context.representation(), "testFailed", vec![])
                .await
                .map(drop)
                .map_err(|error| error.at("test_failed()".to_owned(), location))
        })
    }

    /// The URL that paths like `visit("/login")` are resolved against.
    pub fn base_url(&self) -> Option<&str> {
        self.inner.application.as_ref().map(|(url, _)| url.as_str())
    }

    pub fn representation(&self) -> &Representation {
        &self.inner.representation
    }

    /// How many assertions passed on the server for this context.
    pub fn assertion_count(&self) -> u64 {
        self.inner.assertions.load(Ordering::Relaxed)
    }

    pub(crate) async fn call(&self, on: &Representation, function: &str, parameters: Vec<Value>) -> Result<Resolved> {
        let mut reply = self
            .patch("context/call", json!({
                "context": self.inner.representation,
                "type": on.kind,
                "id": on.id,
                "function": function,
                "parameters": parameters,
            }))
            .await?;

        // While a call is open, the server answers it with the requests of the browser. The answer to each
        // response is the next request, or what the call returned.
        loop {
            let generic = match reply {
                Reply::Bytes(bytes) => return Ok(Resolved::Bytes(bytes)),
                Reply::Json(generic) => generic,
            };
            self.inner.assertions.fetch_add(remote::assertions(&generic), Ordering::Relaxed);

            if generic.get("type").and_then(Value::as_str) != Some("ServerRequest") {
                return remote::resolve(generic);
            }

            let Some((_, handler)) = &self.inner.application else {
                return Err(Error::protocol("the server sent a request of the browser, but the context has no portal"));
            };
            let (psuri, request) = portal::request(&generic["value"]["request"])?;
            let response = portal::response(&psuri, handler.handle(request).await);

            reply = self.patch("portal/response", json!({ "context": self.inner.representation, "response": response })).await?;
        }
    }

    async fn patch(&self, path: &str, body: Value) -> Result<Reply> {
        let request = self.inner.http.patch(format!("{}/{path}", self.inner.base_url)).json(&body);
        let response = checked(request.send().await?)?;

        let binary = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .is_some_and(|value| value.as_bytes().starts_with(b"application/octet-stream"));

        Ok(match binary {
            true => Reply::Bytes(response.bytes().await?.to_vec()),
            false => Reply::Json(response.json().await?),
        })
    }
}

enum Reply {
    Json(Value),
    Bytes(Vec<u8>),
}

/// A context that is created once it is awaited. Awaiting panics when the instance can't be reached;
/// [`result`](Self::result) returns the error.
#[must_use = "the context is created once this is awaited"]
pub struct CreateContext {
    base_url: String,
    options: Map<String, Value>,
    application: Option<(String, Handler)>,
    transport: Transport,
    location: &'static Location<'static>,
}

impl CreateContext {
    /// Sets an option of the context, like `debug` or `timeouts`.
    pub fn option(mut self, key: impl Into<String>, value: impl Serialize) -> Self {
        // Values that can't be JSON are a mistake in the test, and the builder has no error to return them in.
        let value = serde_json::to_value(value).expect("the option can't be sent as JSON");
        self.options.insert(key.into(), value);
        self
    }

    /// Names the test, which is how the GUI lists the context.
    pub fn test(self, name: impl Into<String>, group: impl Into<String>) -> Self {
        let group = group.into();

        self.option("test", json!({ "name": name.into(), "group": group })).option("group", group)
    }

    /// Whether the context records what the test does, to view it in the GUI. On by default.
    pub fn snapshot(self, snapshot: bool) -> Self {
        self.option("snapshot", snapshot)
    }

    /// Answers the requests of the browser to the given URL with the handler instead of sending them to the
    /// network. Paths like `visit("/login")` are resolved against that URL.
    pub fn portal(mut self, url: impl Into<String>, handler: Handler) -> Self {
        let url = url.into().trim_end_matches('/').to_owned();
        self.application = Some((url.clone(), handler));

        self.option("portal", true).option("supports", json!({ "portal": { "urlPrefixes": [url] } }))
    }

    /// How the requests of the browser reach the handler of [`portal`](Self::portal).
    pub fn portal_transport(mut self, transport: Transport) -> Self {
        self.transport = transport;
        self
    }

    /// Returns the error instead of panicking.
    pub async fn result(self) -> Result<Context> {
        let base_url = self.base_url.trim_end_matches('/').to_owned();
        let location = self.location;

        async {
            let http = reqwest::Client::new();
            let response = checked(http.post(format!("{base_url}/context")).json(&self.options).send().await?)?;
            let representation: Representation = remote::from_value(response.json().await?)?;

            let socket = match &self.application {
                Some((_, handler)) if self.transport == Transport::Socket => {
                    Some(Socket::connect(&base_url, &representation.id, handler.clone()).await?)
                }
                _ => None,
            };

            Ok(Context {
                inner: Arc::new(Inner {
                    http,
                    base_url: base_url.clone(),
                    representation,
                    assertions: AtomicU64::new(0),
                    application: self.application,
                    _socket: socket,
                }),
            })
        }
        .await
        .map_err(|error: Error| error.at(format!("Context::create({base_url:?})"), location))
    }
}

impl IntoFuture for CreateContext {
    type Output = Context;
    type IntoFuture = crate::OrPanic<Context>;

    fn into_future(self) -> Self::IntoFuture {
        Pending::new(self.result()).into_future()
    }
}

fn checked(response: reqwest::Response) -> Result<reqwest::Response> {
    match response.status() {
        reqwest::StatusCode::OK => Ok(response),
        status => Err(Error::protocol(format!("the Puth instance answered with status {status}"))),
    }
}
