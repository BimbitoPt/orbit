//! Derived stats: heroDps/heroCrit/hasteMult/partyAffix/partyDef/recalcGear/
//! heroItemStats, sets/synergy/legendary, bench, tier/frontier helpers.
//! f64 op order follows the JS expressions exactly; Math.pow -> powf,
//! Math.round -> canon::js_round.

use crate::canon::js_round;
use crate::core::{truthy, Core};
use crate::data;
use serde_json::{json, Value};

#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct ItemStats {
    pub atk: f64,
    pub def: f64,
    pub hp: f64,
    pub crit: f64,
    pub spd: f64,
    pub power: f64,
}

#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct AffixTotals {
    pub sharp: f64,
    pub deadly: f64,
    pub swift: f64,
    pub fierce: f64,
    pub bossbane: f64,
    pub exec: f64,
    pub sturdy: f64,
    pub guard: f64,
    pub mend: f64,
    pub ward: f64,
    pub lucky: f64,
    pub wise: f64,
}

pub fn item_meta(id: &str) -> data::ItemMeta {
    data::item_meta(id).copied().unwrap_or(data::ItemMeta {
        id: "", slot: "weapon", rarity: "Common", level: 1, set: None, cls: None,
        atk: 0.0, def: 0.0, hp: 0.0, crit: 0.0, spd: 0.0,
    })
}
pub fn base_pow(id: &str) -> f64 {
    data::item_base(id).map(|i| i.power).unwrap_or(0.0)
}

impl Core {
    pub fn ensure_heroes(&mut self) {
        if self.s.formation.len() != 3 {
            self.s.formation = vec![0, 1, 2];
        }
        if self.ex("heroSlots").map(|v| !v.is_object()).unwrap_or(true) {
            let mut slots = serde_json::Map::new();
            for (k, id) in &self.s.hero_gear {
                if data::item_base(id).is_some() {
                    let mut m = serde_json::Map::new();
                    m.insert(item_meta(id).slot.into(), json!(id));
                    slots.insert(k.clone(), Value::Object(m));
                }
            }
            self.set_ex("heroSlots", Value::Object(slots));
        }
    }
    pub fn hero_unlocked(&mut self, i: i64) -> bool {
        self.ensure_heroes();
        i == 2
            || (i == 1 && self.s.runes.slot2 >= 1)
            || (i == 0 && self.s.runes.slot3 >= 1)
            || self.s.owned.get(&i.to_string()).copied().unwrap_or(0) != 0
    }
    pub fn in_party_base(&mut self, i: i64) -> bool {
        self.ensure_heroes();
        self.hero_unlocked(i) && self.s.formation.contains(&i)
    }
    /// Effective inParty (3685 challenge wrapper).
    pub fn in_party(&mut self, i: i64) -> bool {
        let active = self.ex("chal").and_then(|c| c.get("active")).cloned();
        if let Some(a) = active {
            if a.is_object() {
                match a.get("id").and_then(|v| v.as_str()) {
                    Some("solo") => {
                        return i == a.get("soloHero").and_then(|v| v.as_i64()).unwrap_or(-1)
                            && self.hero_unlocked(i)
                    }
                    Some("nopriest") if i == 1 => return false,
                    _ => {}
                }
            }
        }
        self.in_party_base(i)
    }
    pub fn hero_lv(&mut self, i: i64) -> i64 {
        self.ensure_heroes();
        let lv = self.s.hero_lv.get(&i.to_string()).copied().unwrap_or(0);
        if lv == 0 { 1 } else { lv }
    }
    pub fn hero_xp_need(&mut self, i: i64) -> f64 {
        js_round(70.0 * (self.hero_lv(i) as f64).powf(1.45))
    }
    pub fn has_hero_pass(&mut self, i: i64) -> bool {
        self.ensure_heroes();
        truthy(self.s.hero_pass.get(&i.to_string()))
    }
    pub fn hero_stars(&self, i: i64) -> i64 {
        self.ex_obj_get_i64("heroStars", &i.to_string())
    }
    pub fn talent(&self, i: i64) -> Option<i64> {
        self.ex("talents").and_then(|t| t.get(i.to_string())).and_then(|v| v.as_i64())
    }
    pub fn talent_mult(&self, i: i64) -> f64 {
        match self.talent(i) {
            None => 1.0,
            Some(t) => {
                let table = [0.18, 0.25, 0.20, 0.15, 0.22, 0.15, 0.25, 0.18, 0.22, 0.15, 0.28, 0.18];
                1.0 + table.get((i * 2 + t) as usize).copied().unwrap_or(0.15)
            }
        }
    }

