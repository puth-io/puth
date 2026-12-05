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
//! `browser.acting_as(&user)` makes the requests of a browser those of the user, as `acting_as` does for a request
//! of a test, and `browser.guest()` those of nobody again. It needs nothing in the application.

use std::collections::HashMap;
use std::net::{Ipv4Addr, SocketAddr};
use std::panic::Location;
use std::sync::{Arc, Mutex, PoisonError};

use ::laravel::Application;
use ::laravel::auth::Authenticatable;
use ::laravel::axum::body::{Body, to_bytes};
use ::laravel::axum::extract::ConnectInfo;
use laravel_http::auth::RequestUser;
use tower::ServiceExt;

use crate::portal::{BrowserId, Handler, Request, Response};
use crate::test::Test;
use crate::{Browser, Chain, CreateBrowser, ErrorKind};

pub mod prelude {
    pub use super::{BrowserExt, ActingAs};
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

/// Makes a browser a user without the login form of the application:
/// `browser.acting_as(&user).visit("/dashboard")`.
pub trait ActingAs {
    /// Makes the requests of the browser those of the user, like `acting_as` does for a request of a test.
    ///
    /// This is not a login in the session, so the logout of the application does not end it.
    /// [`guest`](Self::guest) does.
    ///
    /// # Panics
    ///
    /// Panics for a browser that is not answered by an `Application`.
    #[track_caller]
    fn acting_as<U: Authenticatable>(self, user: &U) -> Chain;

    /// Makes the requests of the browser those of nobody again, which ends what [`acting_as`](Self::acting_as)
    /// started. A login in the session of the browser stays.
    #[track_caller]
    fn guest(self) -> Chain;
}

impl ActingAs for &Browser {
    #[track_caller]
    fn acting_as<U: Authenticatable>(self, user: &U) -> Chain {
        self.chain().acting_as(user)
    }

    #[track_caller]
    fn guest(self) -> Chain {
        ActingAs::guest(self.chain())
    }
}

impl ActingAs for Chain {
    #[track_caller]
    fn acting_as<U: Authenticatable>(self, user: &U) -> Chain {
        let (logins, names_browsers) = application(&self, "acting_as");
        let (browser, user) = (self.browser_id().to_owned(), user.clone());

        self.local("acting_as", move || {
            if !names_browsers {
                return Err(ErrorKind::Portal(
                    "acting_as needs a Puth instance with the portal-browser-id capability, which tells the test which \
                     browser sent a request"
                        .to_owned(),
                )
                .into());
            }
            logins.add(browser, user);

            Ok(())
        })
    }

    #[track_caller]
    fn guest(self) -> Chain {
        let (logins, _) = application(&self, "guest");
        let browser = self.browser_id().to_owned();

        self.local("guest", move || {
            logins.remove(&browser);

            Ok(())
        })
    }
}

/// The logins of the test of the chain, and whether its instance names the browser of a request.
#[track_caller]
fn application(chain: &Chain, method: &str) -> (Arc<Logins>, bool) {
    let context = chain.context();

    match context.handler().and_then(Handler::state::<Logins>) {
        Some(logins) => (logins, context.names_browsers()),
        None => panic!(
            "{method} needs a browser of a #[puth::test] that takes an Application\n\nat {}",
            Location::caller()
        ),
    }
}

type Login = Arc<dyn Fn(&mut http::Extensions) + Send + Sync>;

/// The users that the browsers of a test are logged in as, by the id of the browser. A page or frame of a browser
/// has the id of that browser, so a login holds for all of them.
#[derive(Default)]
struct Logins {
    users: Mutex<HashMap<String, Login>>,
}

impl Logins {
    fn add<U: Authenticatable>(&self, browser: String, user: U) {
        let login: Login = Arc::new(move |extensions| RequestUser::insert(extensions, user.clone()));

        self.users.lock().unwrap_or_else(PoisonError::into_inner).insert(browser, login);
    }

    fn remove(&self, browser: &str) {
        self.users.lock().unwrap_or_else(PoisonError::into_inner).remove(browser);
    }

    /// Makes the request the one of the user that its browser is logged in as.
    fn apply(&self, request: &mut Request) {
        let Some(BrowserId(browser)) = request.extensions().get::<BrowserId>().cloned() else {
            return;
        };

        let login = self.users.lock().unwrap_or_else(PoisonError::into_inner).get(&browser).cloned();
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
