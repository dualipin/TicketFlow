use crate::config::{save_config, AppConfig};
use chrono::Utc;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

pub struct SidecarState {
    pub data_dir: PathBuf,
    pub port: u16,
    pub control_token: String,
    pub server_child: Option<CommandChild>,
    pub cloudflared_child: Option<CommandChild>,
    pub server_status: String,
    pub server_error: Option<String>,
    pub tunnel_status: String,
    pub tunnel_error: Option<String>,
    pub tunnel_urls: Vec<String>,
}

impl SidecarState {
    pub fn new(
        data_dir: PathBuf,
        port: u16,
        control_token: String,
        tunnel_urls: Vec<String>,
    ) -> Self {
        Self {
            data_dir,
            port,
            control_token,
            server_child: None,
            cloudflared_child: None,
            server_status: "starting".to_string(),
            server_error: None,
            tunnel_status: "unconfigured".to_string(),
            tunnel_error: None,
            tunnel_urls,
        }
    }
}

fn extract_tunnel_urls(line: &str) -> Option<Vec<String>> {
    if !line.contains("Updated to new configuration") {
        return None;
    }

    let marker = "config=\"";
    let start_idx = line.find(marker)? + marker.len() - 1;
    let bytes = line.as_bytes();
    let mut end_idx = None;
    let mut escaped = false;

    for (offset, &b) in bytes[start_idx + 1..].iter().enumerate() {
        if escaped {
            escaped = false;
            continue;
        }
        if b == b'\\' {
            escaped = true;
            continue;
        }
        if b == b'"' {
            end_idx = Some(start_idx + 1 + offset);
            break;
        }
    }

    let quoted = &line[start_idx..=end_idx?];
    let inner_json: String = serde_json::from_str(quoted).ok()?;
    let parsed: serde_json::Value = serde_json::from_str(&inner_json).ok()?;
    let ingress = parsed.get("ingress")?.as_array()?;

    let mut urls = Vec::new();
    for rule in ingress {
        if let Some(raw_host) = rule.get("hostname").and_then(|v| v.as_str()) {
            let host = raw_host
                .trim()
                .trim_start_matches("https://")
                .trim_start_matches("http://")
                .trim_end_matches('/');
            if !host.is_empty() {
                let url = format!("https://{host}");
                if !urls.contains(&url) {
                    urls.push(url);
                }
            }
        }
    }

    Some(urls)
}

pub fn start_server(app: &AppHandle) -> Result<(), String> {
    let (data_dir, port, control_token) = {
        let state = app.state::<Mutex<SidecarState>>();
        let mut guard = state
            .lock()
            .map_err(|_| "Estado de sidecars bloqueado".to_string())?;
        if let Some(child) = guard.server_child.take() {
            let _ = child.kill();
        }
        guard.server_status = "starting".to_string();
        guard.server_error = None;
        (
            guard.data_dir.clone(),
            guard.port,
            guard.control_token.clone(),
        )
    };

    let sidecar_cmd = app
        .shell()
        .sidecar("ticketflow-server")
        .map_err(|e| format!("No se encontró ticketflow-server: {e}"))?
        .env("TICKETFLOW_DATA_DIR", data_dir.to_string_lossy().to_string())
        .env("HOST", "0.0.0.0")
        .env("PORT", port.to_string())
        .env("TICKETFLOW_CONTROL_TOKEN", control_token)
        .env("TICKETFLOW_STANDALONE", "1")
        .env("TICKETFLOW_VERSION", app.package_info().version.to_string());

    let (mut rx, child) = sidecar_cmd
        .spawn()
        .map_err(|e| format!("No se pudo iniciar ticketflow-server: {e}"))?;

    {
        let state = app.state::<Mutex<SidecarState>>();
        if let Ok(mut guard) = state.lock() {
            guard.server_child = Some(child);
        };
    }

    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut last_stderr = String::new();
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stderr(bytes) => {
                    let line = String::from_utf8_lossy(&bytes).trim().to_string();
                    if !line.is_empty() {
                        last_stderr = line;
                    }
                }
                CommandEvent::Error(err) => {
                    let state = handle.state::<Mutex<SidecarState>>();
                    if let Ok(mut guard) = state.lock() {
                        guard.server_status = "error".to_string();
                        guard.server_error = Some(err);
                    };
                    let _ = handle.emit("status-changed", ());
                }
                CommandEvent::Terminated(payload) => {
                    let state = handle.state::<Mutex<SidecarState>>();
                    if let Ok(mut guard) = state.lock() {
                        if guard.server_status != "stopped" {
                            guard.server_status = "error".to_string();
                            let code_str = payload
                                .code
                                .map(|c| c.to_string())
                                .unwrap_or_else(|| "desconocido".to_string());
                            guard.server_error = Some(if last_stderr.is_empty() {
                                format!("El servidor se detuvo inesperadamente (código {code_str}).")
                            } else {
                                last_stderr.clone()
                            });
                        }
                        guard.server_child = None;
                    };
                    let _ = handle.emit("status-changed", ());
                    break;
                }
                _ => {}
            }
        }
    });

    Ok(())
}

