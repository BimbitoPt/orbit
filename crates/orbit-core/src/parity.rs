//! Golden-trace replay: construct scenario states matching
//! scripts/parity-trace.mjs setups, run intents on the virtual clock,
//! project the canonical state subset. Hashes must match
//! tests/parity-traces.json (JS fixtures) — see tests below.

use crate::canon::{js_round, r2};
use crate::core::Core;
use crate::state::{InstState, State};
use serde_json::{json, Map, Value};

pub const VT0: i64 = 1767225600000;

fn base() -> Core {
    let mut s = State::fresh();
    s.tutorial = 99;
    s.extras.insert("coachDone".into(), json!(1));
    Core::new(s, 0, VT0)
}
fn mid_like(c: &mut Core) {
    c.s.runes.slot2 = 1;
    c.s.runes.slot3 = 1;
    for i in [0, 1, 3, 4, 5] {
        c.s.owned.insert(i.to_string(), 1);
    }
    c.s.formation = vec![0, 1, 2];
}

pub fn run_scenario(name: &str) -> Value {
    let mut c = base();
    let mut casts = 0i64;
    match name {
        "fresh" => {
            c.seed_rng(12345);
            for i in 0..300 {
                c.now_ms += 100;
                let crit = c.sim() < 0.1;
                c.damage(25.0, crit, Some(2));
                if i % 20 == 19 {
                    c.party_hit(6.0);
                }
                if (i == 60 || i == 160) && c.s.chests > 0 {
                    c.open_chest();
                }
            }
        }
        "mid" => {
            mid_like(&mut c);
            for (i, lv) in [(0, 18), (1, 16), (2, 20), (3, 12), (4, 12), (5, 12)] {
                c.s.hero_lv.insert(i.to_string(), lv);
            }
            c.s.level = 32;
            c.s.max_stage = 12;
            c.s.entropy_down = 1;
            c.s.coins = 50000.0;
            c.s.chests = 6;
            c.s.kills = 9000;
            c.seed_rng(777);
            c.set_stage(9, false);
            for i in 0..300 {
                c.now_ms += 100;
                let crit = c.sim() < 0.15;
                c.damage(450.0, crit, Some(2));
                if i % 15 == 14 {
                    c.party_hit(40.0);
                }
                if i % 50 == 25 && c.cast(0, true) {
                    casts += 1;
                }
                if i % 75 == 74 && c.s.chests > 0 {
                    c.open_chest();
                }
            }
        }
        "torment" => {
            mid_like(&mut c);
            for (i, lv) in [(0, 42), (1, 40), (2, 44), (3, 30), (4, 30), (5, 30)] {
                c.s.hero_lv.insert(i.to_string(), lv);
            }
            c.s.level = 60;
            c.s.max_stage = 19;
            c.s.entropy_down = 1;
            c.set_ex_i64("throneDown", 1);
            c.set_ex_i64("driftDown", 1);
            c.s.difficulty = 3;
            c.s.prestige = 2;
            c.s.coins = 2000000.0;
            c.s.chests = 8;
            c.s.kills = 60000;
            c.seed_rng(424242);
            c.set_stage(19, false);
            for i in 0..300 {
                c.now_ms += 100;
                let crit = c.sim() < 0.2;
                c.damage(6000.0, crit, Some(2));
                if i % 10 == 9 {
                    c.party_hit(25.0);
                }
                if i % 60 == 59 && c.s.chests > 0 {
                    c.open_chest();
                }
                if i == 200 {
                    c.prestige();
                }
            }
        }
        "cube" => {
            c.s.runes.slot2 = 1;
            c.s.runes.slot3 = 1;
            for i in [0, 1] {
                c.s.owned.insert(i.to_string(), 1);
            }
            c.s.formation = vec![0, 1, 2];
            for i in [0, 1, 2] {
                c.s.hero_lv.insert(i.to_string(), 20);
            }
            c.s.level = 30;
            c.s.max_stage = 9;
            c.s.coins = 100000.0;
            c.s.shards = 20.0;
            c.s.dust = 5000.0;
            c.s.kills = 5000;
            c.s.inst = Some(InstState { list: Vec::new(), next: 1, extras: Default::default() });
            c.seed_rng(31337);
            c.set_stage(5, false);
            let a: Vec<i64> = (0..3)
                .map(|_| c.make_inst("nebula_bow", "Rare", "drop", &mut None, None, false).uid)
                .collect();
            c.cube_mode = "fuse".into();
            c.cube_sel = a;
            c.cube_fuse210();
            let b: Vec<i64> = (0..3)
                .map(|_| c.make_inst("ring", "Common", "drop", &mut None, None, false).uid)
                .collect();
            c.cube_mode = "synth".into();
            c.cube_sel = b;
            c.cube_fuse210();
            c.forge_cls = Some(2);
            c.forge_roll("weapon");
            c.forge_choose(1);
            let fused = c.s.inst.as_ref().and_then(|s| s.list.iter()
                .find(|x| x.rar == "Epic" && x.pre.is_some())
                .map(|x| x.uid));
            if let Some(uid) = fused {
                c.temper_inst(uid, "pre");
            }
            c.salvage_duplicates();
            for _ in 0..60 {
                c.now_ms += 100;
                let crit = c.sim() < 0.15;
                c.damage(300.0, crit, Some(2));
            }
        }
        "auto" => {
            mid_like(&mut c);
            for (i, lv) in [(0, 18), (1, 16), (2, 20), (3, 12), (4, 12), (5, 12)] {
                c.s.hero_lv.insert(i.to_string(), lv);
            }
            c.s.paths.crit = 3;
            c.s.paths.speed = 3;
            c.s.paths.pierce = 3;
            c.s.paths.heal = 3;
            c.s.paths.buff = 3;
            c.s.paths.tank = 3;
            c.s.paths.void = 3;
            c.s.passives.lifesteal = 1;
            c.s.passives.critdmg = 1;
            c.s.passives.regen = 1;
            c.s.passives.thorns = 1;
            c.s.passives.greed = 1;
            c.s.passives.focus = 1;
            c.s.level = 32;
            c.s.max_stage = 12;
            c.s.entropy_down = 1;
            c.s.coins = 50000.0;
            c.s.chests = 4;
            c.s.kills = 9000;
            c.s.auto_combat = true;
            c.s.ult = 90.0;
            c.seed_rng(555);
            c.set_stage(9, false);
            for i in 0..300 {
                c.now_ms += 100;
                let crit = c.sim() < 0.15;
                c.damage(450.0, crit, Some(2));
                if i % 15 == 14 {
                    c.party_hit(40.0);
                }
                c.auto_tick();
                if i % 75 == 74 && c.s.chests > 0 {
                    c.open_chest();
                }
            }
        }
        "offline" => {
            c.s.runes.slot2 = 1;
            c.s.runes.slot3 = 1;
            c.s.runes.gold = 10;
            for i in [0, 1] {
                c.s.owned.insert(i.to_string(), 1);
            }
            c.s.formation = vec![0, 1, 2];
            for i in [0, 1, 2] {
                c.s.hero_lv.insert(i.to_string(), 20);
            }
            c.s.level = 30;
            c.s.max_stage = 12;
            c.s.entropy_down = 1;
            c.s.prestige = 1;
            c.s.coins = 10000.0;
            c.s.kills = 8000;
            c.seed_rng(999);
            c.set_stage(9, false);
            c.grant_offline(3600.0);
            c.grant_offline(8.0 * 3600.0);
            c.grant_offline(100.0 * 3600.0);
            c.grant_offline(60.0);
            for _ in 0..60 {
                c.now_ms += 100;
                let crit = c.sim() < 0.15;
                c.damage(300.0, crit, Some(2));
            }
        }
        _ => panic!("unknown scenario {name}"),
    }
    projection(&c, name, casts)
}

