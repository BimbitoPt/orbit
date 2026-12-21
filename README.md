# ORBIT native app (Tauri 2)


Native Windows-first ORBIT — the idle RPG. Farm the campaign in the strip, build your party, earn Watch Points watching creators (Beatriz on Kick is the current test partner — no deal yet).

## Changelog
- 0.24.0 Prestige ascension: ladder gates (fresh campaign kill, return below gate), ascension HP/rewards/bonus scaling, PP once per gate, tier-2 PP tree (84 total), Torment Attunement + stars 6-10 + loadout-slot coin sinks, endless/dungeon/weekly/challenge tier scaling.
- 0.23.0 Performance: baked scenery, 60fps cap, light sync (parallel stream).
- 0.22.0 Balance rebuild: infinite loops closed (loadout runes, salvage undo), caps (forge eff 150, crit 45%, haste x1.5, lifesteal 1.5% cap 60HP/s), synth coin cost scales, boss HP x5 + Act II/III trash tougher, tiers rebuilt (Torment HP x4.5/dmg x1.75/coins x4, Epic floor, enrage), frontier falloff + tier-bonus decay (back-farming pays a fraction), gate kills 200/300/450, slot 3 150k. No wipe (epoch 1). Sim: scripts/timeline-sim.mjs, docs/balance-0.22.md.
- 0.21.0 Cube rebuild: Fuse/Salvage/Forge/Item tabs, auto-fill, fuse-all, salvage preview + undo, protected items.
- 0.20.0 Reset all progress + Beatriz test partner + Blaze rejected: one-time save-epoch reset (epoch 1) — pre-reset save archived on-device (orbit-backup-epoch0, never overwritten) with copyable backup code in the reset modal + Settings restore; settings/strip/a11y/auto-combat kept, everything else wiped (heroes/loot/skins incl WOOF/BANANA/prestige/pets/loadouts/Watch Points+code); cloud epoch gate (pre-reset cloud never resurrects) + orbit_reset_progress RPC deletes server items/zeroes Watch ledger/clears referrals, items sync gated until server reset lands; manual type-RESET reset; import orbit-save-3/4 explicit override. Beatriz (kick.com/beatriz, GTA/Valorant) is a TEST PARTNER (no deal/payout, viewing not verified): TEST PARTNER badge, code BEATRIZ +30 WP once (fresh after reset), URL detection, stop-earning + panel-close stop, local test ledger (Lisbon day), server Watch ledger RPCs (heartbeat/claim/redeem/referral, idempotent) with LOCAL TEST vs SERVER LEDGER badge. ONE SQL paste: supabase/migrations/20261221_orbit_reset_epoch.sql (affix + reset + Watch; older equip/affix files superseded). Blaze evaluated and rejected (docs/blaze-evaluation.md); build.yml no longer duplicates the Windows release build on main. Strip view-only, mirrors epoch. Playtest scripts/playtest-200.mjs, captures reset200/.
- 0.19.0 Strip animations: uniform scale (M/L hero squeeze 27%/45% gone), DPR backing, boss h168 + anchored HP bar; mirror sends animSt/ultFx/dying so hurt/dodge/victory/ult/death + damage floaters + impact bursts reach the strip; enemy hurt knockback/flash/squash (no corpse flicker), weapon-to-chest projectiles with tapered trails, phase-synced walk + scrolling ground/parallax, readable attack timing, single enemy telegraph/strike/recovery, reduced-motion canvas, part cache 640+prewarm, glow sprite/composite flash, Focus true 15fps. Strip view-only. Playtest scripts/playtest-190.mjs, captures stripanim190/.
- 0.18.1 Hotfix: What's New modal could not be closed (only Play button was inside the hidden changelog row) — visible ✕ + Play, Esc and backdrop click on whatsNew/welcome-back/victory, Cancel + Esc + backdrop on the close-main dialog, boss banner/toast click-through, frontend test guard against interactive elements inside always-hidden containers. Playtest scripts/playtest-181.mjs.
- 0.18.0 Strip companion: Ambient/Focus/Ghost/Hidden presets (right-click strip, Settings, tray checkmarks), click-through via Tauri set_ignore_cursor_events with Ctrl+Alt+O + tray exits (Ghost refused if hotkey registration fails), opacity 30-100% (heroes >=85%), S/M/L sizes, magnetic snap L/C/R, Ctrl+Alt+R reset, swap monitor, always-on-top On/Off/Off-over-fullscreen; toast tiers (silent/notable coalesced chip max-1/interrupt) + recent feed + while-away digest, chip click = intent to main panel; perf throttle (Focus 15fps, hidden/document-hidden paused, FPS 15/30/60, Watch pauses when hidden); a11y (reduced motion OS+override, reduce flashing, mute-when-unfocused, text 100/125/150%, rarity letter+shape, keyboard strip menu); close-main ask/tray/quit, auto-start default OFF (tauri-plugin-autostart), strip-only start, real pause combat; streamer mode; one-time strip hint. Strip still view-only mirror. Release workflow now publishes from main by package.json version (tag pushes still work; dispatch can rebuild an old version/ref). Playtest scripts/playtest-180.mjs.
- 0.17.0 Retention + endgame: difficulty tiers Normal/Hard/Nightmare/Torment (Torment after First Drift) with HP/dmg/coin/XP scaling, loot personality (Hard jewelry bias, Nightmare set/legendary weight, Torment affix tier III up), per-tier act-boss first-clear rewards (retroactive); bench passives 25% for unfielded unlocked heroes, loadouts x3 (party+gear instances+runes), free rune respec; dailies pick-3-of-5 + activity chests + Rested-token banking, weekly rotation incl. First Drift with banked attempts, 48h Drift Dungeon (5 modifier waves); achievements tier 2 (41 total) + completion log %/milestones/codex; prestige preview in Prestige Points + permanent tree (free respec) + return start highest-5, +10%/prestige cap +50% kept; challenges Solo/No-Priest/Glass/Speed Act I; stuck card, Rested buff, return-tomorrow card, boss pity; 3 kill-count companions orbiting main+strip (satellite preserved). Additive saves, strip view-only, no SQL. Sim: scripts/balance-sim.mjs 0.17 section; playtest scripts/playtest-170.mjs.
- 0.16.0 Loot depth: per-instance items (additive S.inst save, deterministic migration, equipped gear grandfathered with tier I-II affixes, fresh starter unchanged); rarity = affix count/tier ceiling on the 32 bases (Common 0, Uncommon 1xI, Rare pre+suf I-II, Epic II/boss III, Legendary II-III + named power on 8 bases), 12 affixes all implemented in combat/economy with per-hero caps (Sharp +16%, Deadly +8pp, crit cap 60%, conditionals excluded from Power/DPS estimate); Cube crafting in one currency (Stardust): salvage, reroll keep-or-take, temper charges, 3 same slot+class -> +1 rarity, set-piece swap, targeted forge roll-3-keep-1; smart loot 70/20/10 + wishlist, Legendary pity soft 15/hard 25 persisting through prestige; compare deltas, upgrade badges, filters/sort/lock, auto-equip preview; sets rebalanced 2pc +7%/3pc +12% fielded-only (Nebula 3pc fixed: earring in, quiver out); strip mirrors loot toasts + proc floaters, still view-only. SQL: paste supabase/migrations/20261221_orbit_items_affix.sql (ONE file, supersedes both equip migrations; local loot works unpasted). Sim: scripts/balance-sim.mjs 0.16 max-rolled anchors; playtest scripts/playtest-160.mjs.
- 0.15.0 Trust + first session: offline gains rebalanced (fresh overnight ~2,240-3,680 coins, diminishing after 12h, stops 7d) with welcome-back modal; weekly boss requires its map unlocked (no maxStage skip), Hard after Map 5 / Nightmare after Entropy, Endless rotates Maps 16-19 with boss every 10 depth; prestige +10%/level capped +50% with exact kept/reset confirm (heroes/slots/gear/skins/runes kept, boss clears reset); Cube consumes duplicate copies not item types (consumed types return to loot pool), confirm lists items + equipped/last-copy/set warnings, duplicate salvage for Stardust; coach marks + 3-goal starter card, ghost slot frames, fresh saves skip whats-new; combo +2% coins/step, formation Front taunt / Back +3% crit, talent secondaries + Dawn Aegis shield regen real, crit % effective, coins/min measured, confirm-to-spend (skins/heroes/talents/awakening/reroll), dead auto-chest node removed, Rig overlay dev-only, pet satellite visible main+strip, syncFast/sync split + log cap + hidden-tab pause, HUD de-noise, Watch WP only on partner/preset channels. Research + ranked backlog: docs/research-2026-12-21.md.
- 0.14.1 Ultimate cooldown: ult damage no longer refunds its own charge (was amount/60, ~+51% instantly on Map 8); charge is combat trickle + damage relative to enemy max HP capped per second (~45-60s to full farming, ~30s boss fights, Focus passive still boosts damage/flat charge); hard 30s cooldown after firing shown on ult button/bar/strip, auto-combat emergency-fires only at 75%+ and never during cooldown.
- 0.14.0 Harder game + real loot + class gear + distinct final boss: party can wipe (retreat a map, HP 50%, unlock progress reset), enemy HP/damage curves steepened (sim scripts/balance-sim.mjs), hero +7%/Lv + steeper XP, gear power x0.45; hero slots 12,000/120,000 coins on flattened coin curve (owned kept); inventory owned-only with kill/chest/boss loot drops + NEW badges; weapons/armor class-locked, rings/amulets universal, 4 new items; THE FIRST DRIFT own boss art (not hero mirror), Throne tinted vs Entropy. SQL: paste supabase/migrations/20261221_orbit_equip_class_hero_level.sql (one file, supersedes hero-level migration).
- 0.13.5 Strip animation fix: strip heroes/enemy/projectiles animate on a strip-local clock (frame/attackT/enemyT/projectiles advance in the strip render tick, visual only — still no strip combat/save/cloud); duplicate/stale mirror snapshots ignored so poses no longer reset/freeze when main is minimized and snapshots stop. Main draw loop and strip render are exception-proof.
- 0.13.4 Maps ungated from party level/XP (25 kills on highest map + act boss gates; party level = mastery only); gear equip gates on wearing hero's level (see supabase/migrations/20261220_orbit_equip_hero_level.sql — paste in Supabase SQL editor to update server RPC).
- 0.13.1 Strip mirror fix: main window simulates and owns save/cloud; taskbar strip is a view-only live mirror (formation/map/coins/chests), chest button executes in main. No more double simulation or stale-save overwrites.
- 0.13.0 Part-separated characters + AUTO-COMBAT: heroes/costumes/enemies built from anatomical parts on skeletal rigs (docs/character-rigs.md, scripts/build-part-rigs.mjs); party casts skills alone (AUTO toggle default ON, per-skill right-click), cooldowns enforced, ultimate x1.0@50% to x1.8@100%.
- 0.12.0 Character rig: breathing/secondary-motion mesh deformation, state machine (idle/walk/run/attack/hurt/dodge/victory), animation events, enemy death fall, dock parity. Settings Check for updates result now visible in Settings.

