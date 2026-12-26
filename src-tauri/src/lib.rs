mod commands;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(commands::selftest::SelfTest::from_env())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::selftest::selftest_mode,
            commands::selftest::selftest_report,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
