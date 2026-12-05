use std::panic::Location;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::portal::Handler;
use crate::socket::Socket;
use crate::remote::{self, Representation, Resolved};
use crate::pending::BoxFuture;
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
    /// Whether the instance names the browser of a portal request, which older ones do not.
    names_browsers: bool,
    /// Kept for as long as the context is used, and closed with its last clone.
    _socket: Option<Socket>,
}

impl Context {
    /// Creates a context on the Puth instance at the given URL.
    #[track_caller]
    pub fn create(base_url: impl Into<String>) -> CreateContext {
        let create = CreateContext {
            base_url: base_url.into(),
            options: Map::new(),
            application: None,
            location: Location::caller(),
        };

        // The server records only when it is asked to, and a test that is not recorded is missing in the GUI.
        create.snapshot(true)
    }

    /// Starts a browser and returns its first page: `context.create_browser().viewport(1280, 720).await`.
    #[track_caller]
    pub fn create_browser(&self) -> CreateBrowser {
        let context = self.clone();

        CreateBrowser::new(async move { Ok(context) }, "create_browser()", Location::caller())
    }

    /// Starts a browser with launch options, like `headless` and `defaultViewport`, and options for the returned
    /// [`Browser`], like `timeout`.
    #[track_caller]
    pub fn create_browser_with(&self, options: Value, browser_options: Value) -> Pending<Browser> {
        let context = self.clone();
        let location = Location::caller();

        Pending::new(async move {
            context.start_browser(options, browser_options).await.map_err(|error| error.at("create_browser()".to_owned(), location))
        })
    }

    async fn start_browser(&self, options: Value, browser_options: Value) -> Result<Browser> {
        match self.call(self.representation(), "createBrowserShim", vec![options, browser_options]).await? {
            Resolved::Object(representation) => Ok(Browser::new(self.clone(), representation)),
            other => Err(Error::protocol(format!("expected a browser, got {other:?}"))),
        }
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

    /// Whether a portal handler finds the [`BrowserId`](crate::portal::BrowserId) on its requests, which needs an
    /// instance with the `portal-browser-id` capability.
    pub fn names_browsers(&self) -> bool {
        self.inner.names_browsers
    }

    #[cfg_attr(not(feature = "laravel"), allow(dead_code))]
    pub(crate) fn handler(&self) -> Option<&Handler> {
        self.inner.application.as_ref().map(|(_, handler)| handler)
    }

    /// How many assertions passed on the server for this context.
    pub fn assertion_count(&self) -> u64 {
        self.inner.assertions.load(Ordering::Relaxed)
    }

    pub(crate) async fn call(&self, on: &Representation, function: &str, parameters: Vec<Value>) -> Result<Resolved> {
        let packet = json!({
            "context": self.inner.representation,
            "type": on.kind,
            "id": on.id,
            "function": function,
            "parameters": parameters,
        });

        let request = self.inner.http.patch(format!("{}/context/call", self.inner.base_url)).json(&packet);
        let response = checked(request.send().await?)?;

        let binary = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .is_some_and(|value| value.as_bytes().starts_with(b"application/octet-stream"));
        if binary {
            return Ok(Resolved::Bytes(response.bytes().await?.to_vec()));
        }

        let generic: Value = response.json().await?;
        self.inner.assertions.fetch_add(remote::assertions(&generic), Ordering::Relaxed);

        remote::resolve(generic)
    }
}

/// A context that is created once it is awaited. Awaiting panics when the instance can't be reached;
/// [`result`](Self::result) returns the error.
#[must_use = "the context is created once this is awaited"]
pub struct CreateContext {
    base_url: String,
    options: Map<String, Value>,
    application: Option<(String, Handler)>,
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
    ///
    /// The handler is asked on the runtime the context is created on, whenever that runtime is free: while the
    /// test awaits, not while it blocks its thread.
    pub fn portal(mut self, url: impl Into<String>, handler: Handler) -> Self {
        let url = url.into().trim_end_matches('/').to_owned();
        self.application = Some((url.clone(), handler));

        self.option("portal", true).option("supports", json!({ "portal": { "urlPrefixes": [url] } }))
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
                Some((_, handler)) => Some(Socket::connect(&base_url, &representation.id, handler.clone()).await?),
                None => None,
            };
            let names_browsers = match &self.application {
                Some(_) => {
                    let health: Value = checked(http.get(format!("{base_url}/health")).send().await?)?.json().await?;
                    let capabilities = health.get("capabilities").and_then(Value::as_array);
                    capabilities.is_some_and(|capabilities| capabilities.iter().any(|name| name == "portal-browser-id"))
                }
                None => false,
            };