## Logo
Cute violet planet hero, gold orbit ring, star buddy on top (concept C, 0.10.10). App/tray icon: `src-tauri/icons/` (base64-materialised); in-app: `dist/assets/orbit-logo.png`.

## Click audit
`node scripts/click-audit.mjs` drives headless Chromium (Playwright cache or `$CHROME`) over CDP, seeds a rich save, clicks every visible clickable in main/Hero/Cube/Runes/Portal/Settings/Watch/What's New/palette plus close/Esc and easter-egg codes, and reports JS errors + no-op clicks. Network/dialogs stubbed; destructive prestige tested, reset skipped.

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

## Watch panel + Watch Points
ORBIT is the game (0.10.0): the dashboard (Command/projects/agents/decisions/
anchors/Break/messages) was removed. The stream panel became **Watch**:
- Partnered creators list (placeholders clearly labelled until real partners
  sign; the Kick channel preset is not claimed as a partner).
- Watch in the Watch tab to earn **1 Watch Point/minute, cap 120 WP/day**,
  only while the tab is open and visible. Party keeps farming in the dock strip.
- Redeem WP: chest 30, 5 shards 60, 500 Stardust 20, skin voucher (−20◆) 100.
- Creator referral code: +30 WP once for the viewer, referral credit for the
  creator. Prototype tracks points locally — server verification and real
  partner deals arrive with the public launch.
