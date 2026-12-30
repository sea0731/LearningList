use std::path::Path;

use super::*;

#[test]
fn the_server_is_next_to_the_app() {
    let exe = Path::new(r"C:\Users\me\AppData\Local\LearningList\learninglist.exe");
    assert_eq!(
        server_path(exe),
        Path::new(r"C:\Users\me\AppData\Local\LearningList").join(SERVER_FILE)
    );
}

#[test]
fn the_file_name_matches_the_bundled_sidecar() {
    let conf: serde_json::Value =
        serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
    let bins = conf["bundle"]["externalBin"].as_array().unwrap();
    assert!(
        bins.iter().any(|b| b == "binaries/learninglist-mcp"),
        "{bins:?}"
    );
    assert!(SERVER_FILE.starts_with("learninglist-mcp"));
}

#[test]
fn reports_whether_it_is_installed() {
    let info = mcp_server_info().unwrap();
    assert!(info.path.ends_with(SERVER_FILE));
}
