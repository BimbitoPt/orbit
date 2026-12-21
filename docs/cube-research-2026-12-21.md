# Cube UX research — 2026-12-21 (0.21.0 rebuild)

Guilherme: "the way cube works is weird make it easier to use to fuse gear,etc also to salvage gear aswell use references to improve everything"

## Audit of the old Cube (0.20.1)
- Two different "fuse" systems shared 3 slots: Synthesize (any 3 + 3 shards → +7 permanent power) at top, Fuse 3 same slot+class → +1 rarity buried at the bottom of the loot panel. Result tile always said "+7 POWER".
- Tray listed every instance sorted best-first (fodder at the bottom), no filter, equipped/locked items pickable for consumption (warn-only in a native confirm).
- Mixed-rarity fuse used min rarity +1: Epic + 2 Commons → Uncommon (silent waste). Result was pre-rolled and shown in the confirm, so cancelling re-rolled free (result fishing).
- Bulk salvage only took "duplicates" and its last-copy protection was buggy: with 2+ copies of a base, every copy was eligible, so it deleted the last copy too.
- Every action used native confirm(); forge choices showed no Power/class/compare; pity text hardcoded /25.
- Clicks: fuse 9 Commons = 15 in-window (3× pick3+action+confirm); salvage 20 individually = 60; bulk salvage = 2 but only if eligible.

## References
### TBH: Task Bar Hero — Hero-dric Cube
- Synthesis 9 same-grade/category → 1; below Immortal always grades up, top tiers can return same grade with no pity — the top complaint. https://tbhtaskbarhero.gamixo.org/wiki/cube · https://taskbarherodb.wiki/guides/synthesis-odds/
- Auto-Fill launched unfiltered ("will grab anything", lock keepers first); mode dropdown caused synthesis/alchemy confusion. https://games.gg/tbh-task-bar-hero/guides/tbh-task-bar-hero-alchemy-guid/
- 1.4.0 QoL roadmap: filtered Auto-Fill settings, exclude-unique, batch processing with aggregated results, skip animation. https://steamcommunity.com/games/3678970/announcements/detail/272068436871348242
### Diablo 3/4 — Kanai's Cube + Blacksmith
- Salvage-all by rarity baseline; legendaries/set excluded from bulk, individual confirm. https://blizzardwatch.com/2015/07/25/introduction-artisans-diablo-3/ · https://www.pcgamer.com/diablo-4-salvage/
- D4 changing "Salvage All" scope to include legendaries burned players — never silently widen a bulk button. https://www.gamespot.com/articles/diablo-4-community-warns-that-latest-patch-changed-how-item-salvaging-works/1100-6523489/
- No material preview is an anti-pattern (random yields, reported after). https://www.gamesradar.com/diablo-4-salvage/
- Kanai Fill never auto-picks the unique item, only fungible materials; targeted recipes preserve type/set. https://diablo.blizzplanet.com/blog/comments/blizzcon-2016-diablo-iii-dev-talk-panel-transcript/3
- Mystic reroll shows pool first, keep-or-take, never worse. https://www.purediablo.com/blizzard-provides-mystic-enchanting-answers
### Last Epoch / AFK Arena / Legend of Slime / PoE
- Last Epoch removed fracture: craft always succeeds, randomness in cost; outcome shown. https://devtrackers.gg/last-epoch/p/455f84d2-crafting-changes-coming-to-eternal-legends-update-0-8-4
- AFK Arena Auto-Select picks fodder to next grade milestone; top tiers hard-protected from feeding; invested points refunded. https://progameguides.com/afk-arena/how-to-enhance-gear-in-afk-arena/ · https://www.afk.global/afk-arena/guides/gear
- Legend of Slime duplicate fuse cascades with chain result screen. https://www.theclashify.com/legends-of-slime-guide-2023-traits-how-to-level-up-slime/
- PoE affinity routing + filter strictness presets; reject hidden recipes/paid tabs. https://www.poewiki.net/index.php?title=Stash

## Patterns applied in 0.21.0
1. Tabs (Fuse / Salvage / Forge / Item), not scroll anchors or mode dropdown; commit buttons name the verb + count + yield.
2. Auto-fill lowest-value eligible first; equipped/locked/legendary/new/set/best-per-slot-class hard-protected from auto/bulk (not confirmable).
3. Fuse-all batch with preview (groups, consumes, produces by rarity) + aggregated result; always grades up (no same-grade brick); same slot+class+rarity groups only.
4. Salvage by rarity ceiling with exact Stardust preview + breakdown + protected count; confirm only when Epic included; undo restores items and dust.
5. Preview before commit everywhere; no native confirm for routine bulk; pity shown with real soft/hard values.
6. Inventory multi-select → send to Cube fuse/salvage; rarity letter+shape badges; tray sorted fodder-first with protected greyed + reason.
7. Economy unchanged: same salvage yields (15/25/45/90/200), same fuse/synth/forge/reroll/temper costs — fewer clicks, same numbers.
