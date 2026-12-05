use std::future::IntoFuture;
use std::panic::Location;
use std::sync::Arc;

use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use crate::remote::{self, Representation, Resolved};
use crate::{Context, Error, OrPanic, Pending, Result};

/// A page of a browser.
///
/// Every method starts a [`Chain`], so calls can follow each other before they are awaited:
/// `browser.visit("/").assert_see("Welcome").await`.
#[derive(Clone)]
pub struct Browser {
    context: Context,
    representation: Representation,
    /// The id the instance names this browser with on its portal requests. A page or frame of a browser is an
    /// object of its own on the instance, and keeps the id of the browser it came from.
    id: Arc<str>,
}

impl Browser {
    pub(crate) fn new(context: Context, representation: Representation) -> Self {
        let id = Arc::from(representation.id.as_str());

        Self { context, representation, id }
    }

    /// The id of the browser, which a portal handler finds on a request as [`portal::BrowserId`](crate::portal::BrowserId).
    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn representation(&self) -> &Representation {
        &self.representation
    }

    pub(crate) fn chain(&self) -> Chain {
        Chain { browser: self.clone(), steps: Vec::new() }
    }
}

/// Calls on a [`Browser`] that run in order once the chain is awaited. The chain stops at the first step that
/// fails. Awaiting panics with that step; [`result`](Self::result) returns the error.
///
/// A method that returns a value, like [`text`](Self::text), ends the chain with that value.
#[must_use = "a chain does nothing until it is awaited"]
pub struct Chain {
    browser: Browser,
    steps: Vec<Step>,
}

struct Step {
    name: &'static str,
    function: &'static str,
    parameters: Vec<Value>,
    location: &'static Location<'static>,
    /// What a step does in the test process instead of calling the instance.
    local: Option<Local>,
}

type Local = Box<dyn FnOnce() -> Result<()> + Send>;

impl Step {
    /// The step as the test called it, with long parameters like HTML cut off.
    fn label(&self) -> String {
        let parameters = self.parameters.iter().map(|parameter| {
            let parameter = parameter.to_string();
            match parameter.char_indices().nth(80) {
                Some((end, _)) => format!("{}…", &parameter[..end]),
                None => parameter,
            }
        });

        format!("{}({})", self.name, parameters.collect::<Vec<_>>().join(", "))
    }
}

impl Chain {
    /// Returns the error of the step that failed instead of panicking.
    pub async fn result(self) -> Result<()> {
        self.run().await.map(drop)
    }

    #[cfg_attr(not(feature = "laravel"), allow(dead_code))]
    pub(crate) fn context(&self) -> &Context {
        &self.browser.context
    }

    #[track_caller]
    pub(crate) fn step(mut self, name: &'static str, function: &'static str, parameters: Vec<Value>) -> Self {
        self.steps.push(Step { name, function, parameters, location: Location::caller(), local: None });
        self
    }

    /// Adds a step that runs in the test process, in its place between the calls of the chain.
    #[track_caller]
    #[cfg_attr(not(feature = "laravel"), allow(dead_code))]
    pub(crate) fn local(mut self, name: &'static str, run: impl FnOnce() -> Result<()> + Send + 'static) -> Self {
        let local = Some(Box::new(run) as Local);
        self.steps.push(Step { name, function: "", parameters: Vec::new(), location: Location::caller(), local });
        self
    }

    #[cfg_attr(not(feature = "laravel"), allow(dead_code))]
    pub(crate) fn browser_id(&self) -> &str {
        self.browser.id()
    }

