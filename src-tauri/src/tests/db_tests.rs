use super::*;

#[test]
fn db_file_matches_the_url() {
    assert_eq!(DB_URL.strip_prefix("sqlite:"), Some(DB_FILE));
}

#[test]
fn every_migration_file_is_registered_in_order() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("migrations");
    let mut files: Vec<String> = std::fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .filter(|n| n.ends_with(".sql"))
        .collect();
    files.sort();

    let list = migrations();
    assert_eq!(files.len(), list.len(), "migration files vs. registered");
    for (i, (file, m)) in files.iter().zip(&list).enumerate() {
        let expected_version = i as i64 + 1;
        assert_eq!(m.version, expected_version);
        assert!(
            file.starts_with(&format!("{expected_version:04}_")),
            "{file} should start with {expected_version:04}_"
        );
    }
}
