//! Browser tests of a Laravel application. The application of the test answers the requests of its browsers, so
//! a browser sees the sessions, the database and the fakes of the test.
//!
//! ```ignore
//! use laravel::testing::prelude::*;
//! use puth::laravel::prelude::*;
//!
//! #[puth::test]
//! async fn the_welcome_page_renders(app: Application, browser: Browser) {
//!     browser.visit("/").assert_see("Laravel").await;
//! }
//! ```

use std::net::{Ipv4Addr, SocketAddr};

use ::laravel::Application;
use ::laravel::axum::body::{Body, to_bytes};
use ::laravel::axum::extract::ConnectInfo;
use tower::ServiceExt;

use crate::portal::{Handler, Request, Response};
use crate::test::Test;
use crate::CreateBrowser;

pub mod prelude {
    pub use super::BrowserExt;
    pub use crate::Browser;
}

pub trait BrowserExt {
    /// Starts another browser for the test, for example for a second user. Options go before the await:
    /// `app.browser().viewport(1280, 720).await`.
    ///
    /// # Panics
    ///
    /// Panics outside of a `#[puth::test]`.
    #[track_caller]
    fn browser(&self) -> CreateBrowser;
}

impl BrowserExt for Application {
    #[track_caller]
    fn browser(&self) -> CreateBrowser {
        crate::test::browser()
    }
}

/// The test of the given path, with the application answering the requests to its `APP_URL`.
pub fn test(application: &Application, path: &str) -> Test {
    let url = application.config().app.url.clone();
    let application = application.clone();

    Test::new(path).application(url, Handler::new(move |request| handle(application.clone(), request)))
}

/// Passes the request to the router of the application, as its server does.
async fn handle(application: Application, request: Request) -> Response {
    if let Err(error) = application.boot().await {
        return failed(format!("The application failed to boot: {error}"));
    }

    let mut request = request.map(Body::from);
    request.extensions_mut().insert(ConnectInfo(SocketAddr::from((Ipv4Addr::LOCALHOST, 0))));

    let response = application.into_router().oneshot(request).await.unwrap_or_else(|never| match never {});
    let (parts, body) = response.into_parts();

    match to_bytes(body, usize::MAX).await {
        Ok(body) => Response::from_parts(parts, body.to_vec()),
        Err(error) => failed(format!("The response body could not be read: {error}")),
    }
}

fn failed(message: String) -> Response {
    let mut response = Response::new(message.into_bytes());
    *response.status_mut() = http::StatusCode::INTERNAL_SERVER_ERROR;
    response
}
