use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Manager, WebviewUrl, WebviewWindowBuilder,
};

#[tauri::command]
fn orbit_state() -> orbit_core::OrbitState {
    orbit_core::OrbitState::default()
}

#[tauri::command]
async fn open_browser_panel(app: tauri::AppHandle, label: String, url: String, title: String) -> Result<(), String> {
    let parsed: tauri::Url = url.parse().map_err(|e| format!("invalid url: {e}"))?;
    // A webview cannot render or download an installer: navigating one to an
    // .exe shows a blank white window (the old "ORBIT Update" bug). Refuse
    // download-file URLs here so that can never come back; the frontend
    // routes downloads through open_external instead.
    let path = parsed.path().to_ascii_lowercase();
    if [".exe", ".msi", ".zip", ".dmg", ".pkg"]
        .iter()
        .any(|ext| path.ends_with(ext))
    {
        return Err("download files cannot open in an ORBIT panel; use open_external".into());
    }
    if let Some(existing) = app.get_webview_window(&label) {
        existing.navigate(parsed).map_err(|e| e.to_string())?;
        existing.show().map_err(|e| e.to_string())?;
        existing.set_focus().map_err(|e| e.to_string())?;
        return Ok(());
    }
    WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(parsed))
        .title(title)
        .inner_size(760.0, 860.0)
        .min_inner_size(420.0, 520.0)
        .resizable(true)
        .visible(true)
        .focused(true)
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0")
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Open an ORBIT release URL in the system default browser.
///
/// Installer downloads must never go through a webview window: WebView2 has
/// no download UI here, so an .exe URL renders as a blank white window.
/// Restricted to this repo's GitHub releases so the frontend cannot turn
/// this into a general "launch anything" command.
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let parsed: tauri::Url = url.parse().map_err(|e| format!("invalid url: {e}"))?;
    let allowed = parsed.scheme() == "https"
        && parsed.host_str() == Some("github.com")
        && parsed.port().is_none()
        && parsed.username().is_empty()
        && parsed.password().is_none()
        && parsed.path().starts_with("/BimbitoPt/orbit/releases");
    // Reject shell metacharacters outright: on Windows this URL is passed to
    // `cmd /C start`, and release asset URLs never contain these.
    let clean = !url
        .chars()
        .any(|c| c.is_control() || matches!(c, ' ' | '"' | '\'' | '&' | '|' | '<' | '>' | '^' | '%'));
    if !allowed || !clean {
        return Err(format!("refusing to open non-release URL externally: {url}"));
    }

    #[cfg(target_os = "windows")]
    let mut command = {
        use std::os::windows::process::CommandExt;
        let mut c = std::process::Command::new("cmd");
        c.args(["/C", "start", "", &url])
            .creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no console flash
        c
    };
    #[cfg(target_os = "macos")]
    let mut command = {
        let mut c = std::process::Command::new("open");
        c.arg(&url);
        c
    };
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let mut command = {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(&url);
        c
    };
    command
        .spawn()
        .map_err(|e| format!("could not open browser: {e}"))?;
    Ok(())
}

/// Default strip spot: bottom-center of the primary monitor work area,
/// i.e. sitting just above the Windows taskbar like Task Bar Hero.
/// The frontend restores the user's dragged position afterwards
/// (localStorage `orbit-strip-pos`), so this only sets the first-run spot.
fn place_strip_above_taskbar(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("strip") {
        if let Ok(Some(monitor)) = w.primary_monitor() {
            let area = monitor.work_area();
            let scale = monitor.scale_factor();
            let strip_w = (1100.0 * scale) as i32;
            let strip_h = (190.0 * scale) as i32;
            let x = area.position.x + ((area.size.width as i32 - strip_w) / 2).max(0);
            let y = area.position.y + (area.size.height as i32 - strip_h).max(0);
            let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
        }
        let _ = w.set_always_on_top(true);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![orbit_state, open_browser_panel, open_external])
        .setup(|app| {
            place_strip_above_taskbar(app.handle());
            let show = MenuItem::with_id(app, "show", "Show ORBIT", true, None::<&str>)?;
            let strip = MenuItem::with_id(app, "strip", "Toggle game strip", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &strip, &quit])?;
            TrayIconBuilder::new()
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "strip" => {
                        if let Some(w) = app.get_webview_window("strip") {
                            if w.is_visible().unwrap_or(false) {
                                let _ = w.hide();
                            } else {
                                let _ = w.show();
                            }
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running ORBIT");
}
