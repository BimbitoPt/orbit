//! mulberry32, bit-exact with JS simRng()/visRng() (0.26.4 P0).
//! JS: state=(state+0x6D2B79F5)>>>0; t=state; t=imul(t^(t>>>15),t|1);
//!     t^=t+imul(t^(t>>>7),t|61); out=((t^(t>>>14))>>>0)/2^32

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Mulberry32 {
    pub state: u32,
}

impl Mulberry32 {
    pub fn new(seed: u32) -> Self {
        Self { state: seed }
    }
    /// Next f64 in [0,1), exactly the JS return value (u32 / 2^32 is exact).
    pub fn next_f64(&mut self) -> f64 {
        self.state = self.state.wrapping_add(0x6D2B_79F5);
        let mut t = self.state;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        (t ^ (t >> 14)) as f64 / 4_294_967_296.0
    }
    /// Raw u32 numerator of next_f64 (for exact sequence tests).
    pub fn next_u32(&mut self) -> u32 {
        (self.next_f64() * 4_294_967_296.0) as u32
    }
}

/// Sim + visual streams; vis seed = sim seed XOR 0x9E3779B9 (seedRng264).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RngStreams {
    pub sim: Mulberry32,
    pub vis: Mulberry32,
}

impl RngStreams {
    pub fn seeded(seed: u32) -> Self {
        Self {
            sim: Mulberry32::new(seed),
            vis: Mulberry32::new(seed ^ 0x9E37_79B9),
        }
    }
    pub fn reseed(&mut self, seed: u32) {
        *self = Self::seeded(seed);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    // Vectors generated from the JS implementation (node, 0.26.5 batch 1).
    fn seq(seed: u32, n: usize) -> Vec<String> {
        let mut r = Mulberry32::new(seed);
        (0..n).map(|_| format!("{:.10}", r.next_f64())).collect()
    }
    #[test]
    fn js_vectors() {
        assert_eq!(seq(12345, 8), ["0.9797282678","0.3067522645","0.4842054215","0.8179344125","0.5094283693","0.3474718605","0.0737575418","0.7663964673"]);
        assert_eq!(seq(777, 8), ["0.6863787179","0.0344514183","0.1923873296","0.1230029501","0.6329670423","0.3821668648","0.2515899977","0.7428534857"]);
        assert_eq!(seq(424242, 8), ["0.1287079994","0.2363165822","0.1837653364","0.6438011215","0.3423546096","0.6041143686","0.0204863402","0.5177859555"]);
    }
    #[test]
    fn vis_stream_xor_seed() {
        let mut s = RngStreams::seeded(12345);
        let v: Vec<String> = (0..4).map(|_| format!("{:.10}", s.vis.next_f64())).collect();
        assert_eq!(v, ["0.5975837109","0.6314287826","0.6228211562","0.4621145336"]);
        // vis draws never perturb sim
        let mut a = RngStreams::seeded(777);
        let first = a.sim.next_f64();
        for _ in 0..100 { a.vis.next_f64(); }
        let mut b = RngStreams::seeded(777);
        assert_eq!(first, b.sim.next_f64());
        assert_eq!(a.sim.next_f64(), b.sim.next_f64());
    }
    #[test]
    fn state_advances_by_constant() {
        let mut r = Mulberry32::new(12345);
        r.next_f64();
        assert_eq!(r.state, 12345u32.wrapping_add(0x6D2B_79F5));
    }
}
