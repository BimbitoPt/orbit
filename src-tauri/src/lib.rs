//! ORBIT native shell (0.18.0 "Strip companion").
//!
//! Owns native window state for the taskbar strip: presets
//! (Ambient/Focus/Ghost/Hidden), click-through, always-on-top, size,
//! snap/reset/swap-monitor, tray menu with checkmarks, global hotkeys
//! (Ctrl+Alt+O click-through, Ctrl+Alt+R reset position), auto-start and
//! close-main behaviour. The frontend owns persisted settings and game
//! state; Rust applies window ops and emits `orbit-native` events so the
//! two never desync. Ghost (click-through) is REFUSED when the hotkey
//! failed to register — click-through must always have two exits
//! (hotkey + tray).

use std::sync::Mutex;

use serde::Serialize;
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::ManagerExt as AutostartExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

#[derive(Clone, Serialize)]
struct NativeStateDto {
    preset: String,
    click_through: bool,
    paused: bool,
    hotkey_ok: bool,
    aot: String,
    visible: bool,
}

struct Inner {
    preset: String,
    click_through: bool,
    paused: bool,
    hotkey_ok: bool,
    aot: String,
    close_pending: bool,
}

impl Default for Inner {
    fn default() -> Self {
        Self {
            preset: "ambient".into(),
            click_through: false,
            paused: false,
            hotkey_ok: false,
            aot: "offFullscreen".into(),
            close_pending: false,
        }
    }
}

struct TrayItems {
    show_strip: CheckMenuItem<tauri::Wry>,
    ambient: CheckMenuItem<tauri::Wry>,
    focus: CheckMenuItem<tauri::Wry>,
    ghost: CheckMenuItem<tauri::Wry>,
    hidden: CheckMenuItem<tauri::Wry>,
    pause: CheckMenuItem<tauri::Wry>,
}

struct AppState {
    inner: Mutex<Inner>,
    tray: Mutex<Option<TrayItems>>,
}

fn dto(app: &tauri::AppHandle) -> NativeStateDto {
    let st = app.state::<AppState>();
    let inner = st.inner.lock().unwrap();
    let visible = app
        .get_webview_window("strip")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    NativeStateDto {
        preset: inner.preset.clone(),
        click_through: inner.click_through,
        paused: inner.paused,
        hotkey_ok: inner.hotkey_ok,
        aot: inner.aot.clone(),
        visible,
    }
}

/// Ghost needs a guaranteed exit: refuse when the hotkey is unavailable.
fn can_enable_ghost(hotkey_ok: bool) -> bool {
    hotkey_ok
}

/// Magnetic snap x for a zone inside a monitor work area (physical px).
fn snap_x(zone: &str, work_x: i32, work_w: i32, win_w: i32) -> i32 {
    match zone {
        "left" => work_x,
        "right" => work_x + (work_w - win_w).max(0),
        _ => work_x + ((work_w - win_w) / 2).max(0),
    }
}

fn refresh_tray(app: &tauri::AppHandle) {
    let st = app.state::<AppState>();
    let (preset, paused, hotkey_ok) = {
        let inner = st.inner.lock().unwrap();
        (inner.preset.clone(), inner.paused, inner.hotkey_ok)
    };
    let visible = app
        .get_webview_window("strip")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    let tray = st.tray.lock().unwrap();
    if let Some(t) = tray.as_ref() {
        let _ = t.show_strip.set_checked(visible);
        let _ = t.ambient.set_checked(preset == "ambient");
        let _ = t.focus.set_checked(preset == "focus");
        let _ = t.ghost.set_checked(preset == "ghost");
        let _ = t.ghost.set_enabled(can_enable_ghost(hotkey_ok));
        let _ = t.hidden.set_checked(preset == "hidden");
        let _ = t.pause.set_checked(paused);
    }
}

