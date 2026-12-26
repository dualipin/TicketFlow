use crate::sidecars::shutdown_all_gracefully;
use crate::updater::check_for_updates_inner;
use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

pub fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn open_control_window(app: &AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("control") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        return Ok(());
    }

    WebviewWindowBuilder::new(app, "control", WebviewUrl::App("control.html".into()))
        .title("TicketFlow — Estado y Configuración")
        .inner_size(540.0, 680.0)
        .resizable(false)
        .center()
        .build()
        .map_err(|e| format!("No se pudo abrir ventana de control: {e}"))?;

    Ok(())
}

pub fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let open_item = MenuItemBuilder::with_id("open", "Abrir TicketFlow").build(app)?;
    let control_item =
        MenuItemBuilder::with_id("control", "Estado y Configuración...").build(app)?;
    let updates_item =
        MenuItemBuilder::with_id("check_updates", "Buscar actualizaciones").build(app)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItemBuilder::with_id("quit", "Salir de TicketFlow").build(app)?;

    let menu = MenuBuilder::new(app)
        .items(&[
            &open_item,
            &control_item,
            &updates_item,
            &separator,
            &quit_item,
        ])
        .build()?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("TicketFlow")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main_window(app),
            "control" => {
                let _ = open_control_window(app);
            }
            "check_updates" => {
                let _ = open_control_window(app);
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = check_for_updates_inner(&handle).await;
                });
            }
            "quit" => {
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    shutdown_all_gracefully(&handle).await;
                    handle.exit(0);
                });
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app)?;
    Ok(())
}
