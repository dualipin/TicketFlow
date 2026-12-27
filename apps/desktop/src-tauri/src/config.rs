use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

fn default_port() -> u16 {
    3000
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    #[serde(default = "default_port")]
    pub port: u16,
    #[serde(default, rename = "cloudflareTunnelToken")]
    pub cloudflare_tunnel_token: Option<String>,
    #[serde(default, rename = "autoStartConfigured")]
    pub auto_start_configured: bool,
    #[serde(default, rename = "tunnelUrls")]
    pub tunnel_urls: Vec<String>,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            port: default_port(),
            cloudflare_tunnel_token: None,
            auto_start_configured: false,
            tunnel_urls: Vec::new(),
        }
    }
}

pub fn resolve_data_dir(app: &AppHandle) -> PathBuf {
    #[cfg(target_os = "windows")]
    let base = std::env::var_os("APPDATA")
        .map(|val| PathBuf::from(val).join("TicketFlow"))
        .unwrap_or_else(|| {
            app.path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from("data"))
        });

    #[cfg(not(target_os = "windows"))]
    let base = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("data"));

    let _ = fs::create_dir_all(&base);
    let _ = fs::create_dir_all(base.join("uploads"));
    let _ = fs::create_dir_all(base.join("backups"));

    base
}

pub fn config_file_path(data_dir: &Path) -> PathBuf {
    data_dir.join("config.json")
}

pub fn load_config(data_dir: &Path) -> AppConfig {
    let path = config_file_path(data_dir);
    if !path.exists() {
        return AppConfig::default();
    }

    match fs::read_to_string(&path) {
        Ok(raw) => serde_json::from_str::<AppConfig>(&raw).unwrap_or_default(),
        Err(_) => AppConfig::default(),
    }
}

pub fn save_config(data_dir: &Path, cfg: &AppConfig) -> Result<(), String> {
    fs::create_dir_all(data_dir).map_err(|e| format!("No se pudo crear carpeta de datos: {e}"))?;
    let serialized = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("Error al serializar config.json: {e}"))?;
    fs::write(config_file_path(data_dir), serialized)
        .map_err(|e| format!("No se pudo guardar config.json: {e}"))
}