- Native app: Open launches a real Tauri webview window (`panel-stream`) so
  sites that block iframes still load with persistent login.

## Backend — Supabase (phase 1: accounts + cloud save)

ORBIT is plug-and-play with Supabase. Until configured it runs in
guest/local mode (fully playable, save on device only).

### Guilherme setup checklist (one time, ~5 min)
1. Go to https://supabase.com -> Sign in -> **New project**.
   Name: `orbit`, pick a strong database password (store it in your password
   manager, it is NOT used by the app), region: closest to Portugal
   (e.g. West EU / Ireland). Create project and wait for provisioning.
2. Left sidebar -> **SQL Editor** -> **New query**. Open
   `supabase/migrations/20261220_orbit_backend_phase1.sql` from this repo,
   paste the WHOLE file, click **Run**. It is safe to re-run.
   This creates: `profiles`, `game_saves`, `creators`, `referrals`,
   `watch_points_ledger` (+ balance view), Row Level Security policies,
   and phase-2 RPC stubs for Watch Points/referrals.
3. Left sidebar -> **Project Settings** -> **API**. Copy:
   - **Project URL** (looks like `https://xxxx.supabase.co`)
   - **anon / public key** (the long JWT labelled `anon` `public`)
4. Paste both into `dist/config.js`:
   ```js
   window.ORBIT_SUPABASE = { url: 'https://xxxx.supabase.co', anonKey: 'eyJ...' };
   ```
   The anon key is public by design and safe to ship — RLS protects data.
   NEVER paste the `service_role` key anywhere in the app/repo.
