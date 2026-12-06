//! For the tests of the browser methods, which each call a method once so that it passes and once so that it fails.

use puth::Browser;

/// A browser with a short timeout, so that a call that is meant to fail does so quickly.
pub async fn browser() -> Browser {
    puth::test::browser().timeout(750).await
}

/// Awaits a chain or a value that has to fail, with the given text in its message.
#[macro_export]
macro_rules! fails {
    ($call:expr, $message:expr $(,)?) => {{
        match $call.result().await {
            Ok(_) => panic!("{} should have failed", stringify!($call)),
            Err(error) => assert!(error.to_string().contains($message), "{error}"),
        }
    }};
}
