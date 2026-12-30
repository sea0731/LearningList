//! Asking the running app to make a change (the server itself never writes the database).
//!
//! One request per connection to the app's named pipe: a JSON line out, a JSON line back. The
//! app's side is `src-tauri/src/mcp_bridge.rs`; the pipe name must match its `PIPE_PREFIX`.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader};

use crate::db::Problem;

/// Start of the app's pipe name; the Windows user name follows.
pub const PIPE_PREFIX: &str = r"\\.\pipe\learninglist-mcp-";
/// A bit longer than the app waits for its UI.
const REPLY_TIMEOUT: Duration = Duration::from_secs(75);
const MAX_REPLY_BYTES: u64 = 64 * 1024;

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

#[derive(Debug, Serialize)]
struct Request<'a> {
    tool: &'a str,
    args: &'a serde_json::Value,
}

#[derive(Debug, Deserialize)]
struct Reply {
    ok: bool,
    message: String,
}

/// Sends one request over `stream` and reads the answer.
pub async fn exchange<S>(stream: S, tool: &str, args: &serde_json::Value) -> Result<String, Problem>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let lost = |e: std::io::Error| Problem(format!("Lost the connection to LearningList: {e}"));
    let (read, mut write) = tokio::io::split(stream);
    let mut line = serde_json::to_string(&Request { tool, args })
        .map_err(|e| Problem(format!("Couldn't write the request: {e}")))?;
    line.push('\n');
    write.write_all(line.as_bytes()).await.map_err(lost)?;
    write.flush().await.map_err(lost)?;

    let mut answer = String::new();
    let mut reader = BufReader::new(read.take(MAX_REPLY_BYTES));
    let read_reply = reader.read_line(&mut answer);
    match tokio::time::timeout(REPLY_TIMEOUT, read_reply).await {
        Err(_) => return Err(Problem("LearningList didn't answer in time.".into())),
        Ok(result) => result.map_err(lost)?,
    };
    let reply: Reply = serde_json::from_str(answer.trim()).map_err(|_| {
        Problem("LearningList gave an answer this server doesn't understand.".into())
    })?;
    if reply.ok {
        Ok(reply.message)
    } else {
        Err(Problem(reply.message))
    }
}

/// Asks the running app to do `tool` with `args`; its answer, or why not.
#[cfg(windows)]
pub async fn send(tool: &str, args: &serde_json::Value) -> Result<String, Problem> {
    use tokio::net::windows::named_pipe::ClientOptions;
    // All pipe instances busy: wait a little
    const ERROR_PIPE_BUSY: i32 = 231;

    let name = pipe_name();
    let mut tries = 0;
    let pipe = loop {
        match ClientOptions::new().open(&name) {
            Ok(pipe) => break pipe,
            Err(e) if e.raw_os_error() == Some(ERROR_PIPE_BUSY) && tries < 40 => {
                tries += 1;
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return Err(Problem(
                    "LearningList isn't running. Changes go through the app: open it and try \
                     again. (Reading works without it.)"
                        .into(),
                ));
            }
            Err(e) => return Err(Problem(format!("Can't reach LearningList: {e}"))),
        }
    };
    exchange(pipe, tool, args).await
}

#[cfg(not(windows))]
pub async fn send(_tool: &str, _args: &serde_json::Value) -> Result<String, Problem> {
    Err(Problem("Changes only work on Windows.".into()))
}