pub async fn wait_for_server_health(port: u16) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
        .map_err(|e| format!("Error creando cliente HTTP: {e}"))?;

    let url = format!("http://127.0.0.1:{port}/health");
    for _ in 0..75 {
        if let Ok(resp) = client.get(&url).send().await {
            if resp.status().is_success() {
                return Ok(());
            }
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }

    Err(format!(
        "El servidor local no respondió en http://127.0.0.1:{port}/health después de 15 segundos."
    ))
}

pub fn start_or_restart_cloudflared(
    app: &AppHandle,
    token: Option<String>,
) -> Result<(), String> {
    {
        let state = app.state::<Mutex<SidecarState>>();
        let mut guard = state
            .lock()
            .map_err(|_| "Estado de sidecars bloqueado".to_string())?;
        if let Some(child) = guard.cloudflared_child.take() {
            let _ = child.kill();
        }

        let clean = token.as_deref().map(str::trim).unwrap_or("");
        if clean.is_empty() {
            guard.tunnel_status = "unconfigured".to_string();
            guard.tunnel_error = None;
            guard.tunnel_urls.clear();
            drop(guard);
            let _ = app.emit("status-changed", ());
            return Ok(());
        }

        guard.tunnel_status = "connecting".to_string();
        guard.tunnel_error = None;
    }

    let clean_token = token.unwrap_or_default().trim().to_string();
    let sidecar_cmd = app
        .shell()
        .sidecar("cloudflared")
        .map_err(|e| format!("No se encontró cloudflared: {e}"))?
        .args(["tunnel", "--no-autoupdate", "run", "--token", &clean_token]);

    let (mut rx, child) = sidecar_cmd
        .spawn()
        .map_err(|e| format!("No se pudo iniciar cloudflared: {e}"))?;

    {
        let state = app.state::<Mutex<SidecarState>>();
        if let Ok(mut guard) = state.lock() {
            guard.cloudflared_child = Some(child);
        };
    }

    let _ = app.emit("status-changed", ());

    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut last_meaningful_line = String::new();
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(bytes) | CommandEvent::Stderr(bytes) => {
                    let line = String::from_utf8_lossy(&bytes).trim().to_string();
                    if line.is_empty() || line.starts_with("See 'cloudflared") {
                        continue;
                    }
                    last_meaningful_line = line.clone();

                    if let Some(urls) = extract_tunnel_urls(&line) {
                        let data_dir = {
                            let state = handle.state::<Mutex<SidecarState>>();
                            let mut maybe_dir = None;
                            if let Ok(mut guard) = state.lock() {
                                guard.tunnel_urls = urls.clone();
                                maybe_dir = Some(guard.data_dir.clone());
                            };
                            maybe_dir
                        };

                        if let Some(dir) = data_dir {
                            let cfg_state = handle.state::<Mutex<AppConfig>>();
                            if let Ok(mut cfg_guard) = cfg_state.lock() {
                                cfg_guard.tunnel_urls = urls;
                                let _ = save_config(&dir, &cfg_guard);
                            };
                        }

                        let _ = handle.emit("status-changed", ());
                    }

                    let lower = line.to_lowercase();
                    if line.contains("Registered tunnel connection") {
                        let state = handle.state::<Mutex<SidecarState>>();
                        if let Ok(mut guard) = state.lock() {
                            guard.tunnel_status = "connected".to_string();
                            guard.tunnel_error = None;
                        };
                        let _ = handle.emit("status-changed", ());
                    } else if line.contains("Provided Tunnel token")
                        || lower.contains("not valid")
                        || line.contains("ERR ")
                        || lower.contains("failed")
                    {
                        let state = handle.state::<Mutex<SidecarState>>();
                        if let Ok(mut guard) = state.lock() {
                            guard.tunnel_error = Some(line);
                        };
                        let _ = handle.emit("status-changed", ());
                    }
                }
                CommandEvent::Terminated(payload) => {
                    let state = handle.state::<Mutex<SidecarState>>();
                    if let Ok(mut guard) = state.lock() {
                        if guard.tunnel_status != "unconfigured" {
                            guard.tunnel_status = "error".to_string();
                            if guard.tunnel_error.is_none() && !last_meaningful_line.is_empty() {
                                guard.tunnel_error = Some(last_meaningful_line.clone());
                            } else if guard.tunnel_error.is_none() {
                                let code_str = payload
                                    .code
                                    .map(|c| c.to_string())
                                    .unwrap_or_else(|| "desconocido".to_string());
                                guard.tunnel_error =
                                    Some(format!("cloudflared se detuvo (código {code_str})."));
                            }
                        }
                        guard.cloudflared_child = None;
                    };
                    let _ = handle.emit("status-changed", ());
                    break;
                }
                _ => {}
            }
        }
    });

    Ok(())
}

