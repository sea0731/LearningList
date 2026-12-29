use super::*;
use crate::secrets::MemoryStore;
use wiremock::matchers::{body_string_contains, header, method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

const CLIENT_ID: &str = "123-abc.apps.googleusercontent.com";

fn endpoints(server: &MockServer) -> Endpoints {
    Endpoints {
        auth: format!("{}/auth", server.uri()),
        token: format!("{}/token", server.uri()),
        revoke: format!("{}/revoke", server.uri()),
        api: format!("{}/youtube/v3", server.uri()),
    }
}

fn secrets_with_client() -> Secrets {
    let secrets = Secrets(Box::new(MemoryStore::default()));
    save_client(&secrets, &GoogleSession::default(), CLIENT_ID, "shh").unwrap();
    secrets
}

fn google<'a>(server: &MockServer, secrets: &'a Secrets, session: &'a GoogleSession) -> Google<'a> {
    Google {
        http: reqwest::Client::new(),
        endpoints: endpoints(server),
        secrets,
        session,
    }
}

fn token_answer(access: &str, refresh: Option<&str>) -> ResponseTemplate {
    let mut v =
        serde_json::json!({"access_token": access, "expires_in": 3599, "token_type": "Bearer"});
    if let Some(r) = refresh {
        v["refresh_token"] = r.into();
    }
    ResponseTemplate::new(200).set_body_json(v)
}

/// Plays the browser: reads the sign-in address and comes back to the app with a code.
fn browser(answer: &'static str) -> impl FnOnce(&str) -> Result<(), String> {
    move |url: &str| {
        let url = url::Url::parse(url).unwrap();
        let q: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
        assert_eq!(q["client_id"], CLIENT_ID);
        assert_eq!(q["scope"], SCOPE);
        assert_eq!(q["code_challenge_method"], "S256");
        assert!(q["redirect_uri"].starts_with("http://127.0.0.1:"));
        let back = match answer {
            "code" => format!("{}/?state={}&code=the-code", q["redirect_uri"], q["state"]),
            "wrong-state" => format!("{}/?state=other&code=the-code", q["redirect_uri"]),
            _ => format!(
                "{}/?error=access_denied&state={}",
                q["redirect_uri"], q["state"]
            ),
        };
        tokio::spawn(async move {
            // A favicon request first, as browsers do; it must not end the sign-in
            let base = back.split("/?").next().unwrap().to_string();
            let _ = reqwest::get(format!("{base}/favicon.ico")).await;
            let page = reqwest::get(back).await.unwrap().text().await.unwrap();
            assert!(page.contains("LearningList"));
        });
        Ok(())
    }
}

#[tokio::test]
async fn connects_through_the_browser_with_pkce_and_keeps_the_refresh_token() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/token"))
        .and(body_string_contains("grant_type=authorization_code"))
        .and(body_string_contains("code=the-code"))
        .and(body_string_contains("code_verifier="))
        .and(body_string_contains("client_secret=shh"))
        .respond_with(token_answer("access-1", Some("refresh-1")))
        .mount(&server)
        .await;
    let secrets = secrets_with_client();
    let session = GoogleSession::default();

    google(&server, &secrets, &session)
        .connect(browser("code"), Duration::from_secs(10))
        .await
        .unwrap();

    assert_eq!(
        secrets
            .0
            .get(SecretName::GoogleRefreshToken)
            .unwrap()
            .as_deref(),
        Some("refresh-1")
    );
    assert_eq!(session.get().as_deref(), Some("access-1"));
}

#[tokio::test]
async fn a_cancelled_or_foreign_answer_does_not_connect() {
    let server = MockServer::start().await;
    let secrets = secrets_with_client();
    let session = GoogleSession::default();
    let g = google(&server, &secrets, &session);

    assert!(matches!(
        g.connect(browser("denied"), Duration::from_secs(10)).await,
        Err(YoutubeError::Cancelled { .. })
    ));
    assert!(matches!(
        g.connect(browser("wrong-state"), Duration::from_secs(10))
            .await,
        Err(YoutubeError::AuthFailed { .. })
    ));
    // Nobody comes back
    assert!(matches!(
        g.connect(|_| Ok(()), Duration::from_millis(200)).await,
        Err(YoutubeError::Cancelled { .. })
    ));
    assert_eq!(secrets.0.get(SecretName::GoogleRefreshToken).unwrap(), None);
}

