//! What a `#[puth::test]` does around its body: it gives the test its browsers and ends their context when the
//! test returned or panicked.

use std::any::Any;
use std::future::{Future, poll_fn};
use std::panic::{AssertUnwindSafe, Location, catch_unwind, resume_unwind};
use std::sync::Arc;

use tokio::sync::OnceCell;

use crate::portal::{Handler, Transport};
use crate::{Browser, Context, Pending, Result};

tokio::task_local! {
    static CURRENT: Arc<Scope>;
}

/// The test that is running, and how its browsers reach the application under test.
pub struct Test {
    name: String,
    group: String,
    instance: String,
    application: Option<(String, Handler)>,
    transport: Transport,
}

impl Test {
    /// A test by its path, like `tests::checkout::the_cart_is_emptied`.
    pub fn new(path: &str) -> Self {
        let (group, name) = path.rsplit_once("::").unwrap_or(("", path));

        Self {
            name: name.to_owned(),
            group: group.to_owned(),
            instance: std::env::var("PUTH_INSTANCE_URL").unwrap_or_else(|_| "http://127.0.0.1:7345".to_owned()),
            application: None,
            // For comparing both while the socket is new.
            transport: match std::env::var("PUTH_PORTAL").as_deref() {
                Ok("calls") => Transport::Calls,
                _ => Transport::Socket,
            },
        }
    }

    /// Answers the requests of the browsers to the given URL with the handler, and resolves paths like
    /// `visit("/login")` against that URL.
    pub fn application(mut self, url: impl Into<String>, handler: Handler) -> Self {
        self.application = Some((url.into(), handler));
        self
    }
}

struct Scope {
    test: Test,
    /// Created with the first browser, so a test without one never reaches the Puth instance.
    context: OnceCell<Context>,
}

impl Scope {
    async fn context(&self) -> Result<&Context> {
        self.context
            .get_or_try_init(|| async {
                let context = Context::create(&self.test.instance).test(&self.test.name, &self.test.group);

                match &self.test.application {
                    Some((url, handler)) => {
                        context.portal(url, handler.clone()).portal_transport(self.test.transport).result().await
                    }
                    None => context.result().await,
                }
            })
            .await
    }
}

/// Whether what a test returned means that it failed.
pub trait Outcome {
    fn failed(&self) -> bool;
}

impl Outcome for () {
    fn failed(&self) -> bool {
        false
    }
}

impl<T, E> Outcome for std::result::Result<T, E> {
    fn failed(&self) -> bool {
        self.is_err()
    }
}

/// Runs the body of a test. Browsers the body creates belong to one context, which is marked as failed when the
/// body panicked or returned an error, and destroyed either way.
pub async fn run<F>(test: Test, body: F) -> F::Output
where
    F: Future,
    F::Output: Outcome,
{
    let scope = Arc::new(Scope { test, context: OnceCell::new() });
    let result = CURRENT.scope(Arc::clone(&scope), unwinding(body)).await;

    if let Some(context) = scope.context.get() {
        let failed = result.as_ref().map_or(true, Outcome::failed);
        // The test has its outcome already, so a failed teardown is reported next to it instead of replacing it.
        if let Err(error) = teardown(context, failed).await {
            eprintln!("puth: the context of the test could not be ended: {error}");
        }
    }

    result.unwrap_or_else(|panic| resume_unwind(panic))
}

async fn teardown(context: &Context, failed: bool) -> Result<()> {
    if failed {
        context.test_failed().result().await?;
    }

    context.destroy().result().await
}

/// The future with a panic of it as an error, so the teardown runs before the panic goes on.
async fn unwinding<F: Future>(future: F) -> std::result::Result<F::Output, Box<dyn Any + Send>> {
    let mut future = std::pin::pin!(future);

    poll_fn(|context| match catch_unwind(AssertUnwindSafe(|| future.as_mut().poll(context))) {
        Ok(poll) => poll.map(Ok),
        Err(panic) => std::task::Poll::Ready(Err(panic)),
    })
    .await
}

/// Starts a browser for the test that is running.
///
/// # Panics
///
/// Panics outside of a `#[puth::test]`.
#[track_caller]
pub fn browser() -> Pending<Browser> {
    let location = Location::caller();
    let scope = CURRENT.try_with(Arc::clone).unwrap_or_else(|_| {
        panic!("a browser needs the test to be a #[puth::test], which ends the browser with the test\n\nat {location}")
    });

    Pending::new(async move {
        async { scope.context().await?.create_browser().result().await }
            .await
            .map_err(|error| error.at("browser()".to_owned(), location))
    })
}

/// Runs a test that has no runtime of its own.
pub fn block_on<F: Future>(future: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("the test runtime couldn't be created")
        .block_on(future)
}