5. Optional but recommended for testing: **Authentication -> Providers ->
   Email** -> turn **Confirm email** OFF while testing, so sign-up logs you
   straight in. Turn it back ON before public launch (the app handles both:
   with confirmation on, sign-up tells the player to check email, then sign in).
6. Launch ORBIT -> Settings -> **Account · Cloud save** -> Create account.
   Status should read `Signed in as ... · Synced HH:MM`.

### How sync works
- Guest/local is the default; local save is never deleted by cloud errors.
- On sign-in: profile row is created, cloud save is pulled. If cloud and
  device differ materially (coins/kills/level/map/shards), the app asks
  **Use cloud save / Keep this device** — nothing is overwritten silently.
  Otherwise the newer save wins.
- While signed in, saves push debounced (~4s after changes) plus manual
  **Sync now**. Offline shows `Offline — will retry` and retries on reconnect.
- Session (access + refresh token) persists locally; refresh is automatic.

### Designed now, live in phase 2
`watch_points_ledger` is append-only and client-read-only: points are minted
only by security-definer RPCs (`orbit_award_watch_points`,
`orbit_redeem_watch_points`, `orbit_redeem_referral_code`) so JS edits cannot
farm points. The RPCs currently raise "not live yet"; phase 2 adds watch
session verification, the 120 WP/day cap, redeem pricing and referral credit.
`creators` is public-readable for the Watch partner list; writes are
service-role only.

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
- 0.20.0 Reset all progress + Beatriz test partner + Blaze rejected: one-time save-epoch reset (epoch 1) — pre-reset save archived on-device (orbit-backup-epoch0, never overwritten) with copyable backup code in the reset modal + Settings restore; settings/strip/a11y/auto-combat kept, everything else wiped (heroes/loot/skins incl WOOF/BANANA/prestige/pets/loadouts/Watch Points+code); cloud epoch gate (pre-reset cloud never resurrects) + orbit_reset_progress RPC deletes server items/zeroes Watch ledger/clears referrals, items sync gated until server reset lands; manual type-RESET reset; import orbit-save-3/4 explicit override. Beatriz (kick.com/beatriz, GTA/Valorant) is a TEST PARTNER (no deal/payout, viewing not verified): TEST PARTNER badge, code BEATRIZ +30 WP once (fresh after reset), URL detection, stop-earning + panel-close stop, local test ledger (Lisbon day), server Watch ledger RPCs (heartbeat/claim/redeem/referral, idempotent) with LOCAL TEST vs SERVER LEDGER badge. ONE SQL paste: supabase/migrations/20261221_orbit_reset_epoch.sql (affix + reset + Watch; older equip/affix files superseded). Blaze evaluated and rejected (docs/blaze-evaluation.md); build.yml no longer duplicates the Windows release build on main. Strip view-only, mirrors epoch. Playtest scripts/playtest-200.mjs, captures reset200/.
- 0.19.0 Strip animations: uniform scale (M/L hero squeeze 27%/45% gone), DPR backing, boss h168 + anchored HP bar; mirror sends animSt/ultFx/dying so hurt/dodge/victory/ult/death + damage floaters + impact bursts reach the strip; enemy hurt knockback/flash/squash (no corpse flicker), weapon-to-chest projectiles with tapered trails, phase-synced walk + scrolling ground/parallax, readable attack timing, single enemy telegraph/strike/recovery, reduced-motion canvas, part cache 640+prewarm, glow sprite/composite flash, Focus true 15fps. Strip view-only. Playtest scripts/playtest-190.mjs, captures stripanim190/.
- 0.18.1 Hotfix: What's New modal could not be closed (only Play button was inside the hidden changelog row) — visible ✕ + Play, Esc and backdrop click on whatsNew/welcome-back/victory, Cancel + Esc + backdrop on the close-main dialog, boss banner/toast click-through, frontend test guard against interactive elements inside always-hidden containers. Playtest scripts/playtest-181.mjs.
- 0.18.0 Strip companion: Ambient/Focus/Ghost/Hidden presets (right-click strip, Settings, tray checkmarks), click-through via Tauri set_ignore_cursor_events with Ctrl+Alt+O + tray exits (Ghost refused if hotkey registration fails), opacity 30-100% (heroes >=85%), S/M/L sizes, magnetic snap L/C/R, Ctrl+Alt+R reset, swap monitor, always-on-top On/Off/Off-over-fullscreen; toast tiers (silent/notable coalesced chip max-1/interrupt) + recent feed + while-away digest, chip click = intent to main panel; perf throttle (Focus 15fps, hidden/document-hidden paused, FPS 15/30/60, Watch pauses when hidden); a11y (reduced motion OS+override, reduce flashing, mute-when-unfocused, text 100/125/150%, rarity letter+shape, keyboard strip menu); close-main ask/tray/quit, auto-start default OFF (tauri-plugin-autostart), strip-only start, real pause combat; streamer mode; one-time strip hint. Strip still view-only mirror. Release workflow now publishes from main by package.json version (tag pushes still work; dispatch can rebuild an old version/ref). Playtest scripts/playtest-180.mjs.
- 0.13.0 Part-separated characters + AUTO-COMBAT: heroes/costumes/enemies built from anatomical parts on skeletal rigs (docs/character-rigs.md, scripts/build-part-rigs.mjs); party casts skills alone (AUTO toggle default ON, per-skill right-click), cooldowns enforced, ultimate x1.0@50% to x1.8@100%.

