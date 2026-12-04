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
//!
//! `browser.login_as(&user)` makes the requests of a browser those of the user, as `acting_as` does for a request
//! of a test. It needs nothing in the application.

use std::collections::HashMap;
use std::net::{Ipv4Addr, SocketAddr};
use std::panic::Location;
use std::sync::{Arc, Mutex, PoisonError};

use ::laravel::Application;
use ::laravel::auth::Authenticatable;
use ::laravel::axum::body::{Body, to_bytes};
use ::laravel::axum::extract::ConnectInfo;
use http::header::COOKIE;
use laravel_http::auth::RequestUser;
use serde_json::json;
use tower::ServiceExt;

use crate::portal::{Handler, Request, Response};
use crate::test::Test;
use crate::{Browser, Chain, CreateBrowser};

pub mod prelude {
    pub use super::{BrowserExt, LoginAs};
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

/// Logs a browser in without the login form of the application: `browser.login_as(&user).visit("/dashboard")`.
pub trait LoginAs {
    /// Makes the requests of the browser those of the user, like `acting_as` does for a request of a test.
    ///
    /// This is not a login in the session, so the logout of the application does not end it.
    /// [`logout`](Self::logout) does.
    ///
    /// # Panics
    ///
    /// Panics for a browser that is not answered by an `Application`.
    #[track_caller]
    fn login_as<U: Authenticatable>(self, user: &U) -> Chain;

    /// Ends what [`login_as`](Self::login_as) started. A login in the session of the browser stays.
    #[track_caller]
    fn logout(self) -> Chain;
}

impl LoginAs for &Browser {
    #[track_caller]
    fn login_as<U: Authenticatable>(self, user: &U) -> Chain {
        self.chain().login_as(user)
    }

    #[track_caller]
    fn logout(self) -> Chain {
        LoginAs::logout(self.chain())
    }
}

impl LoginAs for Chain {
    #[track_caller]
    fn login_as<U: Authenticatable>(self, user: &U) -> Chain {
        let (url, logins) = application(&self, "login_as");
        let cookie = json!({ "name": LOGIN_COOKIE, "value": logins.add(user.clone()), "url": url, "httpOnly": true });

        self.step("login_as", "setCookie", vec![json!([cookie])])
    }

    #[track_caller]
    fn logout(self) -> Chain {
        let (url, _) = application(&self, "logout");

        self.step("logout", "deleteCookie", vec![json!([{ "name": LOGIN_COOKIE, "url": url }])])
    }
}

/// The URL of the application that answers the browser of the chain, and the logins of its test.
#[track_caller]
fn application(chain: &Chain, method: &str) -> (String, Arc<Logins>) {
    let context = chain.context();

    match (context.base_url(), context.handler().and_then(Handler::state::<Logins>)) {
        (Some(url), Some(logins)) => (url.to_owned(), logins),
        _ => panic!(
            "{method} needs a browser of a #[puth::test] that takes an Application\n\nat {}",
            Location::caller()
        ),
    }
}

/// The cookie that says which login a browser has. The application never sees it.
const LOGIN_COOKIE: &str = "puth_login";

type Login = Arc<dyn Fn(&mut http::Extensions) + Send + Sync>;

/// The users of the calls to `login_as` in a test, by the value of the cookie that each call gives its browser.
#[derive(Default)]
struct Logins {
    users: Mutex<HashMap<String, Login>>,
}

impl Logins {
    fn add<U: Authenticatable>(&self, user: U) -> String {
        let mut users = self.users.lock().unwrap_or_else(PoisonError::into_inner);
        let value = (users.len() + 1).to_string();
        users.insert(value.clone(), Arc::new(move |extensions| RequestUser::insert(extensions, user.clone())));

        value
    }

    /// Takes the login cookie off the request and makes the request the one of its user.
    fn apply(&self, request: &mut Request) {
        let Some(header) = request.headers().get(COOKIE).and_then(|header| header.to_str().ok()).map(str::to_owned) else {
            return;
        };
        let (login, cookies): (Vec<&str>, Vec<&str>) = header
            .split(';')
            .map(str::trim)
            .filter(|cookie| !cookie.is_empty())
            .partition(|cookie| cookie.split_once('=').is_some_and(|(name, _)| name == LOGIN_COOKIE));
        let Some((_, value)) = login.first().and_then(|cookie| cookie.split_once('=')) else {
            return;
        };

        match http::HeaderValue::from_str(&cookies.join("; ")) {
            Ok(cookies) if !cookies.is_empty() => request.headers_mut().insert(COOKIE, cookies),
            _ => request.headers_mut().remove(COOKIE),
        };

        let login = self.users.lock().unwrap_or_else(PoisonError::into_inner).get(value).cloned();
        if let Some(login) = login {
            login(request.extensions_mut());
        }
    }
}

/// The test of the given path, with the application answering the requests to its `APP_URL`.
pub fn test(application: &Application, path: &str) -> Test {
    let url = application.config().app.url.clone();
    let application = application.clone();
    let logins = Arc::new(Logins::default());
    let handler = Handler::new({
        let logins = Arc::clone(&logins);
        move |request| handle(application.clone(), Arc::clone(&logins), request)
    });

    Test::new(path).application(url, handler.with_state(logins))
}

/// Passes the request to the router of the application, as its server does.
async fn handle(application: Application, logins: Arc<Logins>, mut request: Request) -> Response {
    if let Err(error) = application.boot().await {
        return failed(format!("The application failed to boot: {error}"));
    }

    logins.apply(&mut request);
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
