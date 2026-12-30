use std::time::Duration;

use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

use super::*;

/// Sends `line` to a connection served with `handle`, returns the reply line.
async fn exchange<F, Fut>(line: &str, handle: F) -> BridgeReply
where
    F: FnOnce(BridgeRequest) -> Fut + Send + 'static,
    Fut: std::future::Future<Output = BridgeReply> + Send,
{
    let (client, server) = tokio::io::duplex(4096);
    let served = tokio::spawn(async move { serve_connection(server, handle).await });
    let (read, mut write) = tokio::io::split(client);
    write.write_all(line.as_bytes()).await.unwrap();
    let mut reply = String::new();
    BufReader::new(read).read_line(&mut reply).await.unwrap();
    served.await.unwrap().unwrap();
    serde_json::from_str(&reply).unwrap()
}

#[tokio::test]
async fn hands_a_request_over_and_writes_the_answer() {
    let reply = exchange(
        "{\"tool\":\"mark_done\",\"args\":{\"video_id\":\"v1\"}}\n",
        |request| async move {
            assert_eq!(request.tool, "mark_done");
            assert_eq!(request.args["video_id"], "v1");
            BridgeReply {
                ok: true,
                message: "Marked done".into(),
            }
        },
    )
    .await;
    assert_eq!(
        reply,
        BridgeReply {
            ok: true,
            message: "Marked done".into()
        }
    );
}

#[tokio::test]
async fn answers_garbage_with_an_error() {
    let reply = exchange("not json\n", |_| async { panic!("not handed over") }).await;
    assert!(!reply.ok);
    assert!(reply.message.contains("Not a request"), "{}", reply.message);
}

#[tokio::test]
async fn waits_for_the_ui_and_gives_up_after_the_timeout() {
    let bridge = Bridge::default();
    let (id, rx) = bridge.register();
    assert!(bridge.answer(
        id,
        BridgeReply {
            ok: true,
            message: "done".into()
        }
    ));
    assert_eq!(
        bridge.wait(id, rx, Duration::from_secs(1)).await.message,
        "done"
    );

    let (late, rx) = bridge.register();
    assert_ne!(late, id);
    let reply = bridge.wait(late, rx, Duration::from_millis(20)).await;
    assert!(!reply.ok && reply.message.contains("in time"));
    // A late answer finds nobody
    assert!(!bridge.answer(late, BridgeReply::error("too late")));
}

#[test]
fn the_pipe_belongs_to_the_user() {
    let name = pipe_name();
    assert!(name.starts_with(PIPE_PREFIX), "{name}");
    assert!(
        !name[PIPE_PREFIX.len()..].contains(['\\', '/', ' ']),
        "{name}"
    );
}
