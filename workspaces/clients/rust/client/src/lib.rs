//! Browser testing with [Puth](https://puth.io).
//!
//! Calls on a [`Browser`] are lazy: they build a [`Chain`] that runs in order once it is awaited and stops at the
//! first step that fails.
//!
//! ```no_run
//! # async fn example() {
//! use puth::Context;
//!
//! let context = Context::create("http://127.0.0.1:7345").await;
//! let browser = context.create_browser().await;
//!
//! browser.visit("https://example.com").assert_see("Example Domain").await;
//! let heading = browser.text("h1").await;
//!
//! context.destroy().await;
//! # }
//! ```
//!
//! Puth is a testing tool, so awaiting panics when a step fails, with the step and the line that added it. Call
//! `.result()` before awaiting to get a [`Result`] instead.

mod browser;
mod context;
mod error;
#[rustfmt::skip]
mod generated {
    mod browser;
}
#[cfg(feature = "laravel")]
pub mod laravel;
mod pending;
pub mod portal;
mod remote;
mod socket;
pub mod test;

pub use browser::{Browser, Chain};
pub use context::{Context, CreateBrowser, CreateContext};
pub use error::{Error, ErrorKind, Result};
pub use pending::{OrPanic, Pending};
pub use puth_macros::test;
pub use remote::Representation;
