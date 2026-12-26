use crate::sidecars::{backup_database_before_update, shutdown_all_gracefully, SidecarState};
use chrono::Utc;
use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::UpdaterExt;

#[derive(Debug, Clone, Default, Serialize)]
pub struct UpdateStatus {
    pub checking: bool,
    pub installing: bool,
    pub available_version: Option<String>,
    pub notes: Option<String>,
    pub progress_percent: u8,
    pub error: Option<String>,
    pub last_checked: Option<String>,
}

fn emit_update_status(app: &AppHandle, snapshot: &UpdateStatus) {
    let _ = app.emit("update-status", snapshot.clone());
}

pub async fn check_for_updates_inner(app: &AppHandle) -> Result<UpdateStatus, String> {
    {
        let state = app.state::<Mutex<UpdateStatus>>();
        if let Ok(mut guard) = state.lock() {
            guard.checking = true;
            guard.error = None;
            emit_update_status(app, &guard);
        };
    }

    let updater = app
        .updater()
        .map_err(|e| format!("No se pudo inicializar el actualizador: {e}"))?;

    match updater.check().await {
        Ok(maybe_update) => {
            let now = Utc::now().to_rfc3339();
            let snapshot = {
                let state = app.state::<Mutex<UpdateStatus>>();
                let mut guard = state
                    .lock()
                    .map_err(|_| "Estado de actualizaciones bloqueado".to_string())?;
                guard.checking = false;
                guard.last_checked = Some(now);
                guard.error = None;

                if let Some(update) = maybe_update {
                    guard.available_version = Some(update.version.clone());
                    guard.notes = update.body.clone();
                } else {
                    guard.available_version = None;
                    guard.notes = None;
                }
                guard.clone()
            };

            if let Some(ref ver) = snapshot.available_version {
                if let Some(tray) = app.tray_by_id("main-tray") {
                    let _ = tray.set_tooltip(Some(&format!(
                        "TicketFlow — Actualización v{ver} disponible"
                    )));
                }
            }

            emit_update_status(app, &snapshot);
            Ok(snapshot)
        }
        Err(err) => {
            let msg = format!("Error al buscar actualizaciones: {err}");
            let snapshot = {
                let state = app.state::<Mutex<UpdateStatus>>();
                let mut guard = state
                    .lock()
                    .map_err(|_| "Estado de actualizaciones bloqueado".to_string())?;
                guard.checking = false;
                guard.error = Some(msg.clone());
                guard.clone()
            };
            emit_update_status(app, &snapshot);
            Err(msg)
        }
    }
}

pub async fn install_update_inner(app: &AppHandle) -> Result<(), String> {
    {
        let state = app.state::<Mutex<UpdateStatus>>();
        let mut guard = state
            .lock()
            .map_err(|_| "Estado de actualizaciones bloqueado".to_string())?;
        if guard.installing {
            return Err("Ya hay una actualización en curso.".to_string());
        }
        guard.installing = true;
        guard.progress_percent = 0;
        guard.error = None;
        emit_update_status(app, &guard);
    }

    let result: Result<(), String> = async {
        let updater = app
            .updater()
            .map_err(|e| format!("No se pudo inicializar el actualizador: {e}"))?;

        let update = updater
            .check()
            .await
            .map_err(|e| format!("Error consultando actualización: {e}"))?
            .ok_or_else(|| "No hay ninguna actualización disponible.".to_string())?;

        let app_for_progress = app.clone();
        let mut downloaded: usize = 0;
        let bytes = update
            .download(
                move |chunk_len, content_len| {
                    downloaded += chunk_len;
                    let pct = match content_len {
                        Some(total) if total > 0 => {
                            ((downloaded as f64 / total as f64) * 100.0).min(100.0) as u8
                        }
                        _ => 0,
                    };
                    let state = app_for_progress.state::<Mutex<UpdateStatus>>();
                    if let Ok(mut guard) = state.lock() {
                        guard.progress_percent = pct;
                        emit_update_status(&app_for_progress, &guard);
                    };
                },
                || {},
            )
            .await
            .map_err(|e| format!("Error descargando actualización: {e}"))?;

        let data_dir = {
            let state = app.state::<Mutex<SidecarState>>();
            let guard = state
                .lock()
                .map_err(|_| "Estado de sidecars bloqueado".to_string())?;
            guard.data_dir.clone()
        };
        let current_version = app.package_info().version.to_string();

        shutdown_all_gracefully(app).await;
        backup_database_before_update(&data_dir, &current_version)?;

        update
            .install(&bytes)
            .map_err(|e| format!("Error instalando actualización: {e}"))?;

        app.restart();
    }
    .await;

    if let Err(ref msg) = result {
        let state = app.state::<Mutex<UpdateStatus>>();
        if let Ok(mut guard) = state.lock() {
            guard.installing = false;
            guard.error = Some(msg.clone());
            emit_update_status(app, &guard);
        };
    }

    result
}

pub fn spawn_periodic_update_checker(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(15)).await;
        let _ = check_for_updates_inner(&app).await;

        loop {
            tokio::time::sleep(Duration::from_secs(4 * 3600)).await;
            let _ = check_for_updates_inner(&app).await;
        }
    });
}
