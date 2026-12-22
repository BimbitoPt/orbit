# ORBIT performance research — 2026-12-21 (0.23.0 layer, shipped inside 0.24.0)

Guilherme reported lag and asked about WebGL / Tauri rendering. Verdict:
**no WebGL migration.** ORBIT's scene is dozens of sprites; Canvas2D on desktop
handles ~10k sprites at 60fps when op cost is controlled. The lag was op cost,
not the API: ~2,300–3,100 canvas ops/frame, ~5× full-screen overdraw, panel
`backdrop-filter` blur over an animated canvas, per-frame `ctx.filter` /
`shadowBlur`, an uncapped rAF loop, and a 35–43ms `sync()` panel rebuild on
every kill/cast.

## Engine facts

- Tauri on Windows renders through WebView2 (Chromium/Edge runtime); GPU
  rasterization/compositing is on by default. There are no supported
  browser-argument flags to flip for this, and shipping `--enable-gpu`-style
  args is not a supported lever — fix the page, not the runtime.
  (Microsoft Learn, WebView2 performance best practices; Tauri docs,
  webview runtime / platform notes.)
- MDN's canvas optimization guidance is exactly the shape of this fix:
  pre-render static/repeated content to offscreen canvases, batch draw calls,
  avoid state changes (`fillStyle`, `globalAlpha`, shadows, filters) per
  sprite, avoid full-screen alpha fills, and cap frame rate to what the
  display/game needs. (MDN, "Optimizing canvas".)
- `ctx.filter` and `shadowBlur` force offscreen passes per draw; both are
  classic Canvas2D perf cliffs. Bake tints into cached sprites and use a
  pre-rendered glow sprite instead.
- `backdrop-filter: blur()` over a continuously animating canvas forces the
  compositor to re-blur the backdrop every frame. Panels were ~95% opaque
  anyway; removing blur and raising opacity keeps the look.
- Benchmarks of batched 2D rendering (e.g. PixiJS ParticleContainer, debuff /
  canvas sprite benchmarks) show the win is batching + texture/atlas locality,
  not WebGL per se at this sprite count. A WebGL rewrite would buy headroom
  ORBIT does not need and cost the part-rig/tint/strip parity it relies on.

## Profile (headless Chromium, software raster — ops transfer, fps relative)

Seeded 3-hero party, Map 20 boss / Map 3 trash / strip M, 5s windows,
`perf-harness.mjs` (proactivity/orbit-perf-2026-12-21):

| scenario | before ops/frame | after ops/frame | before fps | after fps | DOM mut/s before → after | sync() avg before → after |
|---|---|---|---|---|---|---|
| main boss | 2,725 | ~755–799 | 5.2 | 27–52 (VM variance) | 289 → ~123–142 | 19.8ms → 0.2ms |
| main trash | 3,019 | ~970 | 11.6 | ~33 | 1,105 → ~139 | 21.2ms → 0.34ms |
| strip M | ~289/draw | ~264/draw | 30 draw | 30 draw | 521 → 4 | — (applyMirror ~0.4ms) |

Native WebView2 GPU raster will be far faster than software-raster headless;
treat ops/frame, JS ms/call and DOM rates as the transferable numbers.

## Optimizations shipped (0.23.0 layer)

- **Baked scenery**: bg (second copy = visible sliver only) + stars,
  silhouettes, midground, props, ground, tint, gradient rendered once into a
  1328×704 offscreen layer, blitted per frame. Rebake on stage change, scroll
  >12px, bg load, custom-prop change, or every 400ms (time-based, so lag
  cannot cause rebake storms; lantern/mist/mote animation advances ~2.5Hz in
  the bake, actors stay 60fps).
- **FPS cap**: main 60 focused / 30 unfocused via rAF accumulator (correct on
  120/144Hz), skip redraw when paused + unchanged. Strip keeps preset caps.
- **No backdrop blur** anywhere; panel/header/glass opacity raised to keep look.
- **No per-frame `ctx.filter`/`shadowBlur`**: Throne hue / dark-enemy /
  hurt-brightness are baked tint variants in the part cache (filter applied
  once at cache creation); First Drift / dark glow, projectiles, pets and
  awakened heroes use a pre-rendered glow sprite.
- **Light sync**: kill/cast path is `syncFast` only when no panel is open;
  full panel render on force, panel-open (toggleWin hook), or deferred
  coalesced 1.5s. Dirty text/width writes in syncFast/renderHud, skill-CD
  writes only on pct/second change, panel timers sig-guarded + strip-guarded,
  inventory O(1) cheap sig before the O(n) sig.
- **Memoization**: `partyAffix`/`hasteMult` keyed by formation + equipped
  uids + affix tiers; `instByUid` Map. Particles batched by color+alpha
  bucket (one path per bucket); awakened stars one path; nameplate solid fill.
