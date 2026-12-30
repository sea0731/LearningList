mod ai;
mod backup;
mod commands;
mod db;
mod export;
mod google;
mod hackmd;
mod mcp;
mod mcp_bridge;
mod secrets;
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
        .manage(secrets::Secrets::credential_manager())
        .manage(ai::Answers::default())
        .manage(google::GoogleSession::default())
        .manage(mcp_bridge::Bridge::default())
        .setup(|app| {
            // Before the UI opens the database: swap in a backup chosen with Restore
            match backup::apply_pending_restore(app.handle()) {
                Ok(true) => println!("restored a backup"),
                Ok(false) => {}
                Err(e) => eprintln!("restore failed: {e}"),
            }
            // Changes asked by AI clients through the MCP server (Step 29)
            mcp_bridge::start(app.handle().clone());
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
            export::export_save_markdown,
            mcp::mcp_server_info,
            mcp_bridge::mcp_reply,
            youtube::youtube_video_meta,
            ai::ai_key_status,
            ai::ai_key_save,
            ai::ai_key_remove,
            ai::ai_models,
            ai::ai_ask,
            ai::ai_cancel,
            hackmd::hackmd_status,
            hackmd::hackmd_connect,
            hackmd::hackmd_disconnect,
            hackmd::hackmd_me,
            hackmd::hackmd_notes,
            hackmd::hackmd_note,
            hackmd::hackmd_create,
            hackmd::hackmd_update,
            google::youtube_status,
            google::youtube_save_client,
            google::youtube_connect,
            google::youtube_channel,
            google::youtube_playlists,
            google::youtube_playlist,
            google::youtube_disconnect,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
