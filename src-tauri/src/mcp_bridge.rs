//! Changes asked by AI clients (Phase 10, Step 29).
//!
//! The MCP server (`mcp-server/`) only reads the database. To change something it connects to a
//! named pipe of this app, sends one request (a JSON line) and waits for one reply line. The app
//! hands the request to the UI (event `mcp-request`), which makes the change with the same code
//! as when you do it yourself (`src/features/mcp/`), and answers with the command `mcp_reply`.
//! So changes need the app to be open, and an open note shows the added text instead of being
//! overwritten.
//!
//! The pipe's name contains the Windows user name, and its default security lets only this user
//! (and administrators) write to it.

use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader};
use tokio::sync::oneshot;

/// Start of the pipe's name; the user name follows. The MCP server uses the same name.
pub const PIPE_PREFIX: &str = r"\\.\pipe\learninglist-mcp-";
/// The longest request line read (a note's added text is limited well below this).
pub const MAX_REQUEST_BYTES: u64 = 1024 * 1024;
/// How long the UI may take (adding a video asks YouTube for its title).
pub const ANSWER_TIMEOUT: Duration = Duration::from_secs(60);

/// The pipe of the current Windows user. `LEARNINGLIST_PIPE` overrides it (tests).
pub fn pipe_name() -> String {
    if let Ok(name) = std::env::var("LEARNINGLIST_PIPE") {
        return name;
    }
    let user = std::env::var("USERNAME").unwrap_or_default();
    let user: String = user
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    format!("{PIPE_PREFIX}{user}")
}

/// What the MCP server asks for.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct BridgeRequest {
    pub tool: String,
    #[serde(default)]
    pub args: serde_json::Value,
}

/// The answer: done (with a message for the AI) or not (with the reason).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct BridgeReply {
    pub ok: bool,
    pub message: String,
}

impl BridgeReply {
    pub fn error(message: impl Into<String>) -> Self {
        Self {
            ok: false,
            message: message.into(),
        }
    }
}

/// Requests waiting for the UI's answer.
#[derive(Default)]
pub struct Bridge {
    next_id: AtomicU64,
    waiting: Mutex<HashMap<u64, oneshot::Sender<BridgeReply>>>,
}

impl Bridge {
    /// A new request id, and where its answer will arrive.
    pub fn register(&self) -> (u64, oneshot::Receiver<BridgeReply>) {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed) + 1;
        let (tx, rx) = oneshot::channel();
        self.waiting.lock().unwrap().insert(id, tx);
        (id, rx)
    }

    /// The UI's answer to request `id`. False when nobody waits for it any more.
    pub fn answer(&self, id: u64, reply: BridgeReply) -> bool {
        match self.waiting.lock().unwrap().remove(&id) {
            Some(tx) => tx.send(reply).is_ok(),
            None => false,
        }
    }

    /// Gives up on request `id` (timed out).
    pub fn forget(&self, id: u64) {
        self.waiting.lock().unwrap().remove(&id);
    }

    /// Waits for the answer to `id`, at most `timeout`.
    pub async fn wait(
        &self,
        id: u64,
        rx: oneshot::Receiver<BridgeReply>,
        timeout: Duration,
    ) -> BridgeReply {
        match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(reply)) => reply,
            _ => {
                self.forget(id);
                BridgeReply::error("LearningList didn't answer in time. Try again.")
            }
        }
    }
}

/// Serves one connection: reads one request line, gets the answer from `handle`, writes it.
pub async fn serve_connection<S, F, Fut>(stream: S, handle: F) -> std::io::Result<()>
where
    S: AsyncRead + AsyncWrite + Unpin,
    F: FnOnce(BridgeRequest) -> Fut,
    Fut: std::future::Future<Output = BridgeReply>,
{
    let (read, mut write) = tokio::io::split(stream);
    let mut line = String::new();
    BufReader::new(read.take(MAX_REQUEST_BYTES))
        .read_line(&mut line)
        .await?;
    let reply = match serde_json::from_str::<BridgeRequest>(line.trim()) {
        Ok(request) => handle(request).await,
        Err(e) => BridgeReply::error(format!("Not a request LearningList understands: {e}")),
    };
    let mut out = serde_json::to_string(&reply).unwrap_or_else(|_| "{}".into());
    out.push('\n');
    write.write_all(out.as_bytes()).await?;
    write.flush().await
}

/// The UI's answer to a request from the MCP server.
#[tauri::command]
pub fn mcp_reply(bridge: tauri::State<'_, Bridge>, id: u64, ok: bool, message: String) -> bool {
    bridge.answer(id, BridgeReply { ok, message })
}

/// What the UI gets with the `mcp-request` event.
#[derive(Debug, Clone, Serialize)]
pub struct RequestEvent {
    pub id: u64,
    pub tool: String,
    pub args: serde_json::Value,
}

/// Listens on the pipe while the app runs (Windows only).
#[cfg(windows)]
pub fn start(app: tauri::AppHandle) {
    use tauri::{Emitter, Manager};
    use tokio::net::windows::named_pipe::ServerOptions;

    tauri::async_runtime::spawn(async move {
        let name = pipe_name();
        // first_pipe_instance: fails if another program already owns this name
        let mut server = match ServerOptions::new().first_pipe_instance(true).create(&name) {
            Ok(server) => server,
            Err(e) => {
                eprintln!("MCP changes are off: can't open {name}: {e}");
                return;
            }
        };
        loop {
            if let Err(e) = server.connect().await {
                eprintln!("MCP pipe: {e}");
                continue;
            }
            let connected = server;
            server = match ServerOptions::new().create(&name) {
                Ok(server) => server,
                Err(e) => {
                    eprintln!("MCP changes stopped: {e}");
                    return;
                }
            };
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let result = serve_connection(connected, |request| async {
                    let bridge = app.state::<Bridge>();
                    let (id, rx) = bridge.register();
                    let event = RequestEvent {
                        id,
                        tool: request.tool,
                        args: request.args,
                    };
                    if let Err(e) = app.emit("mcp-request", event) {
                        bridge.forget(id);
                        return BridgeReply::error(format!("LearningList couldn't take it: {e}"));
                    }
                    bridge.wait(id, rx, ANSWER_TIMEOUT).await
                })
                .await;
                if let Err(e) = result {
                    eprintln!("MCP pipe connection: {e}");
                }
            });
        }
    });
}

#[cfg(not(windows))]
pub fn start(_app: tauri::AppHandle) {}

#[cfg(test)]
#[path = "tests/mcp_bridge_tests.rs"]
mod tests;