- **Strip**: DPR cap 1.5, cached client size, 16ms tick, change-only
  dockInfo, `renderAuto`/`renderUlt` sig-guards, strip-irrelevant timers
  guarded (`IS_STRIP`). Strip remains view-only (0 save writes verified).
- **Part cache LRU** (touch on hit, evict oldest past 640) + main-window
  idle prewarm: `img.decode()` + part bake for party/enemy sheets and bg.
- **Mirror single transport**: Tauri event primary; localStorage only as
  fallback when no Tauri emit, strip watchdog poll (1s, parses only if no
  snapshot for >2.5s) covers event failure / main restart. Strip local clock
  unchanged, so main-minimized animation parity holds.
- **Settings → Performance**: perf debug toggle (off default; FPS, frame ms,
  bake count, sync light/full, GPU renderer string via
  `WEBGL_debug_renderer_info`, flags SwiftShader/software) and particle
  density Low/Medium/High. Everything clickable verified in playtest-230.

Not done: asset-as-files migration (22.7MB base64 in both windows) — decode
prewarm shipped instead; revisit only with a measured startup/memory problem.

## Native Windows checklist (Guilherme)

1. Update to 0.24.0 (includes this layer), play Map 20 boss + trash map:
   should feel smooth; scenery identical, lanterns/mist step subtly.
2. Settings → Performance → Perf debug ON: check FPS ~60 focused, frame ms,
   and GPU line — if it says SwiftShader/software, that's a driver/WebView2
   GPU issue, screenshot it.
3. 120/144Hz monitor: game should run at 60, not 2.4× speed/work.
4. Open Hero/Cube/Portal panels during combat: no hitch on kill/cast;
   panel values refresh on open.
5. Strip: Ambient/Focus/Ghost, minimize main — strip keeps animating,
   stats keep updating (mirror), pause still works.
6. Particle density Low if an old GPU still struggles.

## References

- Microsoft Learn — WebView2 performance best practices:
  https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/performance
- Tauri — webview runtime / platform notes: https://v2.tauri.app/concept/process-model/
- MDN — Optimizing canvas:
  https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas
- PixiJS ParticleContainer (batching evidence):
  https://pixijs.com/8.x/guides/components/particle-container
- Canvas sprite benchmarks (debuff): https://github.com/debuff/benchmarks

## 0.25.0 CPU/RAM footprint (Guilherme: "problem is CPU and RAM usage")

Root causes measured headless (seeded rich save, software raster):
- **22.7MB base64 assets parsed in BOTH windows**, 7.3MB of it dead
  duplicate entries (227 entries, 168 unique keys, last-wins). JS heap
  ~47MB/window before a single image decoded.
- **Watch panel never stopped**: leaving Watch tab / Stop earning / hiding
  to tray stopped WP earning but the native Kick webview kept streaming
  (video decode + chat + network). Only its X closed it.
- Decoded bitmaps never evicted (`imgs{}` forever; all art = ~178MB RGBA),
  part cache count-capped 640 (~18MB main / ~10MB strip bitmaps), strip
  decoded 92 main-DOM icons it never displays.

Fixes shipped 0.25.0:
- **Assets as files**: materialise script writes final deduped art to
  `dist/assets/*.webp` at build (gitignored, generated); index loads no
  base64 chunks; `assetSrc`/`img` map `.png`→`.webp`, load on demand.
- **Watch panel lifecycle**: Rust `close_browser_panel`; frontend closes it
  on tab switch / Stop earning / window hidden (unless watch-audio ON),
  blanks fallback iframe.
- `imgs` LRU cap 18 decoded, part-cache byte cap 12MB main / 6MB strip
  (strip parts baked at 160px), strip skips main-DOM icon decode,
  save writes debounced 1s→3s.
- Settings → Performance: memory readout (JS heap + caches, labelled
  per-window) + one-tap Low-power preset (particles low, strip Focus
  15fps, Watch closed).

Before → after (same harness/seed): JS heap main 47.3→3.2MB boot,
strip 47.2→3.8MB; part bitmaps main 18→12MB, strip 10.2→4MB; strip task
74→51ms/s; save writes ~0.9→0.3/s. Main combat task ms/s unchanged
(software-raster bound headless; native GPU raster differs).
Playtest-250 11/11.

Native check (Guilherme, Task Manager → Details): update to 0.25.0,
note `orbit.exe` + `msedgewebview2.exe` (several, grouped under ORBIT in
Processes tab) memory/CPU: main+strip idle, combat, Watch open, then
leave Watch tab — panel process should disappear. Screenshot the group
expanded if RAM still looks high; Settings → Performance memory line
shows JS heap per window (excludes decoded images + Watch webview).
