# ORBIT native app (Tauri 2)

Native Windows-first ORBIT shell with the game inside.

## Structure
- `dist/` — frontend + bundled assets (characters, 10 backgrounds,
  24 skill icons, 32 inventory icons). Assets are local files served by
  Tauri, so icons/backgrounds load inside the native window.
- `src-tauri/` — Tauri 2 shell: main command window, transparent
  always-on-top game strip window, tray menu (show / toggle strip / quit).
- `crates/orbit-core/` — framework-independent Rust core state.

## Ground fix
Characters are anchored by their feet to `GROUND_Y` in the canvas.
A drawn ground platform (glowing edge, perspective tiles, contact shadows)
sits under the party and enemies; idle bob never lifts feet off the ground,
squash/stretch is anchored at the feet. Reference: side-view idle RPGs where
sprites stand on a clear platform line with contact shadows.

## Run on Windows
Prerequisites: Rust (rustup), Node.js, Microsoft C++ Build Tools, WebView2.
```powershell
npm install
npm run dev
```
Build installer:
```powershell
npm run build
```
Icons are stored as `src-tauri/icons/icon.png.b64` / `icon.ico.b64`;
`src-tauri/build.rs` decodes them to `icon.png` / `icon.ico` before
tauri-build runs (Windows requires the `.ico`). No manual step needed.

## Status
Scaffold + frontend verified locally (assets return 200, JS syntax OK).
Native compile not run in Muse's Linux VM (no Cargo toolchain there);
first Windows build is the next gate.

## Browser panels
Reference-driven: Arc split-view/sidebar workspaces and Discord-style
stream + chat side panels. ORBIT has two glass browser panels:
- Stream panel presets: Twitch, YouTube, Kick.
- Messages panel presets: Discord, WhatsApp Web, Telegram, Messenger.
In the native app, Open creates/reuses a separate Tauri webview window
(`panel-stream` / `panel-messages`) so sites that block iframes still load
with persistent login. In a plain browser preview it falls back to an
embedded frame; some sites will refuse framing there.

## Windows commands
Install prerequisites once (PowerShell):
```powershell
winget install Rustlang.Rustup
winget install OpenJS.NodeJS.LTS
winget install Microsoft.VisualStudio.2022.BuildTools
rustup default stable
```
Then unzip, enter the folder and run:
```powershell
npm install
npm run dev
```
Build the installer:
```powershell
npm run build
```

## No more zip downloads (auto-update system)
One-time setup: create GitHub repo `BimbitoPt/orbit`, grant Muse access, push this project.
After that: every change Muse pushes + tags `vX.Y.Z` triggers GitHub Actions to build the
Windows installer and publish a Release. In ORBIT, "Check for updates" reads the latest
release and links the installer. No project zip redownloads.
