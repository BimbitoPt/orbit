//! orbit-core: deterministic Rust sim core for ORBIT (Rune migration P1).
//! Batch 1 (0.26.5): RNG, epoch-1 state serde, generated data tables,
//! canonical parity hashing, derived-stat pure functions.
//! Batch 2 (0.26.6): Core struct owning sim globals + injected clock, loot
//! pipeline, derived stats, combat intents, Cube/forge/temper/salvage,
//! auto-combat, offline, prestige ladder — replaying the golden traces in
//! tests/parity-traces.json.
//! Batch 3 (0.26.7): host loop tick (frame sim, ult trickle, bench priest,
//! boss enrage/phase), buy/reroll/compare/auto-equip intents, act()
//! dispatch + snapshot for the Tauri bridge (flag-gated, JS fallback).
//! JS sim still authoritative by default; no UI deps, strip view-only.

pub mod canon;
pub mod combat;
pub mod core;
pub mod data;
pub mod derived;
pub mod host;
pub mod intents;
pub mod loot;
pub mod parity;
pub mod rng;
pub mod state;
pub mod stats;

pub use core::Core;
pub use rng::{Mulberry32, RngStreams};
pub use state::{State, SAVE_EPOCH};
