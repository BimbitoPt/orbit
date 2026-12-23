//! orbit-core: deterministic Rust sim core for ORBIT (Rune migration P1).
//! Batch 1 (0.26.5): RNG, epoch-1 state serde, generated data tables,
//! canonical parity hashing, derived-stat pure functions.
//! Batch 2 (0.26.6): Core struct owning sim globals + injected clock, loot
//! pipeline, derived stats, combat intents, Cube/forge/temper/salvage,
//! auto-combat, offline, prestige ladder — replaying the golden traces in
//! tests/parity-traces.json. JS sim still authoritative (flag fallback);
//! no UI deps, strip is view-only and never writes the save.

pub mod canon;
pub mod combat;
pub mod core;
pub mod data;
pub mod derived;
pub mod loot;
pub mod parity;
pub mod rng;
pub mod state;
pub mod stats;

pub use core::Core;
pub use rng::{Mulberry32, RngStreams};
pub use state::{State, SAVE_EPOCH};
