use super::*;

#[test]
fn app_info_has_name_and_version() {
    let info = app_info();
    assert_eq!(info.name, "LearningList");
    assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
}

#[test]
fn app_info_serializes_for_the_ui() {
    let json = serde_json::to_value(app_info()).unwrap();
    assert_eq!(json["name"], "LearningList");
    assert!(json["version"].is_string());
}
