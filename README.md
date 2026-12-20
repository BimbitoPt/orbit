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
## Changelog

### 0.7.0 — Act I Complete (2026-12-20)
Big release, not a patch. The Shattered Orbit is whole.

- **What's New modal** in app (auto-shows once, reopen from panel bar / Settings).
- **Entropy boss**: intro banner, phase-transition banners (Decision Crystals / Enrage), victory screen with rewards, Act II + Prestige unlock.
- **Full party kits visible**: kit chips for Ranger / Solar Priest (HoT + Sanctuary shield pool) / Void Knight (taunt −45%), locked states with hero-slot prices.
- **Command core**: next-tap summary over projects (max 3, parking), agents board, decision queue, day anchors, daily quests, weekly shiny, Drift + return card.
- **Browser + dock strip**: embed-block guidance, dock feet/HP-bar anchoring, Entropy forced in dock on Map 10.
- **Balance**: hero slots stay long-term goals (5,000 / 25,000 coins; slot 2 ~30–45 min if saving everything, solo Ranger incremental first). Coins/min estimate corrected; stale loot log fixed.
- **Visual polish**: panel scrollbars/headers, focus rings, item/skill hover.
- **Tutorial**: 11-hint flow with progress, restart in Settings.
- **Settings/save/sound**: export now includes Command state, import restores it, double-confirm reset, boss-banner sound.
- Campaign Act I (10 maps), difficulties, achievements, Cube, runes, passives, formation, pet, Ctrl+K, offline earnings — all in.

Known gaps: native Windows verification of Kick/WhatsApp panels + taskbar strip still pending; panels overlap when all open (floating windows by design); hero-slot pricing is Guilherme's to tune.

### 0.9.3 — Attack animations + painted depth (2026-12-20)
- Root cause: all combat timing was frame-counted, so 120/144Hz displays ran the game 2-2.4x fast and attack poses flashed past; the game strip never selected attack rows/projectiles at all and stretched sprites vertically. Timing is now delta-normalized to 60Hz units at any refresh rate; attack windows widened (anticipation/strike/recovery), enemy telegraph + strike lunge; strip draws attack rows, lunges, projectiles, anchored HP bar, correct aspect.
- Painted parallax midground from each map's own background (canvas islets/ruins silhouettes removed); distinct backgrounds for Maps 13 Hollow Throne, 15 Throne of Static, 17 Unthreaded Deep, 20 First Drift arena (Map 19 still shares First Drift).
- Hero slots unchanged 7,500/40,000 (approved for now). Economy sim: slot 2 ~18.5 min save-all at true 60Hz (was ~9 min at 120Hz frame-counted), slot 3 ~85 min; price proposal pending Guilherme's playtest.
- Icon bar untouched. Headless frontend verification; native Windows pending.

### 0.9.2 — Depth, Skins, Hero (2026-12-20)
- Scene midground layer per act (orbital ring, floating rocky islets, hanging lanterns, ruins, mist, motes) at parallax depth — fills the empty middle without reading as obstacles.
- Distinct galactic skin art for Star Sorcerer, Comet Hunter, Eclipse Slayer; all 6 heroes now have real skins (no hue-shift), animated with sway/bob bands in canvas, shown in roster + Hero portrait.
- Hero window reordered TBH-style: portrait + equipment + stats first, passives/inventory next, Meta/Presets/DPS at the bottom. Portrait follows selected hero and skin.
- Icon bar untouched. Headless frontend verification; native Windows pending.

### 0.9.1 — Art + Animations loop (2026-12-20)
- Distinct pose sheets: Star Sorcerer, Comet Hunter, Eclipse Slayer, Shard Archer, Flame Sprite, Gravity Slime, Glitch Bot.
- Per-map backgrounds: Static Fields, Crown Vault, Mirror Orbit. Real skin sprites for Ranger/Priest/Knight (others hue-shift).
- Animation loop: staggered attacks with anticipation/strike/recovery, phase-locked columns, hurt flash/knockback, death dissolve + spawn fade, projectile arcs, particle cap, floater fade, ult envelope + cast poses, dock strip parity.
- Icon bar untouched. Headless verification; native Windows pending.

### 0.9.0 — Art + Balance (2026-12-20)
- Balancing: hero slots 7,500/40,000 coins (sim slot2 ~31min save / ~49min spend, slot3 ~2.5h), coin curve 1.28→1.22/stage, shard drop 28%→12%/kill + chest shards cut, shard heroes 80/140/220, passives +~50%, awakening 30◆/star step, skin 40◆, ult charge /60, combo +1/3 kills with 35% decay chance, chest drop 25%→15%.
- Real-time headless playtest 2min fresh save: 23 kills, coins 120→468, chests 2→7 (pre-fix), combo pinned x1 (fixed), ult 35→77.