pub async fn shutdown_all_gracefully(app: &AppHandle) {
    let (port, control_token) = {
        let state = app.state::<Mutex<SidecarState>>();
        let Ok(mut guard) = state.lock() else {
            return;
        };
        guard.server_status = "stopped".to_string();
        if let Some(cf) = guard.cloudflared_child.take() {
            let _ = cf.kill();
        }
        (guard.port, guard.control_token.clone())
    };

    if let Ok(client) = reqwest::Client::builder()
        .timeout(Duration::from_secs(3))
        .build()
    {
        let url = format!("http://127.0.0.1:{port}/__internal/shutdown");
        let _ = client
            .post(&url)
            .bearer_auth(&control_token)
            .send()
            .await;
    }

    tokio::time::sleep(Duration::from_millis(500)).await;

    let state = app.state::<Mutex<SidecarState>>();
    if let Ok(mut guard) = state.lock() {
        if let Some(server) = guard.server_child.take() {
            let _ = server.kill();
        }
    };
}

pub fn backup_database_before_update(
    data_dir: &Path,
    current_version: &str,
) -> Result<Option<PathBuf>, String> {
    let db_file = data_dir.join("ticketflow.db");
    if !db_file.exists() {
        return Ok(None);
    }

    let backups_dir = data_dir.join("backups");
    fs::create_dir_all(&backups_dir)
        .map_err(|e| format!("No se pudo crear carpeta backups: {e}"))?;

    let stamp = Utc::now().format("%Y%m%d-%H%M%S");
    let backup_path = backups_dir.join(format!("pre-v{current_version}-{stamp}.db"));
    fs::copy(&db_file, &backup_path)
        .map_err(|e| format!("No se pudo respaldar ticketflow.db antes de actualizar: {e}"))?;

    Ok(Some(backup_path))
}
