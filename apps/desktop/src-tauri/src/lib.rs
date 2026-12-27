mod commands;
mod config;
mod sidecars;
mod tray;
mod updater;

use config::{load_config, resolve_data_dir, save_config};
use sidecars::{start_or_restart_cloudflared, start_server, wait_for_server_health, SidecarState};
use std::sync::Mutex;
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use updater::{spawn_periodic_update_checker, UpdateStatus};
use uuid::Uuid;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::show_main_window(app);
        }));
    }

    builder
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            let handle = app.handle();
            let data_dir = resolve_data_dir(handle);
            let mut cfg = load_config(&data_dir);

            if !cfg.auto_start_configured {
                if handle.autolaunch().enable().is_ok() {
                    cfg.auto_start_configured = true;
                    let _ = save_config(&data_dir, &cfg);
                }
            }

            let port = cfg.port;
            let token = cfg.cloudflare_tunnel_token.clone();
            let tunnel_urls = cfg.tunnel_urls.clone();
            let control_token = Uuid::new_v4().to_string();

            app.manage(Mutex::new(cfg));
            app.manage(Mutex::new(SidecarState::new(
                data_dir,
                port,
                control_token,
                tunnel_urls,
            )));
            app.manage(Mutex::new(UpdateStatus::default()));

            tray::create_tray(handle)?;

            if let Err(err) = start_server(handle) {
                let state = handle.state::<Mutex<SidecarState>>();
                if let Ok(mut guard) = state.lock() {
                    guard.server_status = "error".to_string();
                    guard.server_error = Some(err.clone());
                };
                let _ = handle.emit("server-error", err);
            } else {
                let wait_handle = handle.clone();
                tauri::async_runtime::spawn(async move {
                    match wait_for_server_health(port).await {
                        Ok(()) => {
                            {
                                let state = wait_handle.state::<Mutex<SidecarState>>();
                                if let Ok(mut guard) = state.lock() {
                                    guard.server_status = "online".to_string();
                                    guard.server_error = None;
                                };
                            }
                            let _ = wait_handle.emit("status-changed", ());

                            if let Some(window) = wait_handle.get_webview_window("main") {
                                if let Ok(url) = format!("http://127.0.0.1:{port}").parse() {
                                    let _ = window.navigate(url);
                                }
                            }
                        }
                        Err(err) => {
                            {
                                let state = wait_handle.state::<Mutex<SidecarState>>();
                                if let Ok(mut guard) = state.lock() {
                                    guard.server_status = "error".to_string();
                                    guard.server_error = Some(err.clone());
                                };
                            }
                            let _ = wait_handle.emit("status-changed", ());
                            let _ = wait_handle.emit("server-error", err);
                        }
                    }
                });
            }

            if token.as_deref().map(str::trim).is_some_and(|t| !t.is_empty()) {
                let _ = start_or_restart_cloudflared(handle, token);
            }

            spawn_periodic_update_checker(handle.clone());

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_status,
            commands::save_tunnel_token,
            commands::set_autostart,
            commands::check_for_updates,
            commands::install_update,
            commands::open_data_folder,
            commands::open_control,
        ])
        .run(tauri::generate_context!())
        .expect("error while running TicketFlow desktop application");
}
