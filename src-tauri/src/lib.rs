mod backup;
mod commands;
mod db;
mod youtube;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Remembers the window's size and position between starts
        .plugin(tauri_plugin_window_state::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_sql::Builder::new()
                .add_migrations(db::DB_URL, db::migrations())
                .build(),
        )
        .manage(commands::selftest::SelfTest::from_env())
        .setup(|app| {
            // Before the UI opens the database: swap in a backup chosen with Restore
            match backup::apply_pending_restore(app.handle()) {
                Ok(true) => println!("restored a backup"),
                Ok(false) => {}
                Err(e) => eprintln!("restore failed: {e}"),
            }
            Ok(())
        })
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::selftest::selftest_mode,
            commands::selftest::selftest_report,
            backup::backup_default_folder,
            backup::backup_prepare,
            backup::backup_list,
            backup::backup_prune,
            backup::backup_stage_restore,
            backup::backup_restart,
            youtube::youtube_video_meta,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