fn emit_state(app: &tauri::AppHandle) {
    let d = dto(app);
    let _ = app.emit(
        "orbit-native",
        serde_json::json!({
            "cmd": "state",
            "preset": d.preset,
            "click_through": d.click_through,
            "paused": d.paused,
            "hotkey_ok": d.hotkey_ok,
            "visible": d.visible,
        }),
    );
}

/// Apply a strip preset natively. Emits `orbit-native` so the frontend
/// persists the same state (tray/hotkey changes included).
fn apply_preset(app: &tauri::AppHandle, preset: &str) -> Result<NativeStateDto, String> {
    {
        let st = app.state::<AppState>();
        let inner = st.inner.lock().unwrap();
        if preset == "ghost" && !can_enable_ghost(inner.hotkey_ok) {
            return Err(
                "Ctrl+Alt+O hotkey unavailable — Ghost refused so click-through \
                 can never trap you. Use Focus/Hidden or the tray instead."
                    .into(),
            );
        }
    }
    if let Some(w) = app.get_webview_window("strip") {
        match preset {
            "hidden" => {
                let _ = w.set_ignore_cursor_events(false);
                let _ = w.hide();
            }
            "ghost" => {
                let _ = w.show();
                w.set_ignore_cursor_events(true)
                    .map_err(|e| format!("click-through failed: {e}"))?;
            }
            _ => {
                let _ = w.set_ignore_cursor_events(false);
                let _ = w.show();
            }
        }
    }
    {
        let st = app.state::<AppState>();
        let mut inner = st.inner.lock().unwrap();
        inner.preset = preset.to_string();
        inner.click_through = preset == "ghost";
    }
    refresh_tray(app);
    let _ = app.emit(
        "orbit-native",
        serde_json::json!({"cmd": "preset", "preset": preset}),
    );
    Ok(dto(app))
}

fn strip_monitor_area(
    app: &tauri::AppHandle,
) -> Option<(tauri::PhysicalPosition<i32>, tauri::PhysicalSize<u32>, f64)> {
    let w = app.get_webview_window("strip")?;
    let monitor = w
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| w.primary_monitor().ok().flatten())?;
    let area = monitor.work_area();
    Some((area.position, area.size, monitor.scale_factor()))
}

fn snap_strip(app: &tauri::AppHandle, zone: &str) {
    if let (Some(w), Some((pos, size, _scale))) =
        (app.get_webview_window("strip"), strip_monitor_area(app))
    {
        let win = w.outer_size().unwrap_or(tauri::PhysicalSize::new(1100, 190));
        let x = snap_x(zone, pos.x, size.width as i32, win.width as i32);
        let y = pos.y + (size.height as i32 - win.height as i32).max(0);
        let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
    }
}

fn swap_monitor(app: &tauri::AppHandle) {
    let Some(w) = app.get_webview_window("strip") else {
        return;
    };
    let Ok(monitors) = w.available_monitors() else {
        return;
    };
    if monitors.len() < 2 {
        return;
    }
    let center = w
        .outer_position()
        .map(|p| {
            let s = w.outer_size().unwrap_or(tauri::PhysicalSize::new(1100, 190));
            (p.x + s.width as i32 / 2, p.y + s.height as i32 / 2)
        })
        .unwrap_or((0, 0));
    let current = monitors.iter().position(|m| {
        let p = m.position();
        let s = m.size();
        center.0 >= p.x
            && center.0 < p.x + s.width as i32
            && center.1 >= p.y
            && center.1 < p.y + s.height as i32
    });
    let next = &monitors[(current.unwrap_or(0) + 1) % monitors.len()];
    let area = next.work_area();
    let win = w.outer_size().unwrap_or(tauri::PhysicalSize::new(1100, 190));
    let x = snap_x(
        "center",
        area.position.x,
        area.size.width as i32,
        win.width as i32,
    );
    let y = area.position.y + (area.size.height as i32 - win.height as i32).max(0);
    let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
    let _ = w.show();
}

