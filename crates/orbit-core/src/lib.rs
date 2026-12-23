//! orbit-core: deterministic Rust sim core for ORBIT (Rune migration P1).
//! Batch 1 (0.26.5): RNG, epoch-1 state serde, generated data tables,
//! canonical parity hashing, derived-stat pure functions. No UI deps;
//! JS sim still authoritative until parity slices land.

pub mod canon;
pub mod data;
pub mod rng;
pub mod state;
pub mod stats;

pub use rng::{Mulberry32, RngStreams};
pub use state::{State, SAVE_EPOCH};
