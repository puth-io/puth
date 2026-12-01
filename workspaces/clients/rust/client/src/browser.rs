use std::future::IntoFuture;
use std::panic::Location;

use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use crate::remote::{self, Representation, Resolved};
use crate::{Context, OrPanic, Pending, Result};

/// A page of a browser.
///
/// Every method starts a [`Chain`], so calls can follow each other before they are awaited:
/// `browser.visit("/").assert_see("Welcome").await`.
#[derive(Clone)]
pub struct Browser {
    context: Context,
    representation: Representation,
}

impl Browser {
    pub(crate) fn new(context: Context, representation: Representation) -> Self {
        Self { context, representation }
    }

    pub fn representation(&self) -> &Representation {
        &self.representation
    }

    fn chain(&self) -> Chain {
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
}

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

    #[track_caller]
    fn step(mut self, name: &'static str, function: &'static str, parameters: Vec<Value>) -> Self {
        self.steps.push(Step { name, function, parameters, location: Location::caller() });
        self
    }

    /// Ends the chain with a step that returns a value.
    #[track_caller]
    fn value<T: DeserializeOwned>(self, name: &'static str, function: &'static str, parameters: Vec<Value>) -> Pending<T> {
        let chain = self.step(name, function, parameters);
        let (label, location) = chain.steps.last().map(|step| (step.label(), step.location)).expect("just added");

        Pending::new(async move {
            chain
                .run()
                .await
                .and_then(Resolved::into_value)
                .and_then(remote::from_value)
                .map_err(|error| error.at(label, location))
        })
    }

    /// Runs the steps and returns what the last one returned.
    async fn run(self) -> Result<Resolved> {
        let mut last = Resolved::Empty;

        for step in self.steps {
            let label = step.label();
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

// The methods below are written by hand until the client generator covers Rust. Each one exists on Browser, where
// it starts a chain, and on Chain, where it continues one.

impl Browser {
    #[track_caller]
    pub fn visit(&self, url: impl Into<String>) -> Chain {
        self.chain().visit(url)
    }

    #[track_caller]
    pub fn type_(&self, selector: impl Into<String>, text: impl Into<String>) -> Chain {
        self.chain().type_(selector, text)
    }

    #[track_caller]
    pub fn press(&self, button: impl Into<String>) -> Chain {
        self.chain().press(button)
    }

    #[track_caller]
    pub fn set_content(&self, html: impl Into<String>) -> Chain {
        self.chain().set_content(html)
    }

    #[track_caller]
    pub fn click(&self, selector: impl Into<String>) -> Chain {
        self.chain().click(selector)
    }

    #[track_caller]
    pub fn assert_title(&self, title: impl Into<String>) -> Chain {
        self.chain().assert_title(title)
    }

    #[track_caller]
    pub fn assert_see(&self, text: impl Into<String>) -> Chain {
        self.chain().assert_see(text)
    }

    #[track_caller]
    pub fn quit(&self) -> Chain {
        self.chain().quit()
    }

    #[track_caller]
    pub fn url(&self) -> Pending<String> {
        self.chain().url()
    }

    #[track_caller]
    pub fn title(&self) -> Pending<String> {
        self.chain().title()
    }

    #[track_caller]
    pub fn text(&self, selector: impl Into<String>) -> Pending<String> {
        self.chain().text(selector)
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

    #[track_caller]
    pub fn type_(self, selector: impl Into<String>, text: impl Into<String>) -> Self {
        self.step("type_", "type", vec![json!(selector.into()), json!(text.into())])
    }

    #[track_caller]
    pub fn press(self, button: impl Into<String>) -> Self {
        self.step("press", "press", vec![json!(button.into())])
    }

    #[track_caller]
    pub fn set_content(self, html: impl Into<String>) -> Self {
        self.step("set_content", "setContent", vec![json!(html.into())])
    }

    #[track_caller]
    pub fn click(self, selector: impl Into<String>) -> Self {
        self.step("click", "click", vec![json!(selector.into())])
    }

    #[track_caller]
    pub fn assert_title(self, title: impl Into<String>) -> Self {
        self.step("assert_title", "assertTitle", vec![json!(title.into())])
    }

    #[track_caller]
    pub fn assert_see(self, text: impl Into<String>) -> Self {
        self.step("assert_see", "assertSee", vec![json!(text.into())])
    }

    #[track_caller]
    pub fn quit(self) -> Self {
        self.step("quit", "quit", vec![])
    }

    #[track_caller]
    pub fn url(self) -> Pending<String> {
        self.value("url", "url", vec![])
    }

    #[track_caller]
    pub fn title(self) -> Pending<String> {
        self.value("title", "title", vec![])
    }

    #[track_caller]
    pub fn text(self, selector: impl Into<String>) -> Pending<String> {
        self.value("text", "text", vec![json!(selector.into())])
    }
}