fn set_strip_size(app: &tauri::AppHandle, height_logical: f64) {
    if let Some(w) = app.get_webview_window("strip") {
        let scale = w.scale_factor().unwrap_or(1.0);
        let old_pos = w.outer_position().ok();
        let old_size = w.outer_size().ok();
        let width = w
            .inner_size()
            .map(|s| s.width as f64 / scale)
            .unwrap_or(1100.0);
        let _ = w.set_size(tauri::LogicalSize::new(width, height_logical));
        // keep the bottom edge anchored (strip sits on the taskbar)
        if let (Some(p), Some(s)) = (old_pos, old_size) {
            let new_h = (height_logical * scale) as i32;
            let _ = w.set_position(tauri::PhysicalPosition::new(
                p.x,
                p.y + s.height as i32 - new_h,
            ));
        }
    }
}

fn show_main(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

#[tauri::command]
fn orbit_state() -> orbit_core::State {
    // P1 batch 1: fresh epoch-1 state from orbit-core (JS sim still
    // authoritative; no JS caller yet). Dashboard stub removed.
    orbit_core::State::fresh()
}

#[tauri::command]
fn orbit_core_replay(name: String) -> String {
    // P1 batch 2: Rust loot+combat core replaying a golden trace; returns
    // the canonical hash (JS sim still authoritative, flag fallback).
    match name.as_str() {
        "fresh" | "mid" | "torment" | "cube" | "auto" | "offline" => {
            orbit_core::canon::parity_hash(&orbit_core::parity::run_scenario(&name))
        }
        _ => String::new(),
    }
}


/// P1 batch 3 bridge (0.26.7): managed orbit-core behind a JS flag
/// (localStorage orbit-core-bridge=1 or ?core=1). Default off — the JS
/// sim stays authoritative and these commands are never called. Strip
/// never inits (JS guard; core act() also refuses when is_strip).
struct CoreBridge(Mutex<Option<orbit_core::Core>>);

fn bridge_snapshot(core: &mut orbit_core::Core) -> Result<serde_json::Value, String> {
    Ok(core.snapshot(serde_json::Value::Null))
}

#[tauri::command]
fn orbit_core_init(
    state: tauri::State<'_, CoreBridge>,
    state_json: String,
    seed: u32,
    now_ms: i64,
) -> Result<serde_json::Value, String> {
    let parsed: orbit_core::State =
        serde_json::from_str(&state_json).map_err(|e| format!("bad state json: {e}"))?;
    if parsed.epoch() != orbit_core::SAVE_EPOCH {
        return Err(format!("epoch mismatch: {}", parsed.epoch()));
    }
    let mut core = orbit_core::Core::new(parsed, seed, now_ms);
    core.sync_full();
    let snap = bridge_snapshot(&mut core)?;
    *state.0.lock().unwrap() = Some(core);
    Ok(snap)
}

#[tauri::command]
fn orbit_core_tick(
    state: tauri::State<'_, CoreBridge>,
    dt_ms: i64,
    now_ms: i64,
) -> Result<serde_json::Value, String> {
    let mut guard = state.0.lock().unwrap();
    let core = guard.as_mut().ok_or("core not initialised")?;
    core.sync_clock(now_ms);
    core.tick(dt_ms.clamp(0, 5000));
    bridge_snapshot(core)
}

#[tauri::command]
fn orbit_core_act(
    state: tauri::State<'_, CoreBridge>,
    action: String,
    args_json: String,
) -> Result<serde_json::Value, String> {
    let args: serde_json::Value =
        serde_json::from_str(&args_json).unwrap_or(serde_json::json!({}));
    let mut guard = state.0.lock().unwrap();
    let core = guard.as_mut().ok_or("core not initialised")?;
    core.act(&action, &args)
}

#[tauri::command]
fn orbit_core_snapshot(
    state: tauri::State<'_, CoreBridge>,
) -> Result<serde_json::Value, String> {
    let mut guard = state.0.lock().unwrap();
    let core = guard.as_mut().ok_or("core not initialised")?;
    bridge_snapshot(core)
}

#[tauri::command]
fn native_state(app: tauri::AppHandle) -> NativeStateDto {
    dto(&app)
}

#[tauri::command]
fn native_strip_apply(
    app: tauri::AppHandle,
    preset: String,
    size_h: f64,
    aot: String,
) -> Result<NativeStateDto, String> {
    if let Some(w) = app.get_webview_window("strip") {
        // "offFullscreen": always-on-top for borderless/desktop; an
        // exclusive-fullscreen game still covers the strip (documented).
        let _ = w.set_always_on_top(aot != "off");
    }
    {
        let st = app.state::<AppState>();
        st.inner.lock().unwrap().aot = aot;
    }
    set_strip_size(&app, size_h.clamp(120.0, 320.0));
    apply_preset(&app, &preset)
}

#[tauri::command]
fn native_strip_action(
    app: tauri::AppHandle,
    action: String,
    arg: Option<String>,
) -> Result<(), String> {
    match action.as_str() {
        "snap" => snap_strip(&app, arg.as_deref().unwrap_or("center")),
        "reset" => snap_strip(&app, "center"),
        "swap" => swap_monitor(&app),
        "showMain" => show_main(&app),
        "hideMain" => {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.hide();
            }
            if let Some(w) = app.get_webview_window("strip") {
                let _ = w.show();
            }
        }
        "quit" => app.exit(0),
        other => return Err(format!("unknown strip action: {other}")),
    }
    refresh_tray(&app);
    emit_state(&app);
    Ok(())
}

