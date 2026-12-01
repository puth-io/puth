use std::fmt;
use std::panic::Location;

use serde_json::Value;

pub type Result<T> = std::result::Result<T, Error>;

/// Why a call failed, with the step that failed and where the test added it.
#[derive(Debug)]
pub struct Error {
    kind: ErrorKind,
    step: Option<String>,
    location: Option<&'static Location<'static>>,
}

#[derive(Debug)]
#[non_exhaustive]
pub enum ErrorKind {
    /// An assertion did not hold.
    Expectation {
        message: String,
        expected: Option<Value>,
        actual: Option<Value>,
    },
    /// The server could not run the call, for example because an element was not found.
    Server { code: Option<String>, message: String },
    /// The Puth instance could not be reached.
    Transport(reqwest::Error),
    /// The portal, which answers the requests of the browser, could not be set up.
    Portal(String),
    /// The server answered with something this client does not understand.
    Protocol(String),
}

impl Error {
    pub(crate) fn protocol(message: impl Into<String>) -> Self {
        ErrorKind::Protocol(message.into()).into()
    }

    pub(crate) fn at(mut self, step: String, location: &'static Location<'static>) -> Self {
        self.step.get_or_insert(step);
        self.location.get_or_insert(location);
        self
    }

    pub fn kind(&self) -> &ErrorKind {
        &self.kind
    }

    /// The step that failed, as it was called: `assert_see("Welcome")`.
    pub fn step(&self) -> Option<&str> {
        self.step.as_deref()
    }

    /// Where the test added the failed step.
    pub fn location(&self) -> Option<&'static Location<'static>> {
        self.location
    }

    /// The message without step and location.
    pub fn message(&self) -> String {
        match &self.kind {
            ErrorKind::Expectation { message, .. }
            | ErrorKind::Server { message, .. }
            | ErrorKind::Portal(message)
            | ErrorKind::Protocol(message) => message.clone(),
            ErrorKind::Transport(error) => format!("could not reach the Puth instance: {error}"),
        }
    }
}

impl From<ErrorKind> for Error {
    fn from(kind: ErrorKind) -> Self {
        Self { kind, step: None, location: None }
    }
}

impl From<reqwest::Error> for Error {
    fn from(error: reqwest::Error) -> Self {
        ErrorKind::Transport(error).into()
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match &self.step {
            Some(step) => write!(f, "{step} failed: {}", self.message())?,
            None => write!(f, "{}", self.message())?,
        }

        // A panic inside a future reports a line of this crate, so the line of the test is part of the message.
        match self.location {
            Some(location) => write!(f, "\n\nat {location}"),
            None => Ok(()),
        }
    }
}

impl std::error::Error for Error {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match &self.kind {
            ErrorKind::Transport(error) => Some(error),
            _ => None,
        }
    }
}