#[tokio::test]
async fn needs_the_client_first() {
    let server = MockServer::start().await;
    let secrets = Secrets(Box::new(MemoryStore::default()));
    let session = GoogleSession::default();
    assert_eq!(
        google(&server, &secrets, &session)
            .connect(|_| Ok(()), Duration::from_secs(1))
            .await,
        Err(YoutubeError::NoClient)
    );
    assert!(save_client(&secrets, &session, "not-a-client-id", "x").is_err());
}

#[tokio::test]
async fn refreshes_the_token_and_retries_once_on_401() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/token"))
        .and(body_string_contains("grant_type=refresh_token"))
        .and(body_string_contains("refresh_token=refresh-1"))
        .respond_with(token_answer("fresh", None))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/youtube/v3/channels"))
        .and(query_param("mine", "true"))
        .and(header("authorization", "Bearer fresh"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "items": [{"snippet": {"title": "Sea's channel"}}]
        })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/youtube/v3/channels"))
        .respond_with(ResponseTemplate::new(401))
        .mount(&server)
        .await;
    let secrets = secrets_with_client();
    secrets
        .0
        .set(SecretName::GoogleRefreshToken, "refresh-1")
        .unwrap();
    let session = GoogleSession::default();
    // An old access token Google no longer accepts
    session.set("stale".into(), Some(3600));

    let channel = google(&server, &secrets, &session).channel().await.unwrap();
    assert_eq!(channel.title, "Sea's channel");
    assert_eq!(session.get().as_deref(), Some("fresh"));
}

#[tokio::test]
async fn an_expired_refresh_token_means_connect_again() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/token"))
        .respond_with(ResponseTemplate::new(400).set_body_json(serde_json::json!({
            "error": "invalid_grant", "error_description": "Token has been expired or revoked."
        })))
        .mount(&server)
        .await;
    let secrets = secrets_with_client();
    secrets
        .0
        .set(SecretName::GoogleRefreshToken, "old")
        .unwrap();
    let session = GoogleSession::default();

    assert!(matches!(
        google(&server, &secrets, &session).channel().await,
        Err(YoutubeError::NotConnected { .. })
    ));
    assert_eq!(secrets.0.get(SecretName::GoogleRefreshToken).unwrap(), None);
}

#[tokio::test]
async fn maps_api_errors() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/youtube/v3/channels"))
        .respond_with(ResponseTemplate::new(403).set_body_json(serde_json::json!({
            "error": {"message": "quota", "errors": [{"reason": "quotaExceeded"}]}
        })))
        .mount(&server)
        .await;
    let secrets = secrets_with_client();
    let session = GoogleSession::default();
    session.set("ok".into(), Some(3600));
    assert!(matches!(
        google(&server, &secrets, &session).channel().await,
        Err(YoutubeError::QuotaExceeded { .. })
    ));
}

#[tokio::test]
async fn disconnect_revokes_and_forgets() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/revoke"))
        .and(body_string_contains("token=refresh-1"))
        .respond_with(ResponseTemplate::new(200))
        .expect(1)
        .mount(&server)
        .await;
    let secrets = secrets_with_client();
    secrets
        .0
        .set(SecretName::GoogleRefreshToken, "refresh-1")
        .unwrap();
    let session = GoogleSession::default();
    session.set("a".into(), None);

    google(&server, &secrets, &session)
        .disconnect()
        .await
        .unwrap();
    assert_eq!(secrets.0.get(SecretName::GoogleRefreshToken).unwrap(), None);
    assert_eq!(session.get(), None);
}