            Ok(Context {
                inner: Arc::new(Inner {
                    http,
                    base_url: base_url.clone(),
                    representation,
                    assertions: AtomicU64::new(0),
                    application: self.application,
                    names_browsers,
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

/// A browser that is started once it is awaited. Awaiting panics when it can't be started;
/// [`result`](Self::result) returns the error.
#[must_use = "the browser is started once this is awaited"]
pub struct CreateBrowser {
    context: BoxFuture<Result<Context>>,
    options: Map<String, Value>,
    browser_options: Map<String, Value>,
    step: &'static str,
    location: &'static Location<'static>,
}

impl CreateBrowser {
    pub(crate) fn new(
        context: impl Future<Output = Result<Context>> + Send + 'static,
        step: &'static str,
        location: &'static Location<'static>,
    ) -> Self {
        Self { context: Box::pin(context), options: Map::new(), browser_options: Map::new(), step, location }
            .viewport(1280, 720)
    }

    /// Whether the browser runs without a window. On by default.
    pub fn headless(self, headless: bool) -> Self {
        self.option("headless", headless)
    }

    /// The size of the page in pixels, 1280x720 by default.
    pub fn viewport(self, width: u32, height: u32) -> Self {
        self.option("defaultViewport", json!({ "width": width, "height": height }))
    }

    /// Sets a launch option of the browser, as Puppeteer names it.
    pub fn option(mut self, key: impl Into<String>, value: impl Serialize) -> Self {
        // Values that can't be JSON are a mistake in the test, and the builder has no error to return them in.
        let value = serde_json::to_value(value).expect("the option can't be sent as JSON");
        self.options.insert(key.into(), value);
        self
    }

    /// How long a call waits for what it needs, like an element or a text, in milliseconds. 3000 by default.
    pub fn timeout(self, milliseconds: u64) -> Self {
        self.browser_option("timeout", milliseconds)
    }

    /// What a timeout that is passed to a call, like `wait_for_with("#done", Some(5))`, is multiplied with to get
    /// milliseconds. 1 by default; 1000 makes those timeouts seconds.
    pub fn timeout_multiplier(self, multiplier: u64) -> Self {
        self.browser_option("timeoutMultiplier", multiplier)
    }

    /// The selector that every selector of a call is searched in. `body` by default.
    pub fn resolver_prefix(self, prefix: impl Into<String>) -> Self {
        // The server replaces the resolver as a whole, so this repeats its other defaults.
        self.browser_option("resolver", json!({ "prefix": prefix.into(), "finder": "puth", "elements": {} }))
    }

    /// Whether the window grows to the size of the page before the screenshot of a failed test. On by default.
    pub fn fit_on_failure(self, fit: bool) -> Self {
        self.browser_option("fitOnFailure", fit)
    }

    /// Whether a call waits until its element can be used, for example until nothing covers it. On by default.
    pub fn actionability(self, actionability: bool) -> Self {
        self.browser_option("actionability", actionability)
    }

    /// Sets an option of the returned [`Browser`], as the server names it.
    pub fn browser_option(mut self, key: impl Into<String>, value: impl Serialize) -> Self {
        let value = serde_json::to_value(value).expect("the option can't be sent as JSON");
        self.browser_options.insert(key.into(), value);
        self
    }

    /// Returns the error instead of panicking.
    pub async fn result(self) -> Result<Browser> {
        async { self.context.await?.start_browser(Value::Object(self.options), Value::Object(self.browser_options)).await }
            .await
            .map_err(|error| error.at(self.step.to_owned(), self.location))
    }
}

impl IntoFuture for CreateBrowser {
    type Output = Browser;
    type IntoFuture = crate::OrPanic<Browser>;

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

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::Context;

    // The server records only what asks for it, apart from a server in debug mode, which a test can't tell apart.
    #[test]
    fn a_context_asks_to_be_recorded_unless_it_is_told_not_to() {
        assert_eq!(Context::create("http://puth").options["snapshot"], json!(true));
        assert_eq!(Context::create("http://puth").test("name", "group").options["snapshot"], json!(true));
        assert_eq!(Context::create("http://puth").snapshot(false).options["snapshot"], json!(false));
    }
}