    pub fn hero_slot(&self, hero: i64, slot: &str) -> Option<String> {
        self.ex("heroSlots")
            .and_then(|v| v.get(hero.to_string()))
            .and_then(|v| v.get(slot))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
    }
    pub fn hero_slots_entries(&self, hero: i64) -> Vec<(String, String)> {
        match self.ex("heroSlots").and_then(|v| v.get(hero.to_string())).and_then(|v| v.as_object()) {
            Some(o) => o.iter()
                .filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_string())))
                .collect(),
            None => Vec::new(),
        }
    }
    pub fn set_hero_slot(&mut self, hero: i64, slot: &str, base: &str) {
        let slots = self.ex_obj("heroSlots");
        let entry = slots.entry(hero.to_string()).or_insert_with(|| json!({}));
        if !entry.is_object() {
            *entry = json!({});
        }
        entry[slot] = json!(base);
    }
    pub fn del_hero_slot(&mut self, hero: i64, slot: &str) {
        if let Some(o) = self.ex_obj("heroSlots").get_mut(&hero.to_string()).and_then(|v| v.as_object_mut()) {
            o.remove(slot);
        }
    }
    pub fn set_hero_inst(&mut self, hero: i64, slot: &str, uid: i64) {
        let m = self.ex_obj("heroInst");
        let entry = m.entry(hero.to_string()).or_insert_with(|| json!({}));
        if !entry.is_object() {
            *entry = json!({});
        }
        entry[slot] = json!(uid);
    }
    pub fn del_hero_inst(&mut self, hero: i64, slot: &str) {
        if let Some(o) = self.ex_obj("heroInst").get_mut(&hero.to_string()).and_then(|v| v.as_object_mut()) {
            o.remove(slot);
        }
    }
    pub fn hero_inst_uid(&self, hero: i64, slot: &str) -> Option<i64> {
        let uid = self.ex("heroInst")
            .and_then(|v| v.get(hero.to_string()))
            .and_then(|v| v.get(slot))
            .and_then(|v| v.as_i64())?;
        if uid == 0 { None } else { Some(uid) }
    }

    pub fn equipped_ids(&mut self, i: i64) -> Vec<String> {
        self.ensure_heroes();
        self.hero_slots_entries(i).into_iter().map(|(_, id)| id).filter(|id| !id.is_empty()).collect()
    }
    pub fn equipped_total(&mut self) -> i64 {
        (0..6).map(|i| self.equipped_ids(i).len() as i64).sum()
    }
    pub fn hero_item_stats(&mut self, i: i64) -> ItemStats {
        let mut t = ItemStats::default();
        for id in self.equipped_ids(i) {
            let m = item_meta(&id);
            t.atk += m.atk;
            t.def += m.def;
            t.hp += m.hp;
            t.crit += m.crit;
            t.spd += m.spd;
            t.power += base_pow(&id);
        }
        t
    }
    pub fn party_item_stats(&mut self) -> ItemStats {
        // 3689 solo-challenge wrapper over 809
        let active = self.ex("chal").and_then(|c| c.get("active")).cloned();
        if let Some(a) = &active {
            if a.get("id").and_then(|v| v.as_str()) == Some("solo") {
                let solo = a.get("soloHero").and_then(|v| v.as_i64()).unwrap_or(2);
                return self.hero_item_stats(solo);
            }
        }
        self.ensure_heroes();
        let mut t = ItemStats::default();
        for i in self.s.formation.clone() {
            if !self.hero_unlocked(i) {
                continue;
            }
            let h = self.hero_item_stats(i);
            t.atk += h.atk;
            t.def += h.def;
            t.hp += h.hp;
            t.crit += h.crit;
            t.spd += h.spd;
            t.power += h.power;
        }
        t
    }
    pub fn hero_gear_pow(&mut self, i: i64) -> f64 {
        self.hero_item_stats(i).power
    }

    pub fn equipped_inst_idx(&self, hero: i64, slot: &str) -> Option<usize> {
        let uid = self.hero_inst_uid(hero, slot)?;
        self.s.inst.as_ref()?.list.iter().position(|x| x.uid == uid)
    }
    pub fn hero_affix(&self, i: i64) -> AffixTotals {
        let mut t = AffixTotals::default();
        for slot in ["weapon", "armor", "ring", "amulet"] {
            let Some(idx) = self.equipped_inst_idx(i, slot) else { continue };
            let inst = &self.s.inst.as_ref().unwrap().list[idx];
            for a in [&inst.pre, &inst.suf] {
                let Some((key, tier)) = a else { continue };
                let v = data::affix_val(key, *tier);
                match key.as_str() {
                    "sharp" => t.sharp += v,
                    "deadly" => t.deadly += v,
                    "swift" => t.swift += v,
                    "fierce" => t.fierce += v,
                    "bossbane" => t.bossbane += v,
                    "executioner" => t.exec += v,
                    "sturdy" => t.sturdy += v,
                    "guarding" => t.guard += v,
                    "mending" => t.mend += v,
                    "warded" => t.ward += v,
                    "lucky" => t.lucky += v,
                    "wise" => t.wise += v,
                    _ => {}
                }
            }
        }
        t.sharp = t.sharp.min(12.0);
        t.deadly = t.deadly.min(8.0);
        t.swift = t.swift.min(14.0);
        t.fierce = t.fierce.min(20.0);
        t.bossbane = t.bossbane.min(15.0);
        t.exec = t.exec.min(12.0);
        t.sturdy = t.sturdy.min(16.0);
        t.guard = t.guard.min(16.0);
        t.mend = t.mend.min(2.0);
        t.ward = t.ward.min(16.0);
        t.lucky = t.lucky.min(20.0);
        t.wise = t.wise.min(16.0);
        t
    }
    pub fn party_affix(&mut self) -> AffixTotals {
        let f: Vec<i64> = self.s.formation.clone().into_iter().filter(|i| self.hero_unlocked(*i)).collect();
        let first = f.first().copied().unwrap_or(2);
        if f.len() <= 1 {
            return self.hero_affix(first);
        }
        let mut sum = AffixTotals::default();
        for i in &f {
            let h = self.hero_affix(*i);
            sum.sharp += h.sharp;
            sum.deadly += h.deadly;
            sum.swift += h.swift;
            sum.fierce += h.fierce;
            sum.bossbane += h.bossbane;
            sum.exec += h.exec;
            sum.sturdy += h.sturdy;
            sum.guard += h.guard;
            sum.mend += h.mend;
            sum.ward += h.ward;
            sum.lucky += h.lucky;
            sum.wise += h.wise;
        }
        let n = f.len() as f64;
        AffixTotals {
            sharp: sum.sharp / n, deadly: sum.deadly / n, swift: sum.swift / n,
            fierce: sum.fierce / n, bossbane: sum.bossbane / n, exec: sum.exec / n,
            sturdy: sum.sturdy / n, guard: sum.guard / n, mend: sum.mend / n,
            ward: sum.ward / n, lucky: sum.lucky / n, wise: sum.wise / n,
        }
    }
    pub fn leg_equipped(&self, hero: i64, base: &str) -> bool {
        match self.equipped_inst_idx(hero, item_meta(base).slot) {
            Some(idx) => {
                let inst = &self.s.inst.as_ref().unwrap().list[idx];
                inst.base == base && inst.rar == "Legendary"
            }
            None => false,
        }
    }
    pub fn party_leg(&mut self, base: &str) -> bool {
        self.s.formation.clone().into_iter().any(|i| self.hero_unlocked(i) && self.leg_equipped(i, base))
    }

    pub fn bench_heroes(&mut self) -> Vec<i64> {
        self.ensure_heroes();
        (0..6).filter(|i| self.hero_unlocked(*i) && !self.s.formation.contains(i)).collect()
    }
    pub fn bench_has(&mut self, i: i64) -> bool {
        self.bench_heroes().contains(&i)
    }
    pub fn bench_factor(&self) -> f64 {
        0.25 + if self.ptree("bench") { 0.10 } else { 0.0 }
    }

    pub fn synergy_mult(&mut self) -> f64 {
        const SYN: &[([i64; 2], f64)] = &[
            ([0, 1], 0.12), ([2, 4], 0.15), ([3, 5], 0.18),
            ([1, 3], 0.10), ([0, 5], 0.12), ([2, 3], 0.10),
        ];
        let mut best: Option<f64> = None;
        for (pair, v) in SYN {
            if pair.iter().all(|i| self.in_party(*i)) {
                best = Some(best.map_or(*v, |b: f64| b.max(*v)));
            }
        }
        1.0 + best.unwrap_or(0.0)
    }
    pub fn active_sets(&mut self) -> Vec<(&'static str, i64)> {
        const SETS: &[(&str, [&str; 3])] = &[
            ("Nebula Set", ["nebula_bow", "nebula_cloak", "earring"]),
            ("Solar Set", ["sun_staff", "solar_robe", "priest_headdress"]),
            ("Void Set", ["void_sword", "orbit_shield", "amulet"]),
            ("Comet Set", ["comet_bow", "boots", "bracelet"]),
            ("Entropy Set", ["entropy_cloak", "black_hole_core", "galaxy_orb"]),
        ];
        self.ensure_heroes();
        let mut worn: Vec<String> = Vec::new();
        for i in self.s.formation.clone() {
            if self.hero_unlocked(i) {
                worn.extend(self.equipped_ids(i));
            }
        }
        SETS.iter()
            .map(|(name, pieces)| (*name, pieces.iter().filter(|p| worn.iter().any(|w| w == *p)).count() as i64))
            .filter(|x| x.1 >= 2)
            .collect()
    }
    pub fn set_mult(&mut self) -> f64 {
        let sum: f64 = self.active_sets().iter().map(|x| if x.1 >= 3 { 0.12 } else { 0.07 }).sum();
        1.0 + sum.min(0.18)
    }

    pub fn forge_cap(&self) -> f64 {
        if self.ptree("deepforge") { 165.0 } else { 150.0 }
    }
    pub fn eff_forge(&self) -> f64 {
        self.forge_cap().min(self.ex_f64("forgeBonus"))
    }
    pub fn gain_forge(&mut self, n: f64) -> f64 {
        let before = self.eff_forge();
        let raw = self.ex_f64("forgeBonus") + n;
        self.set_ex_f64("forgeBonus", raw);
        let gained = self.eff_forge() - before;
        let excess = n - gained;
        if excess > 0.0 {
            self.s.dust += excess * 40.0;
        }
        gained
    }

    pub fn haste_mult(&mut self) -> f64 {
        let sw = self.party_affix().swift;
        let sw_eff = sw / (1.0 + sw / 60.0);
        let spd = self.party_item_stats().spd;
        let t2 = if self.talent(2) == Some(1) && self.in_party(2) { 0.03 } else { 0.0 };
        let t4 = if self.talent(4) == Some(1) && self.in_party(4) { 0.03 } else { 0.0 };
        let base = (1.0 + self.s.build.haste as f64 * 0.06 + spd / 100.0 + sw_eff / 100.0 + t2 + t4).min(1.5);
        base * if self.party_leg("comet_crossbow") { 0.95 } else { 1.0 }
    }
    pub fn hero_dps(&mut self, i: i64) -> f64 {
        let lv = self.hero_lv(i);
        let lvl_m = 1.0 + (lv - 1).min(39) as f64 * 0.07 + (lv - 40).max(0) as f64 * 0.02;
        let pass_bonus = if self.has_hero_pass(i) {
            match i { 3 => 0.15, 4 => 0.12, 2 => 0.08, _ => 0.0 }
        } else { 0.0 };
        let buff = if self.in_party(1) { self.s.paths.buff as f64 * 0.04 } else { 0.0 };
        let m = (1.0 + self.hero_stars(i) as f64 * 0.08) * self.talent_mult(i) + pass_bonus + buff;
        let gear = self.hero_gear_pow(i);
        let forge = self.eff_forge();
        let syn = self.synergy_mult();
        let set = self.set_mult();
        let haste = self.haste_mult();
        let sharp = self.hero_affix(i).sharp;
        let leg = if self.leg_equipped(i, "starfall_bow") { 0.9 } else { 1.0 };
        js_round(
            (data::HEROES[i as usize].dps * lvl_m + (gear + forge) * 0.45)
                * (1.0 + self.s.build.atk.min(8) as f64 * 0.12)
                * m * syn * set * haste
                * (1.0 + sharp / 100.0)
                * leg,
        )
    }
    pub fn crit_chance_base(&mut self) -> f64 {
        let crit = if self.s.crit == 0.0 { 10.0 } else { self.s.crit };
        let talent = if self.talent(2) == Some(0) && self.in_party(2) { 3.0 } else { 0.0 };
        (crit + self.s.build.crit as f64 * 2.0 + (self.s.temper / 5) as f64 + talent).min(45.0)
    }
    /// Effective critChance (3661 bench wrapper).
    pub fn crit_chance(&mut self) -> f64 {
        let base = self.crit_chance_base();
        let bench = if self.bench_has(2) { js_round(8.0 * self.bench_factor()) } else { 0.0 };
        (base + bench).min(45.0)
    }
    pub fn hero_crit(&mut self, i: i64) -> f64 {
        let crit = self.crit_chance();
        let item_crit = self.hero_item_stats(i).crit;
        let deadly = self.hero_affix(i).deadly;
        let back = if self.s.formation.iter().position(|x| *x == i) == Some(2) { 3.0 } else { 0.0 };
        (crit + item_crit + deadly + back).min(45.0)
    }
    pub fn party_def(&mut self) -> f64 {
        let mut d = 8.0 + self.s.armor + self.s.build.armor as f64 * 4.0 + self.party_item_stats().def;
        d *= 1.0 + self.party_affix().guard / 100.0;
        if self.party_leg("orbit_shield") {
            d *= 0.95;
        }
        js_round(d)
    }
    pub fn recalc_gear(&mut self) {
        // 3694 glass wrapper over 811
        self.ensure_heroes();
        if self.ex("forgeBonus").is_none() {
            let fb = self.s.temper as f64 * 2.0 + (self.s.cube_lv - 1).max(0) as f64 * 7.0;
            self.set_ex_f64("forgeBonus", fb);
        }
        let mut power = 0.0;
        for j in self.s.formation.clone() {
            if self.hero_unlocked(j) {
                power += self.hero_gear_pow(j);
            }
        }
        self.s.equip_power = power + self.eff_forge();
        let mut hp = 1000.0 + self.party_item_stats().hp;
        hp *= 1.0 + self.party_affix().sturdy / 100.0;
        if self.party_leg("eclipse_blade") {
            hp *= 0.92;
        }
        if self.party_leg("galaxy_orb") {
            hp *= 0.90;
        }
        if self.party_leg("black_hole_core") {
            hp *= 0.92;
        }
        let hp = js_round(hp);
        if self.s.party_max != hp {
            self.s.party_max = hp;
            self.s.party_hp = self.s.party_hp.min(hp);
        }
        let glass = self.ex("chal").and_then(|c| c.get("active"))
            .map(|a| a.get("id").and_then(|v| v.as_str()) == Some("glass"))
            .unwrap_or(false);
        if glass {
            self.s.party_max = js_round(self.s.party_max * 0.5).max(1.0);
            self.s.party_hp = self.s.party_hp.min(self.s.party_max);
        }
    }
    pub fn grant_warded(&mut self) {
        let w = self.party_affix().ward;
        if w > 0.0 && !self.is_strip {
            let amt = js_round(self.s.party_max * w / 100.0);
            self.s.shield = (self.s.party_max * 0.3).min(self.s.shield + amt);
        }
    }

    // ---------- tier / frontier / multipliers ----------
    pub fn difficulty(&self) -> i64 {
        self.s.difficulty
    }
    pub fn tier_hp(&self) -> f64 { [1.0, 1.5, 2.5, 4.5][self.difficulty().clamp(0, 3) as usize] }
    pub fn tier_dmg(&self) -> f64 { [1.0, 1.25, 1.55, 1.75][self.difficulty().clamp(0, 3) as usize] }
    pub fn tier_coin(&self) -> f64 { [1.0, 1.8, 3.0, 4.0][self.difficulty().clamp(0, 3) as usize] }
    pub fn tier_xp(&self) -> f64 { [1.0, 1.4, 2.0, 2.6][self.difficulty().clamp(0, 3) as usize] }
    pub fn tier_dust_shard(&self, d: i64) -> f64 { [1.0, 1.3, 1.7, 2.2][d.clamp(0, 3) as usize] }
    pub fn frontier_fall(&self, stage: i64) -> f64 {
        0.85f64.powf((self.s.max_stage - stage).max(0) as f64)
    }
    pub fn tier_bonus_mult(&self, base: f64, stage: i64) -> f64 {
        let diff = self.s.max_stage - stage;
        1.0 + (base - 1.0) * (1.0 - 0.25 * (diff - 2).max(0) as f64).max(0.0)
    }
    pub fn diff_mult(&self) -> f64 {
        self.tier_bonus_mult(self.tier_coin(), self.s.stage)
    }
    pub fn asc_hp(&self) -> f64 { 1.12f64.powf(self.s.prestige as f64) }
    pub fn asc_dmg(&self) -> f64 { 1.03f64.powf(self.s.prestige as f64) }
    pub fn asc_reward(&self) -> f64 { 1.22f64.powf(self.s.prestige as f64) }
    pub fn heal_scale(&self) -> f64 { 1.10f64.powf(self.s.prestige as f64) }
    pub fn prestige_mult(&self) -> f64 {
        1.15f64.powf(self.s.prestige as f64).min(4.0)
    }
    pub fn gold_mult(&self) -> f64 {
        1.0 + self.s.runes.gold.min(20) as f64 * 0.05
    }
    pub fn xp_mult(&self) -> f64 {
        1.0 + self.s.runes.xp.min(20) as f64 * 0.05
    }
    pub fn combo_coin_mult(&self) -> f64 {
        1.0 + (self.s.combo.min(9) - 1) as f64 * 0.02
    }
    pub fn endless_reward_mult(&self) -> f64 {
        if self.ex_bool("endless") {
            (1.0 + self.ex_i64("endlessDepth") as f64 * 0.02)
                * if self.ptree("endlessheart") { 1.25 } else { 1.0 }
        } else {
            1.0
        }
    }
    pub fn pity_soft(&self) -> i64 { if self.ptree("pity") { 10 } else { 15 } }
    pub fn pity_hard(&self) -> i64 { if self.ptree("pity") { 20 } else { 25 } }
    pub fn pet_bonus(&self, k: &str) -> f64 {
        match k {
            "coins" if self.ex_obj_bool("pets", "gremlin") => 0.10,
            "xp" if self.ex_obj_bool("pets", "wisp") => 0.10,
            "chest" if self.ex_obj_bool("pets", "golem") => 0.10,
            _ => 0.0,
        }
    }
    pub fn chest_chance(&self) -> f64 {
        0.06 * if self.ptree("chest") { 1.2 } else { 1.0 }
            * (1.0 + self.pet_bonus("chest"))
            * self.frontier_fall(self.s.stage)
    }
    pub fn rested_mult(&self) -> f64 {
        let until = self.ex_i64("restedUntil");
        if until != 0 && self.now_ms < until { 1.5 } else { 1.0 }
    }
    pub fn offline_bonus(&self) -> f64 {
        (if self.ptree("offline") { 0.10 } else { 0.0 })
            + if self.ex_obj_bool("compMilestones", "100") { 0.05 } else { 0.0 }
    }
    pub fn enrage_mult(&self) -> f64 {
        if !matches!(self.s.stage, 9 | 14 | 19) {
            return 1.0;
        }
        let Some(start_ms) = self.boss_start else { return 1.0 };
        let t = (self.now_ms - start_ms) as f64 / 1000.0;
        let start = if self.difficulty() >= 3 { 60.0 } else { 90.0 };
        if t <= start {
            1.0
        } else {
            1.0 + 0.03 * ((t - start) / 5.0).floor()
        }
    }
    pub fn boss_refarm_shards(&mut self, stage: i64) -> i64 {
        let last = self.ex_obj_get_i64("bossShardAt", &stage.to_string());
        if self.now_ms - last < 600_000 {
            return 0;
        }
        let now = self.now_ms;
        self.ex_obj("bossShardAt").insert(stage.to_string(), json!(now));
        if stage == 19 { 3 } else if stage == 14 { 2 } else { 1 }
    }
    pub fn synth_coin_cost(&self) -> f64 {
        js_round(800.0 * 1.28f64.powf((self.s.cube_lv - 1).max(0) as f64))
    }
    pub fn is_boss_stage(stage: i64) -> bool {
        matches!(stage, 9 | 14 | 19)
    }
    pub fn gate_kills(stage: i64) -> i64 {
        if stage < 10 { 200 } else if stage < 15 { 300 } else { 450 }
    }
}
