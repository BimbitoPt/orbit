# Blaze evaluation — DO NOT ADOPT (2026-12-21, ORBIT 0.20.0)

## Decision

**Do not adopt Blaze for ORBIT.** Not in CI, not in the release path, not as
a required dev tool. Revisit only if it ships a supported Windows x86-64
build, a stable-toolchain story, and evidence it can drive a Tauri build.
An optional, never-required local trial shape is at the bottom.

## What Blaze is

Blaze (indexable-inc/blaze) is a standalone incremental Rust compiler and
build system — its own compiler, daemon/JIT and linker, no rustc/Cargo/LLVM
underneath. It caches per-item (function/type) work and recompiles only what
an edit touched, with headline rebuild speedups (up to ~92×) on large Rust
codebases. It is also **~2 months old** (repo created 2026-10-19, renamed
from ra-jit days later) and describes itself as young: keep `cargo check` or
CI as the final word.

Sources:
- https://github.com/indexable-inc/blaze (README: install, platform
  support, rebuild tables, "its own toolchain" / pinned nightly)
- https://ix.dev/blaze (installer endpoint referenced by the README)

## Why it does not fit ORBIT

### 1. ORBIT ships on Windows; Blaze does not support it

ORBIT is Windows-first: the release artifact is a Tauri NSIS/MSI bundle built
on `windows-latest`. Blaze's supported tiers are macOS Apple Silicon and
Linux ARM64. Windows is experimental/unsandboxed and absent from the current
stable artifacts (v0.20261203.1 `SHA256SUMS` lists aarch64 builds only); the
docs say Windows is unsupported, and there is no Windows installer in the
supported flow. A compiler that cannot build the shipping target cannot be
the build system, and a second, divergent toolchain just for local checks
buys little (see §4).

### 2. Even on Linux x86-64 it did not run here

The last Linux x86-64 build needs `io_uring`, which failed inside this VM's
seccomp profile. The installer checksum is same-origin with no signature —
it was inspected, not blind-run. That is the right posture for a 2-month-old
compiler that wants to replace rustc, and it means adoption would start with
a supply-chain exception.

### 3. Toolchain divergence is a correctness risk, not just a version pin

Blaze builds every project with its own pinned nightly Rust, whatever the
project pins, and its borrow checker is a Polonius-based reimplementation
that diverges from stable rustc (historically catching only a fraction of
rustc's borrow errors). ORBIT releases are built with stable rustc via
Tauri. "Blaze says it compiles" would not mean "stable rustc accepts it",
and vice versa — exactly the class of false confidence this project keeps
getting bitten by (headless pass ≠ native pass). CI would still need the
real cargo/Tauri build as the gate, so Blaze could only ever be an
additional, non-authoritative signal.

### 4. ORBIT's Rust is tiny; the slow parts are not Rust compilation

Measured on this tree:

- ORBIT Rust: **~750 lines** of app code (`src-tauri/src/lib.rs` 732 +
  `main.rs` 2 + `crates/orbit-core` 22; `build.rs` 61 more).
- Cargo warm no-op check: **~0.3 s**.
- One-function edit rebuild: **~3.5 s**.
- Cold Windows-target check: **~206 s** — that is the dependency graph
  (Tauri/WebView2 stack), not ORBIT's code. Blaze's per-item caching does
  not remove a cold dependency build for a target it does not support.

The actual dev loop is frontend JS in `dist/index.html` (headless Chromium
playtests, no Rust compile at all), and the release loop is Tauri bundling
on `windows-latest`. Blaze accelerates neither.

### 5. No Tauri evidence; known sandbox conflicts

There is no evidence Blaze can drive a Tauri build, and two concrete
conflicts are visible from ORBIT's own tree:

- `src-tauri/build.rs` materialises icons **outside `OUT_DIR`** — a
  sandboxed/incremental compiler that tracks file writes will fight this.
- `tauri::generate_context!` embeds the **~23 MB `dist/`** frontend into the
  binary at compile time; WebView2, NSIS and MSI packaging happen entirely
  outside any Rust compiler. Even a perfect Blaze build still needs the
  Tauri CLI + Windows bundling path for a release.

## Bigger, safe wins (one implemented in 0.20.0)

1. **Implemented: workflow dedupe.** `build.yml` and `release.yml` both ran
   a full Windows Tauri build on every push to main. `build.yml`'s Windows
   job now runs only for PRs, manual dispatch and non-main branches
   (`if: github.event_name != 'push' || github.ref != 'refs/heads/main'`);
   its ubuntu frontend-test + `cargo test` check job still runs always, and
   `release.yml` remains the single main-push Windows build + publish.
   That halves Windows CI minutes per push with zero toolchain risk.
2. **Available, not taken: NSIS-only bundling.** Releases currently build
   both NSIS `.exe` and MSI. Dropping MSI (if nobody installs from it)
   shortens bundling; kept for now because the in-app update flow and
   existing links may reference either artifact. Guilherme's call.
3. **Already in place:** `Swatinem/rust-cache` in both workflows, frontend
   syntax test before push, headless playtests instead of native rebuilds
   for JS changes.

## Optional trial shape (if curiosity wins)

- Linux or macOS-ARM64 only, `crates/orbit-core` only (22 lines — a smoke
  test, not a workflow), installed from a pinned release with checksum
  verified out-of-band.
- Never required, never in CI, never in the release path; `cargo check` /
  the Tauri Windows build stays the only gate.
- Success criterion to revisit adoption: supported Windows x86-64 artifacts
  + stable-toolchain compatibility + a demonstrated Tauri app build.
  Until all three exist, the answer stays no.