#[tauri::command]
fn native_set_paused(app: tauri::AppHandle, paused: bool) {
    {
        let st = app.state::<AppState>();
        st.inner.lock().unwrap().paused = paused;
    }
    refresh_tray(&app);
}

#[tauri::command]
fn native_autostart(app: tauri::AppHandle, on: Option<bool>) -> Result<bool, String> {
    let manager = app.autolaunch();
    match on {
        Some(true) => manager
            .enable()
            .map_err(|e| format!("auto-start enable failed: {e}"))?,
        Some(false) => manager
            .disable()
            .map_err(|e| format!("auto-start disable failed: {e}"))?,
        None => {}
    }
    manager
        .is_enabled()
        .map_err(|e| format!("auto-start query failed: {e}"))
}

#[tauri::command]
fn native_close_action(app: tauri::AppHandle, action: String) {
    {
        let st = app.state::<AppState>();
        st.inner.lock().unwrap().close_pending = false;
    }
    match action.as_str() {
        "quit" => app.exit(0),
        _ => {
            // minimize to tray + strip; combat continues in main
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.hide();
            }
            let preset = {
                let st = app.state::<AppState>();
                let inner = st.inner.lock().unwrap();
                inner.preset.clone()
            };
            if preset != "hidden" {
                if let Some(w) = app.get_webview_window("strip") {
                    let _ = w.show();
                }
            }
            refresh_tray(&app);
            emit_state(&app);
        }
    }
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
    let panel = WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(parsed))
        .title(title)
        .inner_size(760.0, 860.0)
        .min_inner_size(420.0, 520.0)
        .resizable(true)
        .visible(true)
        .focused(true)
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0")
        .build()
        .map_err(|e| e.to_string())?;
    // 0.20.0: closing the Watch panel stops Watch Point earning in the
    // frontend (it listens for `watch-panel-closed` and calls stopWatching).
    let app_handle = app.clone();
    let panel_label = label.clone();
    panel.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            let _ = app_handle.emit("watch-panel-closed", panel_label.clone());
        }
    });
    Ok(())
}