fn connected() -> (Secrets, GoogleSession) {
    let secrets = secrets_with_client();
    let session = GoogleSession::default();
    session.set("ok".into(), Some(3600));
    (secrets, session)
}

fn item(video_id: &str, title: &str, owner: Option<&str>, privacy: &str) -> serde_json::Value {
    let mut snippet = serde_json::json!({"title": title, "resourceId": {"videoId": video_id}});
    if let Some(o) = owner {
        snippet["videoOwnerChannelTitle"] = o.into();
    }
    serde_json::json!({"snippet": snippet, "status": {"privacyStatus": privacy}})
}

#[tokio::test]
async fn lists_my_playlists_across_pages() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/youtube/v3/playlists"))
        .and(query_param("mine", "true"))
        .and(query_param("pageToken", "p2"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "items": [{"id": "PLb", "snippet": {"title": "Second"}, "contentDetails": {"itemCount": 3}}]
        })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/youtube/v3/playlists"))
        .and(query_param("mine", "true"))
        .and(query_param("maxResults", "50"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "nextPageToken": "p2",
            "items": [{"id": "PLa", "snippet": {"title": " First "}, "contentDetails": {"itemCount": 10}}]
        })))
        .mount(&server)
        .await;
    let (secrets, session) = connected();

    let lists = google(&server, &secrets, &session)
        .my_playlists()
        .await
        .unwrap();
    assert_eq!(
        lists,
        vec![
            PlaylistSummary {
                id: "PLa".into(),
                title: "First".into(),
                video_count: 10
            },
            PlaylistSummary {
                id: "PLb".into(),
                title: "Second".into(),
                video_count: 3
            },
        ]
    );
}

#[tokio::test]
async fn reads_a_playlist_in_order_without_deleted_or_private_videos() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/youtube/v3/playlists"))
        .and(query_param("id", "PLx"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "items": [{"id": "PLx", "snippet": {"title": "Rust course", "channelTitle": "Teacher"}}]
        })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/youtube/v3/playlistItems"))
        .and(query_param("playlistId", "PLx"))
        .and(query_param("pageToken", "next"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "items": [item("ccccccccccc", "Three", Some("Teacher"), "public")]
        })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/youtube/v3/playlistItems"))
        .and(query_param("playlistId", "PLx"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "nextPageToken": "next",
            "items": [
                item("aaaaaaaaaaa", "One", Some("Teacher"), "public"),
                item("ddddddddddd", "Deleted video", None, "privacyStatusUnspecified"),
                item("eeeeeeeeeee", "Private video", None, "private"),
                item("bbbbbbbbbbb", "Two", Some("Guest"), "unlisted"),
            ]
        })))
        .mount(&server)
        .await;
    let (secrets, session) = connected();

    let list = google(&server, &secrets, &session)
        .playlist("PLx")
        .await
        .unwrap();
    assert_eq!(list.title, "Rust course");
    assert_eq!(list.channel, "Teacher");
    assert_eq!(list.skipped, 2);
    let ids: Vec<_> = list.videos.iter().map(|v| v.video_id.as_str()).collect();
    assert_eq!(ids, ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"]);
    assert_eq!(list.videos[1].channel, "Guest");
}

#[tokio::test]
async fn an_unknown_or_malformed_playlist_is_not_found() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/youtube/v3/playlists"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({"items": []})))
        .mount(&server)
        .await;
    let (secrets, session) = connected();
    let g = google(&server, &secrets, &session);

    assert!(matches!(
        g.playlist("PLgone").await,
        Err(YoutubeError::NotFound { .. })
    ));
    assert!(matches!(
        g.playlist("bad id&x=1").await,
        Err(YoutubeError::NotFound { .. })
    ));
    assert!(is_playlist_id("PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf"));
    assert!(!is_playlist_id("a"));
}

#[test]
fn pkce_challenge_matches_the_rfc_example() {
    // RFC 7636, appendix B
    assert_eq!(
        pkce_challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
        "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
    );
}