pub fn projection(c: &Core, name: &str, casts: i64) -> Value {
    let s = &c.s;
    let mut hero_lv = Map::new();
    for (k, v) in &s.hero_lv {
        hero_lv.insert(k.clone(), json!(v));
    }
    let mut loot = Map::new();
    for (k, v) in &s.loot {
        loot.insert(k.clone(), json!(v));
    }
    let inst: Vec<Value> = s.inst.as_ref().map(|i| i.list.iter().map(|x| {
        json!([
            x.base,
            x.rar,
            x.pre.as_ref().map(|a| json!([a.0, a.1])),
            x.suf.as_ref().map(|a| json!([a.0, a.1])),
            x.eq,
        ])
    }).collect()).unwrap_or_default();
    json!({
        "scenario": name,
        "rngState": c.rng.sim.state,
        "kills": s.kills,
        "coins": js_round(s.coins),
        "shards": js_round(s.shards),
        "dust": js_round(s.dust),
        "chests": s.chests,
        "stage": s.stage,
        "maxStage": s.max_stage,
        "mapKills": s.map_kills,
        "level": s.level,
        "xp": js_round(s.xp),
        "partyHp": r2(s.party_hp),
        "enemyHp": r2(s.enemy_hp),
        "combo": s.combo,
        "ult": r2(s.ult),
        "prestige": s.prestige,
        "difficulty": s.difficulty,
        "casts": casts,
        "autoCasts": c.auto_casts,
        "cubeLv": s.cube_lv,
        "forgeBonus": c.ex_f64("forgeBonus"),
        "heroLv": Value::Object(hero_lv),
        "loot": Value::Object(loot),
        "inst": inst,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::canon::parity_hash;

    fn fixture() -> Value {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/parity-traces.json");
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
    }
    fn check(name: &str) {
        let fx = fixture();
        let expected = &fx["traces"][name];
        let got = run_scenario(name);
        if parity_hash(&got) != expected["hash"].as_str().unwrap() {
            let exp = &expected["state"];
            for k in exp.as_object().unwrap().keys() {
                if got[k] != exp[k] {
                    eprintln!("DIVERGE {name}.{k}: rust={} js={}", got[k], exp[k]);
                }
            }
            panic!("{name} hash mismatch: rust {} js {}",
                   parity_hash(&got), expected["hash"].as_str().unwrap());
        }
    }
    #[test]
    fn replay_fresh() { check("fresh"); }
    #[test]
    fn replay_mid() { check("mid"); }
    #[test]
    fn replay_torment() { check("torment"); }
    #[test]
    fn replay_cube() { check("cube"); }
    #[test]
    fn replay_auto() { check("auto"); }
    #[test]
    fn replay_offline() { check("offline"); }
}
