//! The portal socket: one connection to the Puth instance over which it sends the requests of the browser as they
//! happen, and receives their responses in any order.
//!
//! The socket has a thread and a runtime of its own. A test may block its thread, and Laravel runs tests on a
//! runtime with that one thread, so on the runtime of the test the browser would wait whenever the test does not
//! await.
//!
//! Messages are JSON text frames:
//!   server -> client  `{ type: 'ready' }`
//!   server -> client  `{ type: 'request', request }`
//!   server -> client  `{ type: 'cancel', psuri }`
//!   client -> server  `{ type: 'response', response }`

use std::collections::HashMap;
use std::thread::JoinHandle;

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::sync::{mpsc, oneshot};
use tokio::task::AbortHandle;
use tokio_tungstenite::tungstenite::Message;

use crate::portal::{self, Handler};
use crate::{Error, ErrorKind, Result};

/// The connection, which closes when this is dropped.
pub(crate) struct Socket {
    stop: Option<oneshot::Sender<()>>,
    thread: Option<JoinHandle<()>>,
}

impl Socket {
    /// Connects the context, and returns once the instance sends its requests here.
    pub(crate) async fn connect(base_url: &str, context: &str, handler: Handler) -> Result<Self> {
        let url = format!("{}/portal/socket?context={context}", base_url.replacen("http", "ws", 1));
        let (ready, connected) = oneshot::channel();
        let (stop, stopped) = oneshot::channel();

        let thread = std::thread::Builder::new()
            .name("puth-portal".to_owned())
            .spawn(move || {
                let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build();
                match runtime {
                    Ok(runtime) => runtime.block_on(serve(url, handler, ready, stopped)),
                    Err(error) => drop(ready.send(Err(error.to_string()))),
                }
            })
            .map_err(|error| failed(error.to_string()))?;

        match connected.await {
            Ok(Ok(())) => Ok(Self { stop: Some(stop), thread: Some(thread) }),
            Ok(Err(message)) => Err(failed(message)),
            Err(_) => Err(failed("its thread stopped".to_owned())),
        }
    }
}

impl Drop for Socket {
    fn drop(&mut self) {
        drop(self.stop.take());
        // The thread ends as soon as it sees the stop, so requests of a test never outlive it.
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

fn failed(message: String) -> Error {
    ErrorKind::Portal(format!("the portal socket could not be connected: {message}")).into()
}

async fn serve(url: String, handler: Handler, ready: oneshot::Sender<std::result::Result<(), String>>, mut stopped: oneshot::Receiver<()>) {
    let mut socket = match tokio_tungstenite::connect_async(&url).await {
        Ok((socket, _)) => socket,
        Err(error) => return drop(ready.send(Err(error.to_string()))),
    };

    // The instance sends its requests here from its first message on.
    match socket.next().await {
        Some(Ok(_)) => drop(ready.send(Ok(()))),
        Some(Err(error)) => return drop(ready.send(Err(error.to_string()))),
        None => return drop(ready.send(Err("the instance closed the connection".to_owned()))),
    }

    let (answer, mut answers) = mpsc::unbounded_channel::<(String, Value)>();
    let mut handling: HashMap<String, AbortHandle> = HashMap::new();

    loop {
        tokio::select! {
            _ = &mut stopped => break,
            Some((psuri, response)) = answers.recv() => {
                handling.remove(&psuri);
                let message = json!({ "type": "response", "response": response }).to_string();
                if socket.send(Message::text(message)).await.is_err() {
                    break;
                }
            }
            message = socket.next() => {
                let Some(Ok(message)) = message else { break };
                let Ok(message) = serde_json::from_str::<Value>(message.to_text().unwrap_or_default()) else { continue };

                match message["type"].as_str() {
                    Some("request") => {
                        let Some(psuri) = message["request"]["psuri"].as_str().map(str::to_owned) else { continue };
                        let task = tokio::spawn(handle(handler.clone(), message, psuri.clone(), answer.clone()));
                        handling.insert(psuri, task.abort_handle());
                    }
                    // The browser gave up on the request, so its response would go nowhere.
                    Some("cancel") => {
                        if let Some(task) = message["psuri"].as_str().and_then(|psuri| handling.remove(psuri)) {
                            task.abort();
                        }
                    }
                    _ => {}
                }
            }
        }
    }

    handling.values().for_each(AbortHandle::abort);
    let _ = socket.close(None).await;
}

/// Answers one request. A handler that panics fails the request in the browser instead of leaving it waiting.
async fn handle(handler: Handler, message: Value, psuri: String, answer: mpsc::UnboundedSender<(String, Value)>) {
    let response = match portal::request(&message["request"]) {
        Ok((_, request)) => match tokio::spawn(async move { handler.handle(request).await }).await {
            Ok(response) => portal::response(&psuri, response),
            Err(error) => portal::failure(&psuri, &format!("The portal handler panicked: {error}")),
        },
        Err(error) => portal::failure(&psuri, &error.message()),
    };

    let _ = answer.send((psuri, response));
}