### 0.10.8 — Square item icons + game UI design skill (2026-12-20)

All 28 item icons regenerated as square 256px icons (optically centered object, ~80% live area, safe padding, no baked frame) replacing tall card art + CSS crops. New custom skill `game_ui_design` with HUD/icon vocabulary and critique loop.

### 0.10.7 — Item icon alignment + items DB live (2026-12-20)
- Item icons square-cropped on the object (`ITEM_CROP` per-icon object-position,
  audited all 28) in equip slots, inventory and Cube — no more narrow tall
  cards floating in square slots.
- Items DB verified live: catalog 28 rows, grant/equip/unequip RPCs pass,
  wrong-slot equip rejected server-side.

### 0.10.6 — Item icon sizing (2026-12-20)
- Equip slots, inventory grid, Cube and hotbar: tall item/skill art is now
  contained at ~70-84% of its slot with padding and drop shadow instead of
  full-bleed cover-crop. Equip slots show rarity-coloured frames + slot tag;
  empty slots are dashed with a small label. Design only.

### 0.10.5 — Items in DB + formation board (2026-12-20)
- Supabase phase 2 migration `supabase/migrations/20261220_orbit_items_phase2.sql`:
  `item_catalog` (28 items seeded, public read), `player_items` (owner-read RLS,
  one equipped per hero/slot unique index), RPC-only writes
  (`orbit_grant_item` / `orbit_equip_item` / `orbit_unequip_item`, security
  definer, validates ownership + slot + level). **Run it in the SQL editor**
  (dashboard → SQL → paste file → Run); until then inventory stays local.
- Client: signed-in inventory/equipment syncs to DB (union merge, no loss),
  guest/local unchanged. Gear is now 4 real slots per hero
  (weapon/armor/ring/amulet) and stats apply: ATK/power + crit → DPS,
  armor DEF → damage reduction, HP → party max, ring SPD → haste.
- Formation: portrait cards BACK/MID/FRONT + bench row, tap-to-swap or drag.
  No more text boxes / swap buttons.

### 0.10.4 — HUD round 2 + Hero sheet (2026-12-20)
Dev buttons (Rig overlay/Check for updates) moved to Settings; text skill
chips replaced by icon party strip (face, position/Lv, 3 skill icons,
locked = grey silhouette + price); duplicate Party HP/Ultimate bars removed
(canvas party frames own it). Hero window: wider sheet, 132px portrait
(fixed broken Sorcerer/Hunter/Slayer portrait), 66px equip slots around,
stat tiles, 5-col rarity inventory. Design only, icon bar untouched.

