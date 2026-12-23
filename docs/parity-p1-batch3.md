# P1 batch 3 — host loop + intents + Tauri bridge (0.26.7, 2026-12-23)

JS sim still authoritative by default (bridge flag OFF, JS fallback on any
error); no balance/mechanics/price change, epoch 1, no wipe, icon bar
untouched, strip view-only mirror never inits the core or writes.

## Correction: butler claim in batch 2 doc was false

`docs/parity-p1-batch2.md` claimed no itch/butler step exists and itch does
not auto-update. That was wrong: the remote release workflow **does** have
a butler step (verified against the remote 2026-12-23); the local checkout
the batch-2 audit read was behind the remote. The batch-2 section is
corrected in place. Do not re-derive release behaviour from a stale local
`.github/` copy.

## Host loop: `Core::tick(dt_ms)` (`host.rs`)

Fixed 60fps frame steps (JS DT units), sub-frame remainder carried, and
the injected clock advances per frame (1000/60 ms, remainder carried), so
the outcome is identical for any host chunking (100/250/1000ms tested).
Wall clock only resyncs after >2s drift (`sync_clock`, tab sleep).

Ported chain-exact from `dist/index.html` (order: walk → hero spawns →
regen → enemy attack → projectile impacts → 250ms timers):

- draw() frame sim 2338–2351: play time, enemy walk-in (2.6/frame to
  x=880) + idle sway, hero attack scheduling (attackT −= haste, period 55
  frames with carry, formation back-to-front order, hunter explosive
  every 5th shot with comet_crossbow), projectile flight/impact
  (vx=13+2·hero, crit draw at impact), regen/shield tick every 180 frames
  (timer resets to 0, priest heal/shield caps, sun_staff aegis sim draw
  kept), enemy attack every 80 frames (carry kept; partyHit(enemyDmg),
  thorns, combo-decay draw with taunt short-circuit).
- `enemyDmg()` 1919 + boss phase/enrage checks (`checkBossPhase` 1871:
  phase transitions logged as events; enrage derived from boss_start,
  +3%/5s after 90s / 60s Torment, applied in enemy_dmg).
- 250ms intervals: ult trickle 1940 (boss 2.6 / normal 1.4 per sec,
  fierce + sun_staff multipliers, enemyX≤900 gate) and auto-combat
  scheduler 2046 (`auto_tick`, already in core).
- 3s bench-priest interval 3794 (heal/shield toward caps; JS has no
  paused check — quirk kept), 2.5s speed-challenge timeout 3788.
- Guards: strip never ticks; paused freezes frame sim + ult/auto exactly
  like JS. Render-only timers (cooldown UI, panel refresh, mirror, chips)
  stay host concerns.

Seeded test: fresh core, seed 12345, 10 min of ticks → kills/coins
advance, frame=36000, identical (kills, coins, ult, RNG state) at
100/250/1000ms chunking and across repeat runs.

## Intents (`intents.rs`)

- Buy/upgrade: `buy_slot` (12,000/150,000), `buy_rune` (+craft prog),
  `upgrade_build` (mastery before dust), `buy_path` (skill paths),
  `buy_passive` (shard cost from UI table, as JS), `buy_hero_passive`,
  `buy_pet`. Prices/formulas copied exactly.
- Reroll: `reroll_affix` (60·2^rr dust, tier kept, pending keep-or-take)
  + `reroll_resolve` (cnt.reroll + craft prog, 170 wrapper).
  confirmSpend is the host's job (`confirm_yes`, default true).
- `compare_inst` (swap-in/measure/restore exactly, partyEhp added),
  `auto_equip_preview` (dps/tank/balanced scoring, locked-slot and
  keep-set 2pc rules, stable sort) + `auto_equip_apply`, and the ptree
  Auto-Equip+ hook now runs inside `grant_inst` (3683–3684).
- `act(action, args)` dispatch: openChest, ultimate, cast, buySlot,
  buyRune, upgradeBuild, buyPath, buyPassive, buyHeroPassive, buyPet,
  reroll, rerollResolve, equipInst, autoEquipPreview/Apply, compareInst,
  setStage, setDiff, prestige. Unknown action / strip → Err (JS fallback).
- `snapshot()` = serialized State + derived readouts (ult, ultCdLeftMs,
  enemy/party HP, bossPhase, enrageMult, skillCdLeftMs, frame,
  projectiles, pendingReroll) + drained event log + result.

Deferred (JS only): awaken, skins, talents, loadouts/presets, ptree
purchases, attune, temper-buy, cube upgrade/synth/alchemy UI intents,
formation editing, watch/cloud/db grants. Their sim effects already read
from State in core; only the purchase/UI intents remain JS.

## Tauri bridge + JS slice

- `src-tauri/src/lib.rs`: managed `Mutex<Option<Core>>` (`CoreBridge`),
  commands `orbit_core_init(state_json, seed, now_ms)` (epoch-checked),
  `orbit_core_tick(dt_ms, now_ms)`, `orbit_core_act(action, args_json)`,
  `orbit_core_snapshot()` — all returning snapshot JSON.
- JS (end of `dist/index.html`): flag = `localStorage
  orbit-core-bridge=1` or `?core=1`, **default OFF** (frontend test guards
  the opt-in check and that nothing auto-sets it). Strip returns before
  anything. Flag on + no Tauri → clean `no-tauri` fallback, JS sim runs.
  Flag on + Tauri → init core from `S` (seed from `__orbitRngState`),
  250ms interval tick (hidden-tab dt clamped), snapshot applied into `S`
  + `sync()`, events logged; openChest/ultimate/cast routed via
  `orbit_core_act` with JS fallback (original function) on error.
- Known slice limit: JS draw/interval sim still runs between snapshots
  while the bridge is active (snapshot wins every 250ms). Gating the JS
  host timers when active — and strip mirror from core state,
  suspend-main RAM win — are later batches. Native Windows check of the
  bridge (flag on, real Tauri) still pending; headless covers flag-off
  default + flag-on/no-Tauri fallback with zero JS errors.

## Parity

All six golden traces still replay to the exact fixture hashes
(fresh/mid/torment/cube/auto/offline); cargo suite 33 tests (25 batch-2 +
8 new host/intents). No parity claimed beyond the traces + the seeded
tick determinism test.
