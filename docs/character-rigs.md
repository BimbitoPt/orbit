# ORBIT part-separated character system (0.13.0)

## Format
A character is: (1) a 4x4 frame sheet in `dist/assets/rigs/<name>_sheet.png`
(rows idle/walk/attack/ultimate-or-hurt, key poses preserved from original art),
(2) one rig entry. Rig types live in `PART_DEFS` in `dist/index.html`:
`hero`, `beast`, `flyer`, `blob`, `boss`. Enemy type mapping is
`ENEMY_RIG_TYPE`; per-character animation amplitude is `RIG_PERSONALITY`
(Knight heavy .65, Hunter quick 1.35, Slayer aggressive 1.45, boss .55...).

Each part is `[name, x0,y0,x1,y1, pivotX,pivotY]` in normalized frame
coordinates. Parts are separated at runtime with overlapping feathered masks
and drawn back-to-front around bone pivots:
accessory (hair/cloak/tail, spring lag) -> backArm -> legBack -> legFront
(hip pivots, procedural walk swing + foot lift) -> torso (breathing) ->
head (tilt/bob/blink) -> frontArm+weapon (shoulder pivot, attack rotation).

## Add a character
1. Drop `<name>_sheet.png` in `dist/assets/rigs/` (+ embed via assets-data chunk).
2. Add `ENEMY_RIG_TYPE[name]` or reuse `hero`; optional `RIG_PERSONALITY[name]`.
3. Tune part boxes only if proportions differ (big head, long tail, wings).

## Separated PNG layers
`scripts/build-part-rigs.mjs` extracts named part PNGs + `rig.json` from a
sheet for inspection/artist replacement. A part can later ship as its own
transparent PNG on the same aligned canvas; animation code is unchanged
because transforms are per-part-name.

## States
idle (breath/sway/blink), walk/run (leg swing, foot lift, dust events),
attack anticipation/strike/recovery (frontArm rotation + torso lean),
ultimate, hurt (head>torso>legs recoil), dodge, victory (arms up hops),
enemy death fall. Dock/strip uses the same `drawRigged` at smaller size.
