//! Derived-stat pure functions ported from dist/index.html (P1 batch 1).
//! S-global reads became explicit params; formulas/caps unchanged.

use crate::canon::js_round;

fn tier(table: [f64; 4], d: i64) -> f64 {
    table.get(d.max(0) as usize).copied().unwrap_or(table[3])
}
pub fn tier_hp(d: i64) -> f64 { tier([1.0, 1.5, 2.5, 4.5], d) }
pub fn tier_dmg(d: i64) -> f64 { tier([1.0, 1.25, 1.55, 1.75], d) }
pub fn tier_coin(d: i64) -> f64 { tier([1.0, 1.8, 3.0, 4.0], d) }
pub fn tier_xp(d: i64) -> f64 { tier([1.0, 1.4, 2.0, 2.6], d) }
pub fn tier_dust_shard(d: i64) -> f64 { tier([1.0, 1.3, 1.7, 2.2], d) }
pub fn tier_name(d: i64) -> &'static str {
    ["Normal", "Hard", "Nightmare", "Torment"].get(d.max(0) as usize).copied().unwrap_or("Torment")
}

/// frontierFall(stage): 0.85^(maxStage-stage), floored at stage==maxStage.
pub fn frontier_fall(max_stage: i64, stage: i64) -> f64 {
    0.85f64.powf((max_stage - stage).max(0) as f64)
}
/// tierBonusMult(base, stage): tier bonus decays 25%/map beyond 2 behind.
pub fn tier_bonus_mult(base: f64, max_stage: i64, stage: i64) -> f64 {
    let diff = max_stage - stage;
    1.0 + (base - 1.0) * (1.0 - 0.25 * (diff - 2).max(0) as f64).max(0.0)
}
pub fn gate_kills(stage: i64) -> i64 {
    if stage < 10 { 200 } else if stage < 15 { 300 } else { 450 }
}
pub fn is_boss_stage(stage: i64) -> bool { matches!(stage, 9 | 14 | 19) }

/// prestigeMult: 1.15^P soft-capped x4. ascReward 1.22^P, healScale 1.10^P.
pub fn prestige_mult(prestige: i64) -> f64 { (1.15f64.powi(prestige as i32)).min(4.0) }
pub fn asc_reward(prestige: i64) -> f64 { 1.22f64.powi(prestige as i32) }
pub fn heal_scale(prestige: i64) -> f64 { 1.10f64.powi(prestige as i32) }

/// goldMult/xpMult: rune level capped at 20, +5%/level.
pub fn gold_mult(runes_gold: i64) -> f64 { 1.0 + runes_gold.min(20) as f64 * 0.05 }
pub fn xp_mult(runes_xp: i64) -> f64 { 1.0 + runes_xp.min(20) as f64 * 0.05 }

/// comboCoinMult: combo x1..x9 = +0..16% coins.
pub fn combo_coin_mult(combo: i64) -> f64 {
    1.0 + (combo.min(9) - 1) as f64 * 0.02
}
/// critChance cap 45: base + build*2 + temper/5 + Ranger talent.
pub fn crit_chance(crit: f64, build_crit: i64, temper: i64, ranger_talent: bool) -> f64 {
    (crit + (build_crit * 2) as f64 + (temper / 5) as f64 + if ranger_talent { 3.0 } else { 0.0 }).min(45.0)
}

pub fn forge_cap(deepforge: bool) -> f64 { if deepforge { 165.0 } else { 150.0 } }
pub fn eff_forge(forge_bonus: f64, deepforge: bool) -> f64 {
    forge_bonus.min(forge_cap(deepforge))
}
/// synthCoinCost(cubeLv): round(800 * 1.28^(lv-1)).
pub fn synth_coin_cost(cube_lv: i64) -> f64 {
    js_round(800.0 * 1.28f64.powi((cube_lv - 1).max(0) as i32))
}
pub fn pity_soft(pity_node: bool) -> i64 { if pity_node { 10 } else { 15 } }
pub fn pity_hard(pity_node: bool) -> i64 { if pity_node { 20 } else { 25 } }
pub fn endless_reward_mult(endless: bool, depth: i64, endless_heart: bool) -> f64 {
    if endless {
        (1.0 + depth as f64 * 0.02) * if endless_heart { 1.25 } else { 1.0 }
    } else {
        1.0
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OfflineGains {
    pub coins: f64,
    pub dust: f64,
    pub chests: i64,
    pub xp: f64,
    pub eff_h: f64,
}
/// offlineGains(awaySec): diminishing after 12h, stops at 7d, coin cap 12000.
pub fn offline_gains(away_sec: f64, stage: i64, gold: f64, prestige: f64, bonus: f64) -> OfflineGains {
    let h = (away_sec / 3600.0).min(168.0);
    let eff_h = if h <= 12.0 {
        h
    } else {
        12.0 + (h.min(48.0) - 12.0) * 0.25 + (h - 48.0).max(0.0) * 0.05
    };
    let rate = (120.0 + stage as f64 * 45.0) * gold * prestige * (1.0 + bonus);
    let coins = js_round(rate * eff_h).min(12000.0);
    OfflineGains {
        coins,
        dust: js_round(coins * 0.6),
        chests: ((eff_h / 4.0).floor() as i64).min(2),
        xp: js_round(eff_h * (120.0 + stage as f64 * 40.0)),
        eff_h,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn close(a: f64, b: f64) { assert!((a - b).abs() < 1e-9, "{a} vs {b}"); }
    #[test]
    fn tiers_and_gates() {
        assert_eq!([tier_hp(0), tier_hp(3)], [1.0, 4.5]);
        assert_eq!(tier_coin(3), 4.0);
        assert_eq!(tier_name(3), "Torment");
        assert_eq!([gate_kills(0), gate_kills(10), gate_kills(15)], [200, 300, 450]);
        assert!(is_boss_stage(19) && !is_boss_stage(18));
    }
    #[test]
    fn js_sampled_values() {
        close(frontier_fall(19, 9), 0.1968744043407226);
        close(frontier_fall(12, 0), 0.14224175713617207);
        close(tier_bonus_mult(4.0, 19, 9), 1.0);
        close(tier_bonus_mult(4.0, 12, 9), 3.25);
        close(prestige_mult(2), 1.3225);
        assert_eq!(prestige_mult(20), 4.0);
        close(asc_reward(2), 1.4884);
        close(heal_scale(3), 1.331);
        assert_eq!(synth_coin_cost(1), 800.0);
        assert_eq!(synth_coin_cost(5), 2147.0);
        assert_eq!(synth_coin_cost(10), 7379.0);
    }
    #[test]
    fn caps() {
        assert_eq!(gold_mult(99), 2.0);
        assert_eq!(xp_mult(0), 1.0);
        close(combo_coin_mult(9), 1.16);
        close(combo_coin_mult(99), 1.16);
        assert_eq!(crit_chance(10.0, 0, 0, false), 10.0);
        assert_eq!(crit_chance(40.0, 10, 50, true), 45.0);
        assert_eq!(eff_forge(999.0, false), 150.0);
        assert_eq!(eff_forge(999.0, true), 165.0);
    }
    #[test]
    fn offline_js_sampled() {
        let g = offline_gains(8.0 * 3600.0, 9, 1.5, prestige_mult(2), 0.0);
        assert_eq!((g.coins, g.dust, g.chests, g.xp), (8332.0, 4999.0, 2, 3840.0));
        let g = offline_gains(100.0 * 3600.0, 0, 1.0, 1.0, 0.0);
        close(g.eff_h, 23.6);
        assert_eq!(g.coins, 2832.0);
    }
}