### 0.10.3 — HUD overhaul (2026-12-20)
Reference-first HUD pass (TBH, MMO party frames, Pinterest HUD boards — board in
`hud103/reference-board.md` in the dev tree): canvas overlay party frames
(portrait/Lv/HP+shield/Ult per formation hero, locked greyed), segmented boss
bar on Maps 10/15/20, stage tracker top-right, big combo + buff chips
(haste/shield/ult/gold/XP/synergies), next-goal tracker with progress,
segmented currency counters, chunkier hotbar, obtained-style toast, dock
mini-HUD (HP/Ult/combo). Design only, no mechanics/prices, icon bar untouched.

### 0.10.2 — Supabase project plugged in (2026-12-20)
- `dist/config.js` now carries Guilherme's live project URL + publishable
  key (public-safe, RLS protects). Project probed live: auth healthy, email
  sign-up on, email confirmation ON (mailer_autoconfirm=false).
- Migration NOT run yet: profiles/game_saves/creators/referrals/
  watch_points_ledger all 404 PGRST205. One paste left: SQL Editor ->
  supabase/migrations/20261220_orbit_backend_phase1.sql -> Run.

### 0.10.1 — Backend phase 1: Supabase accounts + cloud save (2026-12-20)
- Plug-and-play Supabase: `supabase/migrations/20261220_orbit_backend_phase1.sql`
  (profiles, game_saves, creators, referrals, watch_points_ledger + balance
  view, RLS owner-only, phase-2 RPC stubs) and `dist/config.js` placeholder.
  No project keys invented; empty config = guest/local mode.
- Settings -> Account: email/password sign up/sign in/sign out, session
  persistence + refresh, fetch-only client (no CDN, works offline).
- Cloud save: pull on login, material-difference conflict chooser, debounced
  push + Sync now, `Local only / Synced HH:MM / Offline — will retry` status.
  Local save never lost on cloud errors.
- Verified with mock-fetch headless harness (guest, sign-in+first push,
  conflict apply, offline fallback, sign-out). Native Windows + live Supabase
  project still pending Guilherme setup (see Backend section).

### 0.10.0 — ORBIT is the game (2026-12-20)
Big release. Dashboard removed, stream became a game mechanic.
- **Removed**: Command window/button (projects, agents, decisions, anchors,
  shiny, social dial), Break button + return card, messages panel/presets,
  agent haste source (rune/path haste stays real, cap x2.50).
- **Watch tab** (was Browser): partnered creators list (placeholders labelled,
  Kick preset not claimed as partner), stream panel + dock strip farming.
- **Watch Points**: 1 WP/min while Watch tab open+visible, cap 120/day,
  persisted. Redeem: chest 30 WP, 5 shards 60, 500 Stardust 20,
  skin voucher (−20◆ on next skin) 100.
- **Creator referrals**: enter a code for +30 WP once; creator gets referral
  credit. Local prototype — server verification/partner deals at public launch.
- **Daily quests are game quests** (kills/chests/Watch Points/maps) in Portal.
- **Save migration**: old saves load, heroes/loot/currencies preserved,
  dashboard fields pruned; export is game + Watch Points.
- Headless verification; native Windows pending.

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

### 0.9.6 — Haste, Gold & XP runes are real (2026-12-20)
- Haste wired to attack speed: build/rune/Speed-path/affix haste +6% per level, each running agent +18%, total capped x2.50. Attack animation windows scale with period (phase units unchanged). Agent haste converted from hidden per-hit damage to attack speed (same DPS, faster shots). Hero DPS displays include haste.
- Gold rune: +10% coins per level (kill drops, chest coins, offline coins, coins/min display). XP rune: +10% party + hero XP per level; level-ups chain.
- No price changes. Headless verification; native Windows pending.

### 0.9.5 — Skins for all classes, maps check, physics (2026-12-20)
- Animated skin sprite sheets (idle/walk/attack/ultimate) for all 6 hero classes in canvas + strip; no hue-shift/static skins.
- Maps 1–20 audited: Map 19 distinct background, props for Maps 11–20, per-map ground colour, goal text per map/boss, HP bar above heads.
- Physics: enemy attack telegraph before the hit, dock projectile/HP geometry, queue spacing, approach/scroll sync, DT cap raised for low-fps.

### 0.9.4 — Hero slots repriced (2026-12-20)
- Hero slot 2 = 25,000 coins, slot 3 = 150,000 coins (Guilherme-approved after economy sim: ~400 coins/min early, slot 2 ~1h save-all). Existing saves keep unlocked slots/heroes.
- All price references updated (rune nodes, roster, next-goal, tutorial, What's New); stale 5,000/25,000 rune-button labels fixed.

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
