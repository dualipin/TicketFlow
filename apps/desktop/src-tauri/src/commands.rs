use crate::config::{save_config, AppConfig};
use crate::sidecars::{start_or_restart_cloudflared, SidecarState};
use crate::tray::open_control_window;
use crate::updater::{check_for_updates_inner, install_update_inner, UpdateStatus};
use local_ip_address::list_afinet_netifas;
use serde::Serialize;
use std::process::Command;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_autostart::ManagerExt;

#[derive(Debug, Clone, Serialize)]
pub struct DesktopStatus {
    pub app_version: String,
    pub port: u16,
    pub local_url: String,
    pub lan_urls: Vec<String>,
    pub data_dir: String,
    pub server_status: String,
    pub server_error: Option<String>,
    pub tunnel_status: String,
    pub tunnel_error: Option<String>,
    pub tunnel_urls: Vec<String>,
    pub has_tunnel_token: bool,
    pub autostart_enabled: bool,
    pub update: UpdateStatus,
}

fn collect_lan_urls(port: u16) -> Vec<String> {
    let mut urls = Vec::new();
    if let Ok(interfaces) = list_afinet_netifas() {
        for (_name, ip) in interfaces {
            if let std::net::IpAddr::V4(v4) = ip {
                if !v4.is_loopback() && !v4.is_link_local() {
                    let url = format!("http://{v4}:{port}");
                    if !urls.contains(&url) {
                        urls.push(url);
                    }
                }
            }
        }
    }
    urls
}

fn build_status(app: &AppHandle) -> Result<DesktopStatus, String> {
    let (data_dir, port, server_status, server_error, tunnel_status, tunnel_error, tunnel_urls) = {
        let state = app.state::<Mutex<SidecarState>>();
        let guard = state
            .lock()
            .map_err(|_| "Estado de sidecars bloqueado".to_string())?;
        (
            guard.data_dir.clone(),
            guard.port,
            guard.server_status.clone(),
            guard.server_error.clone(),
            guard.tunnel_status.clone(),
            guard.tunnel_error.clone(),
            guard.tunnel_urls.clone(),
        )
    };

    let has_tunnel_token = {
        let cfg_state = app.state::<Mutex<AppConfig>>();
        let guard = cfg_state
            .lock()
            .map_err(|_| "Estado de configuración bloqueado".to_string())?;
        guard
            .cloudflare_tunnel_token
            .as_deref()
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false)
    };

    let update = {
        let upd_state = app.state::<Mutex<UpdateStatus>>();
        let guard = upd_state
            .lock()
            .map_err(|_| "Estado de actualización bloqueado".to_string())?;
        guard.clone()
    };

    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);

    Ok(DesktopStatus {
        app_version: app.package_info().version.to_string(),
        port,
        local_url: format!("http://localhost:{port}"),
        lan_urls: collect_lan_urls(port),
        data_dir: data_dir.to_string_lossy().to_string(),
        server_status,
        server_error,
        tunnel_status,
        tunnel_error,
        tunnel_urls,
        has_tunnel_token,
        autostart_enabled,
        update,
    })
}

#[tauri::command]
pub fn get_status(app: AppHandle) -> Result<DesktopStatus, String> {
    build_status(&app)
}

fn strip_wrapping_quotes(s: &str) -> &str {
    s.trim().trim_matches(|c| c == '"' || c == '\'')
}

fn is_valid_tunnel_token(candidate: &str) -> bool {
    candidate.starts_with("ey")
        && candidate.len() >= 40
        && candidate
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'=' | b'_' | b'-'))
}

fn normalize_tunnel_token(raw: &str) -> Result<Option<String>, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }

    let parts: Vec<&str> = trimmed
        .split_whitespace()
        .map(strip_wrapping_quotes)
        .filter(|s| !s.is_empty())
        .collect();

    let mut candidate: Option<&str> = None;

    for pair in parts.windows(2) {
        if pair[0] == "--token" || pair[0] == "install" {
            candidate = Some(pair[1]);
            break;
        }
    }

    if candidate.is_none() {
        candidate = parts
            .iter()
            .copied()
            .find(|part| part.starts_with("ey") && part.len() >= 40);
    }

    if candidate.is_none() && parts.len() == 1 {
        candidate = Some(parts[0]);
    }

    match candidate {
        Some(tok) if is_valid_tunnel_token(tok) => Ok(Some(tok.to_string())),
        _ => Err(
            "Token inválido. Pega el token largo que empieza con 'ey...' o el comando completo de Cloudflare Zero Trust (ej. cloudflared.exe service install eyJh...)."
                .to_string(),
        ),
    }
}

#[tauri::command]
pub fn save_tunnel_token(app: AppHandle, token: String) -> Result<DesktopStatus, String> {
    let next_token = normalize_tunnel_token(&token)?;

    let data_dir = {
        let state = app.state::<Mutex<SidecarState>>();
        let mut guard = state
            .lock()
            .map_err(|_| "Estado de sidecars bloqueado".to_string())?;
        guard.tunnel_urls.clear();
        guard.data_dir.clone()
    };

    {
        let cfg_state = app.state::<Mutex<AppConfig>>();
        let mut guard = cfg_state
            .lock()
            .map_err(|_| "Estado de configuración bloqueado".to_string())?;
        guard.cloudflare_tunnel_token = next_token.clone();
        guard.tunnel_urls.clear();
        save_config(&data_dir, &guard)?;
    }

    start_or_restart_cloudflared(&app, next_token)?;
    build_status(&app)
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let manager = app.autolaunch();
    if enabled {
        manager
            .enable()
            .map_err(|e| format!("No se pudo activar inicio automático: {e}"))?;
    } else {
        manager
            .disable()
            .map_err(|e| format!("No se pudo desactivar inicio automático: {e}"))?;
    }
    Ok(manager.is_enabled().unwrap_or(enabled))
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle) -> Result<UpdateStatus, String> {
    check_for_updates_inner(&app).await
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    install_update_inner(&app).await
}

#[tauri::command]
pub fn open_data_folder(app: AppHandle) -> Result<(), String> {
    let data_dir = {
        let state = app.state::<Mutex<SidecarState>>();
        let guard = state
            .lock()
            .map_err(|_| "Estado de sidecars bloqueado".to_string())?;
        guard.data_dir.clone()
    };

    #[cfg(target_os = "windows")]
    Command::new("explorer.exe")
        .arg(&data_dir)
        .spawn()
        .map_err(|e| format!("No se pudo abrir la carpeta de datos: {e}"))?;

    #[cfg(not(target_os = "windows"))]
    let _ = data_dir;

    Ok(())
}

#[tauri::command]
pub fn open_control(app: AppHandle) -> Result<(), String> {
    open_control_window(&app)
}
