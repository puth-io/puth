//! The portal socket: one connection to the Puth instance over which it sends the requests of the browser as they
//! happen, and receives their responses in any order.
//!
//! The socket is served by a task on the runtime of the test, next to the application it asks. So the browser is
//! answered whenever the test awaits, and waits while the test blocks its thread, like everything else on that
//! runtime.
//!
//! Messages are JSON text frames:
//!   server -> client  `{ type: 'ready' }`
//!   server -> client  `{ type: 'request', request }`
//!   server -> client  `{ type: 'cancel', psuri }`
//!   client -> server  `{ type: 'response', response }`

use std::collections::HashMap;

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::net::TcpStream;
use tokio::sync::mpsc;
use tokio::task::{AbortHandle, JoinHandle};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream};

use crate::portal::{self, Handler};
use crate::{Error, ErrorKind, Result};

/// The connection, which closes when this is dropped.
pub(crate) struct Socket {
    task: JoinHandle<()>,
}

impl Socket {
    /// Connects the context, and returns once the instance sends its requests here.
    pub(crate) async fn connect(base_url: &str, context: &str, handler: Handler) -> Result<Self> {
        let url = format!("{}/portal/socket?context={context}", base_url.replacen("http", "ws", 1));
        let (mut socket, _) = tokio_tungstenite::connect_async(&url).await.map_err(|error| failed(error.to_string()))?;

        // The instance sends its requests here from its first message on.
        match socket.next().await {
            Some(Ok(_)) => Ok(Self { task: tokio::spawn(serve(socket, handler)) }),
            Some(Err(error)) => Err(failed(error.to_string())),
            None => Err(failed("the instance closed the connection".to_owned())),
        }
    }
}

impl Drop for Socket {
    fn drop(&mut self) {
        self.task.abort();
    }
}

fn failed(message: String) -> Error {
    ErrorKind::Portal(format!(
        "the portal socket could not be connected, which needs a Puth instance with the portal-socket capability: {message}"
    ))
    .into()
}

async fn serve(mut socket: WebSocketStream<MaybeTlsStream<TcpStream>>, handler: Handler) {
    let (answer, mut answers) = mpsc::unbounded_channel::<(String, Value)>();
    let mut handling: HashMap<String, AbortHandle> = HashMap::new();

    loop {
        tokio::select! {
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
}

/// Answers one request. A handler that panics fails the request in the browser instead of leaving it waiting.
async fn handle(handler: Handler, message: Value, psuri: String, answer: mpsc::UnboundedSender<(String, Value)>) {
    let response = match portal::request(&message["request"]) {
        Ok(request) => match tokio::spawn(async move { handler.handle(request).await }).await {
            Ok(response) => portal::response(&psuri, response),
            Err(error) => portal::failure(&psuri, &format!("The portal handler panicked: {error}")),
        },
        Err(error) => portal::failure(&psuri, &error.message()),
    };

    let _ = answer.send((psuri, response));
}
