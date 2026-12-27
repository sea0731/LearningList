use super::*;

#[test]
fn writes_pretty_json() {
    let dir = std::env::temp_dir().join(format!("ll-selftest-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let out = dir.join("report.json");

    write_report(&out, &serde_json::json!({ "allPassed": true })).unwrap();

    let text = std::fs::read_to_string(&out).unwrap();
    assert!(text.contains("\"allPassed\": true"));
    std::fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn reports_a_folder_that_does_not_exist() {
    let out = std::env::temp_dir()
        .join("ll-no-such-dir-xyz")
        .join("r.json");
    let err = write_report(&out, &serde_json::json!({})).unwrap_err();
    assert!(err.contains("can't write"));
}
