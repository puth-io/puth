use std::future::{Future, IntoFuture};
use std::pin::Pin;
use std::task::{Context, Poll};

use crate::Result;

pub(crate) type BoxFuture<T> = Pin<Box<dyn Future<Output = T> + Send>>;

/// Work that starts once it is awaited. Awaiting panics when it fails; [`result`](Self::result) returns the error.
#[must_use = "this does nothing until it is awaited"]
pub struct Pending<T> {
    future: BoxFuture<Result<T>>,
}

impl<T> Pending<T> {
    pub(crate) fn new(future: impl Future<Output = Result<T>> + Send + 'static) -> Self {
        Self { future: Box::pin(future) }
    }

    /// Returns the error instead of panicking.
    pub async fn result(self) -> Result<T> {
        self.future.await
    }
}

impl<T> IntoFuture for Pending<T> {
    type Output = T;
    type IntoFuture = OrPanic<T>;

    fn into_future(self) -> Self::IntoFuture {
        OrPanic(self.future)
    }
}

/// The future of an awaited [`Pending`] or [`Chain`](crate::Chain).
pub struct OrPanic<T>(BoxFuture<Result<T>>);

impl<T> Future for OrPanic<T> {
    type Output = T;

    fn poll(mut self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<T> {
        self.0.as_mut().poll(context).map(|result| result.unwrap_or_else(|error| panic!("{error}")))
    }
}