/// 0.25.0: close a browser panel (Watch stream) so its webview process,
/// video decode and network actually stop. The Destroyed handler installed
/// in open_browser_panel notifies the frontend (watch-panel-closed).
#[tauri::command]
fn close_browser_panel(app: tauri::AppHandle, label: String) -> Result<(), String> {
    if let Some(panel) = app.get_webview_window(&label) {
        panel.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Open an ORBIT release URL in the system default browser.
/// Restricted to this repo's GitHub releases (see git history).
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let parsed: tauri::Url = url.parse().map_err(|e| format!("invalid url: {e}"))?;
    let allowed = parsed.scheme() == "https"
        && parsed.host_str() == Some("github.com")
        && parsed.port().is_none()
        && parsed.username().is_empty()
        && parsed.password().is_none()
        && parsed.path().starts_with("/BimbitoPt/orbit/releases");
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
            .creation_flags(0x0800_0000); // CREATE_NO_WINDOW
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
    snap_strip(app, "center");
    if let Some(w) = app.get_webview_window("strip") {
        let _ = w.set_always_on_top(true);
        // 0.18.0: strip starts visible; frontend then applies the saved
        // preset (may hide it again if the user left it Hidden).
        let _ = w.show();
    }
}

fn build_tray(app: &tauri::AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open ORBIT", true, None::<&str>)?;
    let show_strip =
        CheckMenuItem::with_id(app, "show_strip", "Show game strip", true, true, None::<&str>)?;
    let ambient =
        CheckMenuItem::with_id(app, "preset:ambient", "Ambient", true, true, None::<&str>)?;
    let focus = CheckMenuItem::with_id(app, "preset:focus", "Focus", true, false, None::<&str>)?;
    let ghost = CheckMenuItem::with_id(
        app,
        "preset:ghost",
        "Ghost (click-through)",
        true,
        false,
        Some("Ctrl+Alt+O"),
    )?;
    let hidden =
        CheckMenuItem::with_id(app, "preset:hidden", "Hidden", true, false, None::<&str>)?;
    let pause =
        CheckMenuItem::with_id(app, "pause", "Pause combat", true, false, None::<&str>)?;
    let reset = MenuItem::with_id(
        app,
        "reset",
        "Reset strip position",
        true,
        Some("Ctrl+Alt+R"),
    )?;
    let swap = MenuItem::with_id(app, "swap", "Swap monitor", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit ORBIT", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let sep3 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(
        app,
        &[
            &open as &dyn tauri::menu::IsMenuItem<tauri::Wry>,
            &show_strip,
            &sep1,
            &ambient,
            &focus,
            &ghost,
            &hidden,
            &sep2,
            &pause,
            &reset,
            &swap,
            &sep3,
            &quit,
        ],
    )?;
    {
        let st = app.state::<AppState>();
        *st.tray.lock().unwrap() = Some(TrayItems {
            show_strip,
            ambient,
            focus,
            ghost,
            hidden,
            pause,
        });
    }
    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("ORBIT — strip companion (Ctrl+Alt+O click-through)")
        .on_menu_event(|app, event| {
            let id = event.id.as_ref();
            match id {
                "open" => {
                    show_main(app);
                    let _ = app.emit(
                        "orbit-native",
                        serde_json::json!({"cmd": "showMain"}),
                    );
                }
                "show_strip" => {
                    let visible = app
                        .get_webview_window("strip")
                        .and_then(|w| w.is_visible().ok())
                        .unwrap_or(false);
                    let _ = apply_preset(app, if visible { "hidden" } else { "ambient" });
                }
                "pause" => {
                    let paused = {
                        let st = app.state::<AppState>();
                        let mut inner = st.inner.lock().unwrap();
                        inner.paused = !inner.paused;
                        inner.paused
                    };
                    refresh_tray(app);
                    let _ = app.emit(
                        "orbit-native",
                        serde_json::json!({"cmd": "pause", "paused": paused}),
                    );
                }
                "reset" => snap_strip(app, "center"),
                "swap" => swap_monitor(app),
                "quit" => app.exit(0),
                _ => {
                    if let Some(preset) = id.strip_prefix("preset:") {
                        let _ = apply_preset(app, preset);
                    }
                }
            }
            refresh_tray(app);
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let strip_only_arg = std::env::args().any(|a| a == "--strip-only");
    tauri::Builder::default()
        .manage(CoreBridge(Mutex::new(None)))
        .manage(AppState {
            inner: Mutex::new(Inner::default()),
            tray: Mutex::new(None),
        })
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let toggle: Result<Shortcut, _> = "ctrl+alt+o".parse();
                    let reset: Result<Shortcut, _> = "ctrl+alt+r".parse();
                    if toggle.map(|s| s.id()).ok() == Some(shortcut.id()) {
                        let click_through = {
                            let st = app.state::<AppState>();
                            let inner = st.inner.lock().unwrap();
                            inner.click_through
                        };
                        let _ = apply_preset(
                            app,
                            if click_through { "ambient" } else { "ghost" },
                        );
                    } else if reset.map(|s| s.id()).ok() == Some(shortcut.id()) {
                        snap_strip(app, "center");
                        emit_state(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--strip-only"]),
        ))
        .invoke_handler(tauri::generate_handler![
            orbit_state,
            orbit_core_replay,
            orbit_core_init,
            orbit_core_tick,
            orbit_core_act,
            orbit_core_snapshot,
            open_browser_panel,
            close_browser_panel,
            open_external,
            native_state,
            native_strip_apply,
            native_strip_action,
            native_set_paused,
            native_autostart,
            native_close_action
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    // Frontend decides (ask once / tray / quit). Fallback:
                    // if it never answers, hide to tray after 15s — never
                    // trap the user, never quit by accident.
                    api.prevent_close();
                    let app = window.app_handle().clone();
                    {
                        let st = app.state::<AppState>();
                        st.inner.lock().unwrap().close_pending = true;
                    }
                    let _ = app.emit_to(
                        "main",
                        "orbit-native",
                        serde_json::json!({"cmd": "closeRequested"}),
                    );
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_secs(15));
                        let pending = {
                            let st = app.state::<AppState>();
                            let mut inner = st.inner.lock().unwrap();
                            let p = inner.close_pending;
                            inner.close_pending = false;
                            p
                        };
                        if pending {
                            if let Some(w) = app.get_webview_window("main") {
                                let _ = w.hide();
                            }
                            if let Some(w) = app.get_webview_window("strip") {
                                let _ = w.show();
                            }
                            refresh_tray(&app);
                        }
                    });
                }
            }
        })
        .setup(move |app| {
            place_strip_above_taskbar(app.handle());
            // Register hotkeys; Ghost stays disabled unless Ctrl+Alt+O took.
            let toggle_ok = app
                .global_shortcut()
                .register("ctrl+alt+o")
                .is_ok();
            let _ = app.global_shortcut().register("ctrl+alt+r");
            {
                let st = app.state::<AppState>();
                st.inner.lock().unwrap().hotkey_ok = toggle_ok;
            }
            build_tray(app.handle())?;
            refresh_tray(app.handle());
            if strip_only_arg {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }
            emit_state(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running ORBIT");
}

#[cfg(test)]
mod tests {
    use super::{can_enable_ghost, snap_x};

    #[test]
    fn ghost_refused_without_hotkey() {
        assert!(!can_enable_ghost(false));
        assert!(can_enable_ghost(true));
    }

    #[test]
    fn snap_zones() {
        // 1920-wide work area at x=0, 1100-wide strip
        assert_eq!(snap_x("left", 0, 1920, 1100), 0);
        assert_eq!(snap_x("center", 0, 1920, 1100), 410);
        assert_eq!(snap_x("right", 0, 1920, 1100), 820);
        // second monitor offset + strip wider than work area clamps
        assert_eq!(snap_x("center", 1920, 1280, 1100), 2010);
        assert_eq!(snap_x("right", 0, 900, 1100), 0);
        assert_eq!(snap_x("bogus", 0, 1920, 1100), 410);
    }
}
