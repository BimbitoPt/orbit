# ORBIT balance rebuild — 0.22.0 / 0.23.0

Audit (0.21.0, Guilherme: Act 3 + 2M coins + all prestiges in hours after the
reset, "torment isnt really torment") found: the balance sim modeled 910 DPS
for a Map 20 party while the real uncapped stack (build/runes/stars/talents/
synergy/set/haste/crit passives/flat skills/ult/lifesteal) dealt 8k–35k;
bosses died in 1–5s, lifesteal 5% uncapped out-healed all incoming damage;
two infinite loops (loadout rune snapshot + free respec; salvage undo with
clamped dust subtraction); prestige repeatable with zero kills; synth +7
forge permanent at flat cost (~+0.58 forge/kill); coin curve rewarded
back-farming low maps at 16–39× efficiency; tiers farmable on any map.

## Tier table before → after (0.22.0)

| Tier | HP | Dmg | Coins | XP | Dust/shard |
|---|---|---|---|---|---|
| Normal | 1 → 1 (bosses ×5, Act II trash ×1.8, Act III ×2.5) | 1 | 1 | 1 | 1 |
| Hard | 1.8 → 1.5 | 1.5 → 1.25 | 2 → 1.8 | 1.5 → 1.4 | — → 1.3 |
| Nightmare | 3.2 → 2.5 | 2.2 → 1.55 | 4 → 3 | 2.2 → 2 | — → 1.7 |
| Torment | 5.5 → 4.5 | 3.2 → 1.75 | 6 → 4 | 3 → 2.6 | — → 2.2 |

Torment also: boss loot floor Epic, affix tier III, 2 boss rolls, boss
enrage +3% dmg/5s after 60s (90s other tiers). Tier coin/XP bonus decays
below the frontier (full within 2 maps, −25%/map, ×1 at 6+ below) and
coins/dust/shards/chest chance fall off ×0.85 per map below maxStage.
Chests (6%/kill) are stamped with drop stage+tier; contents stage-scaled.

## Caps (bind late only, no confiscation, epoch stays 1)

Forge effective cap 150 (raw excess dormant, new excess converts to
Stardust), synth cost 3◆ + 800×1.28^CubeLv coins, build.atk eff 8,
crit 45% (total crit ×2.33), haste ×1.5, hero level +7% to Lv40 then +2%,
stars +8%, highest synergy only, set total +18%, affix caps Sharp 12 /
Bossbane 15 / Executioner 12, lifesteal 1.5% cap 60 HP/s, shield tick
cap 75, flat-skill equipPower ×0.5, ult 420+45×stage CD 45s, gold/XP
rune +5%/lv cap 20, greed +25%. Pseudo-crit double-count removed.
Loadouts no longer store/restore runes; salvage undo requires the dust
balance (and expires in 5 min) — both printers closed, proven net ≤ 0
in scripts/playtest-220.mjs.

## Pacing (scripts/timeline-sim.mjs, full-stack model)

Gate kills 200/300/450 per map by act (was 25; 475 → 4,800 gate kills to
the Drift), hero XP 70·lv^1.45, coin avg 4×1.16^stage, slot 3 repriced
150k. Deviations from the audit spec, sim-justified: boss HP ×5 not ×8
(rich Torment TTK target 60–100s under caps), synth coin cost
800×1.28^lv not 500×1.12^lv (forge cap reachable in ~2h otherwise).

| Milestone | 0.21 optimal | 0.21 casual | 0.22 optimal active | 0.22 casual strip |
|---|---|---|---|---|
| Slot 2 | ~13m | — | 0.8h | 2.7h |
| Slot 3 | 14m | — | 3.7h | 11.6h |
| Entropy | — | — | 1.1h | 3.9h |
| Throne | — | — | 2.1h | 7.1h |
| First Drift | 9m | 37m | 4.7h | 14.4h |
| 2M coins | 59m | 7.4h | endgame sink territory (attunement 0.24) | — |

Casual strip-running at 2–3h/day: Entropy day 1–2, Throne ~day 3,
Drift ~1 week; the 0.24 prestige ladder + ascension stretches the cap
to weeks. Rich save (2M, P5, capped stack): Drift Normal TTK ~21s,
Torment ~94s with enrage and incoming ≈ heal throughput (borderline
Knight/Priest clear, glass/no-Priest wipes). Back-farm Torment Map 10
pays ~1.3k coins/h vs ~190k/h frontier trash.

## 0.24.0 prestige ascension + sinks (0.23.0 was performance)

See changelog in dist/index.html. Ladder P1 Entropy Normal → P2 Throne
Normal → P3 Drift Normal → P4 Throne Nightmare → P5 Drift Nightmare →
P6 Drift Torment → P7+ Drift Torment + Endless depth 10·(P−6), fresh
campaign kill required since last prestige, return below the gate.
Ascension enemy HP ×1.12^P (spec ×1.25^P makes the P6 gate unreachable
under the caps — sim-checked), dmg ×1.03^P, rewards ×1.22^P, prestige
bonus ×1.15^P softcap ×4 at P10, heals/shields ×1.10^P. PP once per
gate; tier-2 PP tree (6 nodes), Torment Attunement I–V coin sink,
awakening stars 6–10.