### 0.8.14 — Art pass (2026-12-20)
- New Act II Throne of Static + Act III First Drift backgrounds (no more tinted Act I reuse, enemy hue tint removed).
- Distinct pose sheets for Shadow Clone, Eclipse Cultist, Orbit Leech, Comet Imp.
- Dedicated skill icons for Sorcerer/Hunter/Slayer kits + Thorn/Greed/Focus/Heal/Sanctuary.
- Skin filter gentler. Icon bar untouched.

### 0.8.13 — Game strip fix (2026-12-20)
- Strip window now actually shows the game: the dock canvas only drew on
  the Browser tab, so the tray strip was a blank bar. It draws in strip
  mode too, full-bleed, and strip mode hides everything else (header,
  tabs, goal line, tutorial, windows).
- Strip is movable: drag the bar or the game itself (Tauri drag region +
  `core:window:allow-start-dragging`); Open chest still clicks. Dragged
  position is remembered; first run defaults bottom-center of the work
  area, above the taskbar, always on top.

### 0.8.12 — Rest-of-UI design pass (2026-12-20)
- Design only, panel icon bar untouched: window interiors get consistent
  game-frame typography/spacing (gold mono headings, framed stats, section
  nav as game tabs), static emoji labels removed from windows/Browser/
  What's New, Browser panels + dock bar get gold game frames, tutorial bar
  and range sliders match the game UI, HP/Ultimate labels in mono game type.
- Canvas scene props toned down: translucent silhouette blocks and floating
  platforms are now faint depth behind the painted background instead of
  debug-looking geometry; grounded crystal/crate/pillar props kept.

### 0.8.11 — Command/Break icon alignment (2026-12-20)
- Command and Break art zoomed inside their existing 52px gold frames so it
  fills the frame like Cube/Portal (their tall-card art had dark side margins
  and read narrower). Button/tile sizes and Hero unchanged.

### 0.8.10 — Icon alignment correction (2026-12-20)
- Reverted 0.8.9 icon-bar resizing/framing: 0.8.8 button/tile/icon sizes
  restored, Hero unframed as before. Alignment only: icons top-aligned,
  labels on one baseline. Update-download fix kept.

### 0.8.9 — Update download fix (2026-12-20)
- **Fixed blank "ORBIT Update" window**: Download update opened the installer
  `.exe` inside a WebView2 panel, which cannot render/download it and showed
  a blank white window (and hijacked the stream panel). Downloads and the
  releases page now open in the system default browser via a native
  `open_external` command (GitHub releases URLs only); panels refuse
  download-file URLs. Update check now says "up to date" instead of offering
  the same version again.

### 0.8.8 — Break + icons (2026-12-20)
- **DRIFT renamed BREAK** (planned break + return card), ghost/wisp icon
  replaced with a comet; label-only toggle so the icon survives Return.
- **Command** icon: satellite egg -> orbit-shield (planet + orbit ring).
- **Settings** icon: crystal gem -> drawn gold gear (panel + window title).
- Hero icon untouched. Design only, no new mechanics.

### 0.8.0 — Design (2026-12-20)
Design-only release. No new mechanics.

- **Enemy/hero models fixed**: drawFrame now honours flip (enemies face the party),
  crop-zoom normalises derived sheets that rendered tiny in their cells
  (Sorcerer/Hunter/Slayer + 12 enemies), dark enemies (Shadow Clone, Eclipse
  Cultist, Orbit Leech, Comet Imp, Shard Archer) brightened with rim glow,
  Act II/III tint index fixed past Map 15, queue enemies visible, HP bar
  anchored to the cropped sprite width, dock strip aspect-correct + mirror boss.
- **Skins**: per-hero galactic hues, gentler saturation, roster glow ring.
- **UI/HUD** (refs: visionOS glass, TBH floating panels/quiet HUD, Destiny
  rarity grid, idle mono counters): luminous glass panels, mono currency pill,
  quiet goal line, single-row kit chips, calmer hotbar, consistent typography.

### 0.8.14 — Scene grounding (2026-12-20)
- Design only, icon bar untouched: enemy nameplate + HP bar anchored above
  the head (was floating at sprite top, bosses only had names), platform/
  crate props faded to background depth, contact shadows softened with a
  cyan rim pool so heroes/enemies sit on the ground line.

### 0.8.15 — HUD hotbar/bars/toasts (2026-12-20)
- Design only, icon bar untouched: hotbar tray shrinks to its unlocked
  skills (was a 300px empty box around one skill), 60px slots with press
  feedback, Party HP/Ultimate bars chunkier with segment ticks and glow,
  mono bar labels, toast slides in with gold accent edge.

### 0.8.16 — Window interiors (2026-12-20)
- Design only, icon bar untouched: inset gold-edged cards inside windows,
  gold scrollbars, heading rules, input focus rings, 52px dashed equip
  slots, inventory item hover lift + equipped outline.