    /// Ends the chain with a step that returns a value.
    #[track_caller]
    pub(crate) fn returns<T: DeserializeOwned + 'static>(
        self,
        name: &'static str,
        function: &'static str,
        parameters: Vec<Value>,
    ) -> Pending<T> {
        self.end(name, function, parameters, |_, resolved| resolved.into_value().and_then(remote::from_value))
    }

    /// Ends the chain with a step that returns binary data, like a screenshot.
    #[track_caller]
    pub(crate) fn returns_bytes(self, name: &'static str, function: &'static str, parameters: Vec<Value>) -> Pending<Vec<u8>> {
        self.end(name, function, parameters, |_, resolved| match resolved {
            Resolved::Bytes(bytes) => Ok(bytes),
            other => Err(Error::protocol(format!("expected binary data, got {other:?}"))),
        })
    }

    /// Ends the chain with a step that returns another page or frame.
    #[track_caller]
    pub(crate) fn returns_browser(self, name: &'static str, function: &'static str, parameters: Vec<Value>) -> Pending<Browser> {
        let id = Arc::clone(&self.browser.id);

        self.end(name, function, parameters, move |context, resolved| match resolved {
            Resolved::Object(representation) => Ok(Browser { context, representation, id }),
            other => Err(Error::protocol(format!("expected a browser, got {other:?}"))),
        })
    }

    #[track_caller]
    fn end<T: 'static>(
        self,
        name: &'static str,
        function: &'static str,
        parameters: Vec<Value>,
        convert: impl FnOnce(Context, Resolved) -> Result<T> + Send + 'static,
    ) -> Pending<T> {
        let chain = self.step(name, function, parameters);
        let (label, location) = chain.steps.last().map(|step| (step.label(), step.location)).expect("just added");
        let context = chain.browser.context.clone();

        Pending::new(async move {
            chain.run().await.and_then(|resolved| convert(context, resolved)).map_err(|error| error.at(label, location))
        })
    }

    /// Runs the steps and returns what the last one returned.
    async fn run(self) -> Result<Resolved> {
        let mut last = Resolved::Empty;

        for step in self.steps {
            let label = step.label();
            if let Some(local) = step.local {
                local().map_err(|error| error.at(label, step.location))?;
                continue;
            }
            last = self
                .browser
                .context
                .call(&self.browser.representation, step.function, step.parameters)
                .await
                .map_err(|error| error.at(label, step.location))?;
        }

        Ok(last)
    }
}

impl IntoFuture for Chain {
    type Output = ();
    type IntoFuture = OrPanic<()>;

    fn into_future(self) -> Self::IntoFuture {
        Pending::new(self.result()).into_future()
    }
}

// Most methods are generated from the server into generated/browser.rs, which lists the ones it leaves out. The
// methods below need more than a call. Each one exists on Browser, where it starts a chain, and on Chain, where it
// continues one.

impl Browser {
    /// Opens a URL, or a path of the application under test.
    #[track_caller]
    pub fn visit(&self, url: impl Into<String>) -> Chain {
        self.chain().visit(url)
    }

    /// The value of an input, textarea or select.
    #[track_caller]
    pub fn value(&self, selector: impl Into<String>) -> Pending<String> {
        self.chain().value(selector)
    }

    /// Sets the value of an input, textarea or select without typing.
    #[track_caller]
    pub fn set_value(&self, selector: impl Into<String>, value: impl Into<String>) -> Chain {
        self.chain().set_value(selector, value)
    }
}

impl Chain {
    /// Opens a URL, or a path of the application under test.
    #[track_caller]
    pub fn visit(self, url: impl Into<String>) -> Self {
        let url = url.into();
        let url = match self.browser.context.base_url() {
            Some(base) if url.starts_with('/') => format!("{base}{url}"),
            _ => url,
        };

        self.step("visit", "visit", vec![json!(url)])
    }

    /// The value of an input, textarea or select.
    #[track_caller]
    pub fn value(self, selector: impl Into<String>) -> Pending<String> {
        self.returns("value", "value", vec![json!(selector.into())])
    }

    /// Sets the value of an input, textarea or select without typing.
    #[track_caller]
    pub fn set_value(self, selector: impl Into<String>, value: impl Into<String>) -> Self {
        self.step("set_value", "value", vec![json!(selector.into()), json!(value.into())])
    }
}
