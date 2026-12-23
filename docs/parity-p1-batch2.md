# P1 batch 2 — Rust loot pipeline + combat intents (0.26.6, 2026-12-23)

JS sim still authoritative (flag fallback, no JS sim removal); no
balance/mechanics/price change, epoch 1, no wipe, icon bar untouched,
strip view-only mirror never writes.

## Replay result: all six hashes match

`crates/orbit-core/src/parity.rs` constructs the exact
`scripts/parity-trace.mjs` scenario states, runs intents on the virtual
clock (vt0=1767225600000, +100ms steps), projects the canonical subset and
hashes it. Every fixture hash matches bit-for-bit (RNG state, loot
instances, affixes, eq, coins/shards/dust/chests, ult, casts):

| Scenario | Hash (JS fixture = Rust replay) |
|---|---|
| fresh | `bb90e3169f603ea66717104e619421700fa85712a6b11ac8dcd775e76c008d73` |
| mid | `66121890130554a6ee017be6eea82ba94ab04ec37cbe28281838ba990a0747b3` |
| torment | `6708f023d4e522664a292fefaa8b6fd1bcdcadf86b71a1ebab9eaca49a62af01` |
| cube | `df94411cba9c0985e0678c8af0bb99edc9814ceb45eeaad2d7587b4b1d01f90d` |
| auto | `98784b227d0f46812524f32ea2c95460a60282bdc12cda0df69eb0a9763fbcdc` |
| offline | `7ea1e0256f380cd1f4153a98bd907ea6446d6fb1e10d34029b030245330aa1d7` |

Parity is claimed only for these traces. Cube includes the equipped-fuse
trap (migrateLoot repair equips uid1, so the fuse is refused), synth,
targeted forge, temper, salvage; torment includes the prestige ladder
gate at i=200; auto includes the 250ms scheduler at 100ms steps (37 casts).

## What landed

- `core.rs` — `Core` owns State + all sim globals outside `S`: skillCd,
  ult-gain window/amount, noUltGain, lifesteal window/amount, auto
  scheduler (next/lastCast/casts/bySkill), bossStart/phase, knightGuard,
  benchChain, inSkill, wipe guard, coin events/session, cube/forge
  selections. Injected ms clock (+ tz offset for weekKey). ensure170,
  daily/weekly/dungeon rollovers, dailyProg, tier rewards, checkAch +
  achProg170, completion, sync light/full.
- `loot.rs` — rollRarity160/pity (hard guarantee draws no RNG),
  starterBase261, smartBase (jewelry bias, wishlist, 70/20/10 buckets,
  stage/rarity target weights), rollAffixes/rollAffixKey/tierFor
  (weighted pick `r<=0`, conditional tier draws), makeInst/grantInst
  (codex/legFound chain), syncLootCounts, equip/unequip gates
  (class + wearing-hero level), migrateLoot with separate mulberry
  seeded by FNV-1a hashSeed(JSON.stringify([loot,heroSlots,heroGear])),
  Cube fuse/synth, targeted forge roll/choose, temper, salvage
  duplicates/inst. `serde_json` preserve_order so JS object insertion
  order survives for the migrate seed.
- `derived.rs` — heroDps/heroCrit/hasteMult/partyAffix/partyDef/
  recalcGear/heroItemStats, sets/synergy/legendary, bench, tier/
  frontier/pity/pet/rested/enrage helpers. Math.pow→powf,
  Math.round→js_round, f64 op order preserved.
- `combat.rs` — effective chains only: damage 3648→1941, kill
  4643→3608→1942, partyHit 3657→1922, partyWipe 4573→3628→1921,
  setStage/setDiff wrappers, cast 3662→1988, ultimate/gainUlt buckets,
  achievements/daily/pet/tier/prestigeFresh hooks, openChest4733
  (stamped chests), prestige4653 ladder, autoTick, grantOffline
  4579→3781→1796, dungeon/challenge kill hooks.
- Tauri `orbit_core_replay(name)` command returns the Rust replay hash
  (no JS caller yet; flag fallback stays JS).

## Known divergences / not yet in core

- ptree Auto-Equip+ preview/apply inside grantInst (compareInst) — JS only.
- Deferred coalesced full sync (1.5s timer) and panel-open full sync are
  host concerns; core exposes `sync_light`/`sync_full`.
- `_wiping` 800ms reset uses the injected clock (production-equivalent;
  the JS harness timers never fire mid-scenario).
- Daily/quest/week dates derive from the injected clock (JS quest/daily
  use wall date even when Date.now is virtualized; chosen dailies empty in
  traces, so no hash impact).
- Reroll, buy/upgrade intents, watch, cloud/db grants, renderers: JS only.

## itch/butler verification — CORRECTED 2026-12-23 (batch 3)

The original batch-2 claim here ("no itch/butler step exists, itch does
not auto-update") was **false**. The remote release workflow does have a
butler step (verified against the remote 2026-12-23); the local checkout
this audit read was behind the remote, so its `.github/workflows/` copy
lagged reality. Lesson: verify release behaviour against the remote
workflow, not a stale local tree.

## Remaining P1

Done in batch 3 (0.26.7, docs/parity-p1-batch3.md): Tauri
tick/act/snapshot bridge behind flag, host loop, Auto-Equip+/reroll/buy
intents. Remaining: strip mirror from core state, gating JS host timers
while bridge active, suspend-main RAM win + native Windows check.
