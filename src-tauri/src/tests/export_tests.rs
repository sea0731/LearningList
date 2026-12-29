use super::*;

#[test]
fn writes_a_markdown_file() {
    let dir = std::env::temp_dir().join(format!("ll-export-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("Rust 課程.MD");

    write_markdown(&file, "# Rust\n\n所有權").unwrap();
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "# Rust\n\n所有權");

    std::fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn refuses_other_files_and_relative_paths() {
    let dir = std::env::temp_dir();
    for name in ["notes.txt", "app.exe", "md", "notes.md.bat"] {
        assert!(write_markdown(&dir.join(name), "x").is_err(), "{name}");
    }
    assert!(write_markdown(Path::new("notes.md"), "x").is_err());
}
