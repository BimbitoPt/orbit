//! Loot pipeline: rollRarity160/pity, starterBase261, smartBase,
//! rollAffixes/rollAffixKey/tierFor, makeInst/grantInst, syncLootCounts,
//! equip/unequip gates, migrateLoot (separate mulberry), Cube/forge/temper/
//! salvage intents. Weighted picks use r<=0 exactly as JS.

use crate::canon::js_round;
use crate::core::{hash_seed, stringify_js, truthy, Core, ForgeChoice};
use crate::data;
use crate::derived::{base_pow, item_meta};
use crate::rng::Mulberry32;
use crate::state::{Inst, InstState};
use serde_json::{json, Value};

pub type AffixRoll = (Option<(String, i64)>, Option<(String, i64)>);

const AFFIX_CLASS_W: &[(i64, &[(&str, f64)])] = &[
    (0, &[("sturdy", 2.2), ("guarding", 2.2), ("warded", 2.0), ("bossbane", 1.4)]),
    (1, &[("mending", 2.2), ("warded", 2.0), ("fierce", 1.8), ("wise", 1.4)]),
    (2, &[("deadly", 2.2), ("swift", 2.0), ("sharp", 1.6)]),
    (3, &[("sharp", 2.0), ("fierce", 2.0), ("wise", 1.4)]),
    (4, &[("deadly", 2.0), ("bossbane", 1.8), ("swift", 1.6)]),
    (5, &[("executioner", 2.2), ("sharp", 1.8), ("deadly", 1.4)]),
];

impl Core {
    pub fn inst_bases(&self) -> Vec<String> {
        self.s.inst.as_ref().map(|i| i.list.iter().map(|x| x.base.clone()).collect()).unwrap_or_default()
    }
    pub fn inst_len(&self) -> usize {
        self.s.inst.as_ref().map(|i| i.list.len()).unwrap_or(0)
    }
    pub fn inst_idx_by_uid(&self, uid: i64) -> Option<usize> {
        self.s.inst.as_ref()?.list.iter().position(|x| x.uid == uid)
    }
    pub fn sync_loot_counts(&mut self) {
        self.s.loot.clear();
        self.s.new_loot.clear();
        if let Some(inst) = &self.s.inst {
            for x in &inst.list {
                *self.s.loot.entry(x.base.clone()).or_insert(0) += 1;
                if x.is_new != 0 {
                    self.s.new_loot.insert(x.base.clone(), 1);
                }
            }
        }
    }
    fn draw(&mut self, ext: &mut Option<&mut Mulberry32>) -> f64 {
        match ext {
            Some(r) => r.next_f64(),
            None => self.sim(),
        }
    }

    pub fn tier_for(&mut self, rar: &str, source: &str, ext: &mut Option<&mut Mulberry32>) -> i64 {
        let df = self.s.difficulty;
        match rar {
            "Uncommon" => 1,
            "Rare" => {
                let p = if matches!(source, "boss" | "chest" | "elite") { 0.55 } else { 0.25 } + df as f64 * 0.12;
                if self.draw(ext) < p { 2 } else { 1 }
            }
            "Epic" => {
                if df >= 3 {
                    3
                } else if source == "boss" && self.draw(ext) < 0.15 + df as f64 * 0.15 {
                    3
                } else {
                    2
                }
            }
            "Legendary" => {
                let p = if matches!(source, "boss" | "chest") { 0.5 } else { 0.3 } + df as f64 * 0.12;
                if self.draw(ext) < p { 3 } else { 2 }
            }
            _ => 1,
        }
    }
    pub fn roll_affix_key(&mut self, kind: &str, base: &str, exclude: Option<&str>,
                          ext: &mut Option<&mut Mulberry32>) -> String {
        let cls = item_meta(base).cls;
        let pool: Vec<&str> = data::AFFIX.iter()
            .filter(|a| a.kind == kind && Some(a.key) != exclude)
            .map(|a| a.key)
            .collect();
        let w: Vec<f64> = pool.iter().map(|k| {
            cls.and_then(|c| AFFIX_CLASS_W.iter().find(|(ci, _)| *ci == c))
                .and_then(|(_, ws)| ws.iter().find(|(key, _)| key == k))
                .map(|(_, v)| *v)
                .unwrap_or(1.0)
        }).collect();
        let tot: f64 = w.iter().sum();
        let mut r = self.draw(ext) * tot;
        for (i, key) in pool.iter().enumerate() {
            r -= w[i];
            if r <= 0.0 {
                return key.to_string();
            }
        }
        pool[pool.len() - 1].to_string()
    }
    pub fn roll_affixes(&mut self, base: &str, rar: &str, source: &str,
                        ext: &mut Option<&mut Mulberry32>) -> AffixRoll {
        if rar == "Common" {
            return (None, None);
        }
        let slot = item_meta(base).slot;
        let primary = if slot == "weapon" {
            "pre"
        } else if slot == "armor" {
            "suf"
        } else if self.draw(ext) < 0.5 {
            "pre"
        } else {
            "suf"
        };
        let k1 = self.roll_affix_key(primary, base, None, ext);
        let t1 = self.tier_for(rar, source, ext);
        let mut out: AffixRoll = (None, None);
        if primary == "pre" {
            out.0 = Some((k1.clone(), t1));
        } else {
            out.1 = Some((k1.clone(), t1));
        }
        if rar != "Uncommon" {
            let other = if primary == "pre" { "suf" } else { "pre" };
            let k2 = self.roll_affix_key(other, base, Some(&k1), ext);
            let t2 = self.tier_for(rar, source, ext);
            if other == "pre" {
                out.0 = Some((k2, t2));
            } else {
                out.1 = Some((k2, t2));
            }
        }
        out
    }

    pub fn make_inst(&mut self, base: &str, rar: &str, source: &str,
                     ext: &mut Option<&mut Mulberry32>,
                     affixes: Option<AffixRoll>, is_new: bool) -> Inst {
        let af = match affixes {
            Some(a) => a,
            None => self.roll_affixes(base, rar, source, ext),
        };
        let uid = match &mut self.s.inst {
            Some(inst) => {
                let u = inst.next;
                inst.next += 1;
                u
            }
            None => 1,
        };
        let inst = Inst {
            uid,
            base: base.into(),
            rar: rar.into(),
            pre: af.0,
            suf: af.1,
            temp: if rar == "Epic" || rar == "Legendary" { 3 } else { 2 },
            lock: 0,
            is_new: if is_new { 1 } else { 0 },
            rr: 0,
            eq: None,
            extras: Default::default(),
        };
        if let Some(state) = &mut self.s.inst {
            state.list.push(inst.clone());
        }
        inst
    }

    /// Effective grantInst: 4567 chip over 3680 (codex/legFound +
    /// ptree Auto-Equip+ preview/apply, batch 3) over 1014.
    pub fn grant_inst(&mut self, uid: i64, _source: &str) {
        self.ensure170();
        let Some(idx) = self.inst_idx_by_uid(uid) else { return };
        let (base, rar) = {
            let i = &self.s.inst.as_ref().unwrap().list[idx];
            (i.base.clone(), i.rar.clone())
        };
        self.ex_obj("codex").insert(base.clone(), json!(1));
        if rar == "Legendary" {
            let v = self.ex_obj_get_i64("cnt", "legFound") + 1;
            self.ex_obj("cnt").insert("legFound".into(), json!(v));
        }
        // base grantInst
        if let Some(inst) = &mut self.s.inst {
            if let Some(x) = inst.list.iter_mut().find(|x| x.uid == uid) {
                x.is_new = 1;
            }
        }
        self.set_ex("lastDrop", json!(base));
        self.sync_loot_counts();
        self.burst(40);
        self.auto_equip_plus(); // 3683-3684, after base grant
    }

    pub fn roll_rarity160(&mut self, source: &str) -> &'static str {
        let mut rates: [f64; 5] = match self.s.difficulty {
            1 => [38.0, 27.0, 20.0, 11.0, 4.0],
            2 => [30.0, 25.0, 24.0, 14.0, 7.0],
            3 => [24.0, 24.0, 26.0, 17.0, 9.0],
            _ => [45.0, 27.0, 17.0, 8.0, 3.0],
        };
        let pity_source = matches!(source, "elite" | "boss" | "chest");
        if source == "boss" {
            rates[4] *= 3.0;
        }
        let pity = self.ex_i64("pity");
        if pity_source && pity >= self.pity_hard() - 1 {
            return "Legendary"; // hard guarantee: no RNG draw
        }
        if pity_source && pity >= self.pity_soft() {
            rates[4] += (pity - self.pity_soft() + 1) as f64 * 4.0;
        }
        let tot: f64 = rates.iter().sum();
        let mut r = self.sim() * tot;
        let mut idx = 0usize;
        for i in 0..5 {
            r -= rates[i];
            if r <= 0.0 {
                idx = i;
                break;
            }
        }
        if source == "elite" {
            idx = idx.max(1);
        }
        if source == "boss" {
            idx = idx.max(if self.s.difficulty >= 3 { 3 } else { 2 });
        }
        data::RARITIES[idx]
    }

    pub fn wishlist_hero(&mut self) -> i64 {
        if self.ptree("wishlist") {
            if let Some(w2) = self.ex("wishlist2").and_then(|v| v.as_i64()) {
                if self.hero_unlocked(w2) && self.sim() < 0.5 {
                    return w2;
                }
            }
        }
        if let Some(w) = self.ex("wishlist").and_then(|v| v.as_i64()) {
            if self.hero_unlocked(w) {
                return w;
            }
        }
        let f: Vec<i64> = self.s.formation.clone().into_iter().filter(|i| self.hero_unlocked(*i)).collect();
        if f.is_empty() {
            return 2;
        }
        let mut best = f[0];
        let mut best_dps = self.hero_dps(best);
        for i in &f[1..] {
            let d = self.hero_dps(*i);
            if d < best_dps {
                best = *i;
                best_dps = d;
            }
        }
        best
    }

    pub fn smart_base(&mut self, rar: &str, source: &str,
                      opt_slot: Option<&str>, opt_cls: Option<i64>) -> String {
        let fielded: Vec<i64> = self.s.formation.clone().into_iter().filter(|i| self.hero_unlocked(*i)).collect();
        let owned: Vec<i64> = (0..6).filter(|i| self.hero_unlocked(*i)).collect();
        let unowned: Vec<i64> = (0..6).filter(|i| !self.hero_unlocked(*i)).collect();
        let mut cls: Option<i64> = None;
        let mut slot: Option<String> = opt_slot.map(|s| s.to_string());
        if let Some(c) = opt_cls {
            cls = Some(c);
        } else if slot.as_deref() == Some("ring") || slot.as_deref() == Some("amulet") {
            cls = None;
        } else if slot.is_none() && self.sim() < if self.s.difficulty == 1 { 0.45 } else { 0.25 } {
            slot = Some(if self.sim() < 0.5 { "ring".into() } else { "amulet".into() });
        } else {
            if self.sim() < 0.5 {
                cls = Some(self.wishlist_hero());
            } else {
                let r = self.sim();
                let mut bucket: Vec<i64> = if r < 0.7 {
                    fielded.clone()
                } else if r < 0.9 {
                    owned.iter().copied().filter(|i| !fielded.contains(i)).collect()
                } else {
                    unowned.clone()
                };
                if bucket.is_empty() {
                    bucket = if !fielded.is_empty() { fielded.clone() } else { owned.clone() };
                }
                let pick = (self.sim() * bucket.len() as f64).floor() as usize;
                cls = Some(bucket[pick.min(bucket.len() - 1)]);
            }
        }
        let mut pool: Vec<&data::ItemBase> = data::ITEMS.iter()
            .filter(|it| it.power > 0.0)
            .filter(|it| {
                let m = item_meta(it.id);
                if let Some(sl) = &slot {
                    if m.slot != sl.as_str() {
                        return false;
                    }
                }
                match cls {
                    Some(c) => m.cls == Some(c),
                    None => m.cls.is_none(),
                }
            })
            .collect();
        if pool.is_empty() {
            pool = data::ITEMS.iter().filter(|it| it.power > 0.0).collect();
        }
        let rar_idx = data::RARITIES.iter().position(|r| *r == rar).unwrap_or(0) as f64;
        let target = 12.0 + self.s.stage as f64 * 2.2 + rar_idx * 9.0
            + if source == "boss" { 10.0 } else { 0.0 };
        let w: Vec<f64> = pool.iter().map(|it| {
            let m = item_meta(it.id);
            (1.0 / (1.0 + (it.power - target).abs() / 14.0))
                * if self.s.difficulty >= 2 && (m.set.is_some() || data::LEG_POWER_IDS.contains(&it.id)) {
                    2.0
                } else {
                    1.0
                }
        }).collect();
        let tot: f64 = w.iter().sum();
        let mut r = self.sim() * tot;
        for (i, it) in pool.iter().enumerate() {
            r -= w[i];
            if r <= 0.0 {
                return it.id.to_string();
            }
        }
        pool[pool.len() - 1].id.to_string()
    }

    pub fn starter_base261(&mut self) -> Option<String> {
        if self.equipped_total() >= 2 || self.s.runes.slot2 != 0 || self.s.max_stage > 0 {
            return None;
        }
        let equipped_slots: Vec<String> = self.hero_slots_entries(2).into_iter().map(|(s, _)| s).collect();
        let pool: Vec<&data::ItemBase> = data::ITEMS.iter()
            .filter(|it| it.power > 0.0)
            .filter(|it| {
                let m = item_meta(it.id);
                (m.cls.is_none() || m.cls == Some(2))
                    && !equipped_slots.iter().any(|s| s == m.slot)
                    && m.level <= 3
            })
            .collect();
        if pool.is_empty() {
            return None;
        }
        let lv2 = self.hero_lv(2);
        let ready: Vec<&data::ItemBase> = pool.iter().copied()
            .filter(|it| item_meta(it.id).level <= lv2)
            .collect();
        let mut pick: Vec<&data::ItemBase> = if ready.is_empty() { pool } else { ready };
        pick.sort_by(|a, b| {
            item_meta(a.id).level.cmp(&item_meta(b.id).level)
                .then(a.power.partial_cmp(&b.power).unwrap())
        });
        let n = pick.len().min(3);
        let idx = (self.sim() * n as f64).floor() as usize;
        Some(pick[idx.min(n - 1)].id.to_string())
    }

    pub fn roll_loot_drop(&mut self, source: &str) -> Option<Inst> {
        self.migrate_loot();
        let rar = self.roll_rarity160(source);
        let base = if source == "chest" {
            match self.starter_base261() {
                Some(b) => b,
                None => self.smart_base(rar, source, None, None),
            }
        } else {
            self.smart_base(rar, source, None, None)
        };
        let inst = self.make_inst(&base, rar, source, &mut None, None, false);
        if matches!(source, "elite" | "boss" | "chest") {
            if rar == "Legendary" {
                self.set_ex_i64("pity", 0);
            } else {
                let p = self.ex_i64("pity") + 1;
                self.set_ex_i64("pity", p);
            }
        }
        self.grant_inst(inst.uid, source);
        Some(inst)
    }
    pub fn grant_loot(&mut self, id: &str, source: &str) -> Inst {
        self.migrate_loot();
        let rar = item_meta(id).rarity;
        let inst = self.make_inst(id, rar, source, &mut None, None, false);
        self.grant_inst(inst.uid, source);
        inst
    }

    pub fn migrate_loot(&mut self) {
        self.ensure_heroes();
        if self.s.inst.is_some() {
            // repair: every equipped base must have an instance
            if self.ex("heroInst").map(|v| !v.is_object()).unwrap_or(true) {
                self.set_ex("heroInst", json!({}));
            }
            for i in 0..6 {
                if self.ex("heroInst").and_then(|v| v.get(i.to_string())).map(|v| !v.is_object()).unwrap_or(true) {
                    self.ex_obj("heroInst").insert(i.to_string(), json!({}));
                }
                for (slot, base) in self.hero_slots_entries(i) {
                    let cur_ok = self.equipped_inst_idx(i, &slot)
                        .map(|idx| self.s.inst.as_ref().unwrap().list[idx].base == base)
                        .unwrap_or(false);
                    if !cur_ok {
                        let cand_uid = self.s.inst.as_ref().unwrap().list.iter()
                            .find(|x| x.base == base && x.eq.is_none())
                            .map(|x| x.uid);
                        let uid = match cand_uid {
                            Some(u) => u,
                            None => {
                                let rar = item_meta(&base).rarity;
                                self.make_inst(&base, rar, "migrate", &mut None, None, false).uid
                            }
                        };
                        if let Some(x) = self.s.inst.as_mut().unwrap().list.iter_mut().find(|x| x.uid == uid) {
                            x.eq = Some(i);
                        }
                        self.set_hero_inst(i, &slot, uid);
                    }
                }
            }
            // clear eq that heroInst doesn't point back at
            let fixes: Vec<i64> = self.s.inst.as_ref().unwrap().list.iter()
                .filter(|x| match x.eq {
                    Some(eq) => self.hero_inst_uid(eq, item_meta(&x.base).slot) != Some(x.uid),
                    None => false,
                })
                .map(|x| x.uid)
                .collect();
            for uid in fixes {
                if let Some(x) = self.s.inst.as_mut().unwrap().list.iter_mut().find(|x| x.uid == uid) {
                    x.eq = None;
                }
            }
            if self.inst_len() == 0 {
                let st = self.make_inst("nebula_bow", "Common", "start", &mut None, None, false);
                if let Some(x) = self.s.inst.as_mut().unwrap().list.iter_mut().find(|x| x.uid == st.uid) {
                    x.eq = Some(2);
                }
                self.set_hero_slot(2, "weapon", "nebula_bow");
                self.ex_obj("heroInst").insert("2".into(), json!({"weapon": st.uid}));
            }
            self.sync_loot_counts();
            return;
        }
        let fresh = self.s.kills == 0 && self.s.loot.keys().all(|k| k == "nebula_bow");
        if !fresh {
            self.set_ex_i64("_showWhats160", 1);
        }
        // seed = hashSeed(JSON.stringify([loot, heroSlots, heroGear]))
        let loot_v = Value::Object(self.s.loot.iter().map(|(k, v)| (k.clone(), json!(v))).collect());
        let slots_v = self.ex("heroSlots").cloned().unwrap_or(json!({}));
        let gear_v = Value::Object(self.s.hero_gear.iter().map(|(k, v)| (k.clone(), json!(v))).collect());
        let seed = hash_seed(&stringify_js(&json!([loot_v, slots_v, gear_v])));
        let mut rng = Mulberry32::new(seed);
        self.s.inst = Some(InstState { list: Vec::new(), next: 1, extras: Default::default() });
        self.set_ex("heroInst", json!({}));
        let mut counts: Vec<(String, i64)> = self.s.loot.iter().map(|(k, v)| (k.clone(), *v)).collect();
        let mut bump = |counts: &mut Vec<(String, i64)>, id: &str| {
            if !counts.iter().any(|(k, v)| k == id && *v > 0) {
                match counts.iter_mut().find(|(k, _)| k == id) {
                    Some(e) => e.1 = 1,
                    None => counts.push((id.into(), 1)),
                }
            }
        };
        for i in 0..6 {
            for id in self.equipped_ids(i) {
                bump(&mut counts, &id);
            }
        }
        for id in self.s.hero_gear.values().cloned().collect::<Vec<_>>() {
            if data::item_base(&id).is_some() {
                bump(&mut counts, &id);
            }
        }
        bump(&mut counts, "nebula_bow");
        // equipped instances first
        let mut queue: Vec<(i64, String, String)> = Vec::new();
        for i in 0..6 {
            self.ex_obj("heroInst").insert(i.to_string(), json!({}));
            for (slot, base) in self.hero_slots_entries(i) {
                queue.push((i, slot, base));
            }
        }
        for (i, slot, base) in queue {
            if let Some(e) = counts.iter_mut().find(|(k, _)| *k == base) {
                if e.1 > 0 {
                    e.1 -= 1;
                }
            }
            let rar = if fresh { "Common" } else { item_meta(&base).rarity };
            let mut af = if fresh {
                (None, None)
            } else {
                self.roll_affixes(&base, rar, "migrate", &mut Some(&mut rng))
            };
            if let Some(a) = &mut af.0 {
                a.1 = a.1.min(2);
            }
            if let Some(a) = &mut af.1 {
                a.1 = a.1.min(2);
            }
            let inst = self.make_inst(&base, rar, "migrate", &mut Some(&mut rng), Some(af), false);
            if let Some(x) = self.s.inst.as_mut().unwrap().list.iter_mut().find(|x| x.uid == inst.uid) {
                x.eq = Some(i);
            }
            self.set_hero_inst(i, &slot, inst.uid);
        }
        let mut sorted = counts.clone();
        sorted.sort_by(|a, b| a.0.cmp(&b.0));
        for (base, n) in sorted {
            for _ in 0..n {
                let rar = if fresh { "Common" } else { item_meta(&base).rarity };
                let mut af = if fresh {
                    (None, None)
                } else {
                    self.roll_affixes(&base, rar, "migrate", &mut Some(&mut rng))
                };
                if let Some(a) = &mut af.0 {
                    a.1 = a.1.min(2);
                }
                if let Some(a) = &mut af.1 {
                    a.1 = a.1.min(2);
                }
                let inst = self.make_inst(&base, rar, "migrate", &mut Some(&mut rng), Some(af), false);
                if self.s.new_loot.get(&base).copied().unwrap_or(0) != 0 {
                    if let Some(x) = self.s.inst.as_mut().unwrap().list.iter_mut().find(|x| x.uid == inst.uid) {
                        x.is_new = 1;
                    }
                }
            }
        }
        if self.ex("pity").is_none() {
            self.set_ex_i64("pity", 0);
        }
        self.sync_loot_counts();
    }

    pub fn inst_power(&self, inst: &Inst) -> f64 {
        let mut f = 0.0;
        for a in [&inst.pre, &inst.suf] {
            let Some((key, tier)) = a else { continue };
            let v = data::affix_val(key, *tier);
            match key.as_str() {
                "sharp" => f += v / 100.0,
                "deadly" => f += v * 0.005,
                "swift" => f += v / 100.0 * 0.8,
                "fierce" => f += v / 100.0 * 0.4,
                "sturdy" | "guarding" => f += v / 100.0 * 0.7,
                _ => {}
            }
        }
        js_round(base_pow(&inst.base) * (1.0 + f.min(0.25)))
    }

    /// Effective equipInst (3667 craft wrapper over 1045).
    pub fn equip_inst(&mut self, uid: i64, hero: Option<i64>) -> bool {
        let r = self.equip_inst_base(uid, hero);
        if r {
            self.craft_prog170();
        }
        r
    }
    fn equip_inst_base(&mut self, uid: i64, hero: Option<i64>) -> bool {
        self.ensure_heroes();
        self.migrate_loot();
        let Some(idx) = self.inst_idx_by_uid(uid) else { return false };
        let (base, eq) = {
            let i = &self.s.inst.as_ref().unwrap().list[idx];
            (i.base.clone(), i.eq)
        };
        let m = item_meta(&base);
        let sel = match hero {
            Some(h) => h,
            None => if self.hero_unlocked(self.s.sel_hero) { self.s.sel_hero } else { 2 },
        };
        if eq == Some(sel) {
            self.unequip_slot(sel, m.slot);
            return true;
        }
        if let Some(cls) = m.cls {
            if cls != sel {
                return false;
            }
        }
        if self.hero_lv(sel) < m.level {
            return false;
        }
        if let Some(other) = eq {
            if other != sel {
                self.del_hero_slot(other, m.slot);
                self.del_hero_inst(other, m.slot);
            }
        }
        if let Some(old_idx) = self.equipped_inst_idx(sel, m.slot) {
            self.s.inst.as_mut().unwrap().list[old_idx].eq = None;
        }
        let idx = self.inst_idx_by_uid(uid).unwrap();
        self.s.inst.as_mut().unwrap().list[idx].eq = Some(sel);
        self.s.inst.as_mut().unwrap().list[idx].is_new = 0;
        self.set_hero_slot(sel, m.slot, &base);
        self.set_hero_inst(sel, m.slot, uid);
        let weapon = self.hero_slot(sel, "weapon").unwrap_or_else(|| base.clone());
        self.s.hero_gear.insert(sel.to_string(), weapon);
        self.recalc_gear();
        self.sync_loot_counts();
        self.sync(false);
        true
    }
    pub fn equip_item(&mut self, id: &str) {
        self.migrate_loot();
        let mut cands: Vec<(i64, f64)> = self.s.inst.as_ref().map(|s| s.list.iter()
            .filter(|x| x.base == id && x.eq.is_none())
            .map(|x| (x.uid, self.inst_power(x)))
            .collect()).unwrap_or_default();
        cands.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap());
        if cands.is_empty() {
            let eq = self.s.inst.as_ref().and_then(|s| s.list.iter()
                .find(|x| x.base == id && x.eq.is_some())
                .map(|x| x.eq.unwrap()));
            if let Some(hero) = eq {
                self.unequip_slot(hero, item_meta(id).slot);
            }
            return;
        }
        self.equip_inst(cands[0].0, None);
    }
    pub fn unequip_slot(&mut self, hero: i64, slot: &str) {
        self.ensure_heroes();
        self.migrate_loot();
        let inst_idx = self.equipped_inst_idx(hero, slot);
        let id = self.hero_slot(hero, slot);
        if id.is_none() && inst_idx.is_none() {
            return;
        }
        if let Some(idx) = inst_idx {
            self.s.inst.as_mut().unwrap().list[idx].eq = None;
        }
        self.del_hero_slot(hero, slot);
        self.del_hero_inst(hero, slot);
        self.recalc_gear();
        self.sync(false);
    }

    pub fn remove_inst(&mut self, uid: i64) {
        if let Some(inst) = &mut self.s.inst {
            inst.list.retain(|x| x.uid != uid);
        }
        self.sync_loot_counts();
    }
    pub fn consume_insts(&mut self, uids: &[i64]) {
        for uid in uids {
            if let Some(idx) = self.inst_idx_by_uid(*uid) {
                let (base, eq) = {
                    let i = &self.s.inst.as_ref().unwrap().list[idx];
                    (i.base.clone(), i.eq)
                };
                if let Some(hero) = eq {
                    let slot = item_meta(&base).slot;
                    self.del_hero_slot(hero, slot);
                    self.del_hero_inst(hero, slot);
                    let idx = self.inst_idx_by_uid(*uid).unwrap();
                    self.s.inst.as_mut().unwrap().list[idx].eq = None;
                }
            }
            self.remove_inst(*uid);
        }
        self.recalc_gear();
    }
    pub fn inst_protected(&self, inst: &Inst, bulk: bool) -> bool {
        if inst.lock != 0 || inst.eq.is_some() {
            return true;
        }
        if bulk && (inst.rar == "Legendary" || item_meta(&inst.base).set.is_some()) {
            return true;
        }
        if bulk {
            let count = self.s.inst.as_ref().map(|s| s.list.iter().filter(|x| x.base == inst.base).count()).unwrap_or(0);
            if count <= 1 {
                return true;
            }
        }
        false
    }
    pub fn salvage_plan(&self) -> (i64, f64) {
        let mut copies = 0;
        let mut dust = 0.0;
        if let Some(inst) = &self.s.inst {
            for x in &inst.list {
                if self.inst_protected(x, true) {
                    continue;
                }
                dust += salvage_dust(&x.rar);
                copies += 1;
            }
        }
        (copies, dust)
    }
    /// Effective salvageDuplicates (3675 wrapper over 1137).
    pub fn salvage_duplicates(&mut self) {
        let before = self.s.dust;
        self.migrate_loot();
        let (copies, dust) = self.salvage_plan();
        if copies > 0 && self.confirm_yes {
            let uids: Vec<i64> = self.s.inst.as_ref().map(|s| s.list.iter()
                .filter(|x| !self.inst_protected(x, true))
                .map(|x| x.uid)
                .collect()).unwrap_or_default();
            for uid in uids {
                self.remove_inst(uid);
            }
            self.s.dust += dust;
            self.cube_sel.clear();
            self.sync(true);
        }
        if self.s.dust > before {
            let v = self.ex_obj_get_i64("cnt", "salvage") + 1;
            self.ex_obj("cnt").insert("salvage".into(), json!(v));
            self.craft_prog170();
        }
    }
    pub fn salvage_inst(&mut self, uid: i64) {
        let Some(idx) = self.inst_idx_by_uid(uid) else { return };
        let (rar, lock, eq) = {
            let i = &self.s.inst.as_ref().unwrap().list[idx];
            (i.rar.clone(), i.lock, i.eq)
        };
        if lock != 0 || eq.is_some() || !self.confirm_yes {
            return;
        }
        self.remove_inst(uid);
        self.s.dust += salvage_dust(&rar);
        self.sync(true);
    }
    /// Effective temperInst (3673 wrapper over 1175).
    pub fn temper_inst(&mut self, uid: i64, kind: &str) {
        let before = self.s.dust;
        if let Some(idx) = self.inst_idx_by_uid(uid) {
            let inst = self.s.inst.as_ref().unwrap().list[idx].clone();
            let affix = if kind == "pre" { &inst.pre } else { &inst.suf };
            if let Some((_, tier)) = affix {
                if *tier < 3 && inst.temp > 0 {
                    let cost = if inst.rar == "Epic" || inst.rar == "Legendary" { 250.0 } else { 150.0 };
                    if self.s.dust >= cost && self.confirm_yes {
                        self.s.dust -= cost;
                        let x = &mut self.s.inst.as_mut().unwrap().list[idx];
                        x.temp -= 1;
                        if kind == "pre" {
                            if let Some(a) = &mut x.pre { a.1 += 1; }
                        } else if let Some(a) = &mut x.suf {
                            a.1 += 1;
                        }
                        self.sync(true);
                    }
                }
            }
        }
        if self.s.dust < before {
            let v = self.ex_obj_get_i64("cnt", "temper") + 1;
            self.ex_obj("cnt").insert("temper".into(), json!(v));
            self.craft_prog170();
        }
    }
    pub fn forge_roll(&mut self, slot: &str) {
        self.migrate_loot();
        let cls = if slot == "weapon" || slot == "armor" {
            match self.forge_cls {
                Some(c) => Some(c),
                None => Some(self.wishlist_hero()),
            }
        } else {
            None
        };
        let cost = if slot == "ring" || slot == "amulet" { 300.0 } else { 400.0 };
        if self.s.dust < cost || !self.confirm_yes {
            return;
        }
        self.s.dust -= cost;
        let mut choices = Vec::new();
        for _ in 0..3 {
            let r = self.sim();
            let rar = if r < 0.3 { "Uncommon" } else if r < 0.75 { "Rare" } else if r < 0.95 { "Epic" } else { "Legendary" };
            let base = self.smart_base(rar, "forge", Some(slot), cls);
            let af = self.roll_affixes(&base, rar, "forge", &mut None);
            choices.push(ForgeChoice { base, rar: rar.into(), pre: af.0, suf: af.1 });
        }
        self.forge_choices = Some(choices);
        self.sync(true);
    }
    /// Effective forgeChoose (3669 wrapper over 1251).
    pub fn forge_choose(&mut self, n: usize) {
        let before = self.s.dust;
        if let Some(choices) = self.forge_choices.take() {
            if let Some(c) = choices.into_iter().nth(n) {
                let inst = self.make_inst(&c.base, &c.rar, "forge", &mut None, Some((c.pre, c.suf)), false);
                self.grant_inst(inst.uid, "forge");
                self.sync(true);
            }
        }
        if self.s.dust != before || self.inst_len() > 0 {
            let v = self.ex_obj_get_i64("cnt", "forge") + 1;
            self.ex_obj("cnt").insert("forge".into(), json!(v));
            self.craft_prog170();
        }
    }
    pub fn cube_fuse210(&mut self) {
        self.migrate_loot();
        let sel: Vec<Inst> = self.cube_sel.clone().into_iter()
            .filter_map(|uid| self.inst_idx_by_uid(uid).map(|idx| self.s.inst.as_ref().unwrap().list[idx].clone()))
            .collect();
        if sel.len() != 3 {
            return;
        }
        if sel.iter().any(|x| x.eq.is_some() || x.lock != 0) {
            return;
        }
        if self.cube_mode == "synth" {
            if self.s.shards < 3.0 {
                return;
            }
            let sc = self.synth_coin_cost();
            if self.s.coins < sc {
                return;
            }
            if sel.iter().any(|x| x.rar == "Epic" || x.rar == "Legendary") && !self.confirm_yes {
                return;
            }
            self.s.shards -= 3.0;
            self.s.coins -= sc;
            let uids: Vec<i64> = sel.iter().map(|x| x.uid).collect();
            self.consume_insts(&uids);
            self.cube_sel.clear();
            self.gain_forge(7.0);
            self.s.cube_lv += 1;
            self.recalc_gear();
            self.craft_count210(None);
        } else {
            let m0 = item_meta(&sel[0].base);
            if !sel.iter().all(|x| {
                let m = item_meta(&x.base);
                m.slot == m0.slot && m.cls == m0.cls && x.rar == sel[0].rar
            }) {
                return;
            }
            if sel[0].rar == "Legendary" {
                return;
            }
            let new_idx = data::RARITIES.iter().position(|r| *r == sel[0].rar).unwrap_or(0) + 1;
            let new_rar = data::RARITIES[new_idx];
            if sel[0].rar == "Epic" && !self.confirm_yes {
                return;
            }
            let uids: Vec<i64> = sel.iter().map(|x| x.uid).collect();
            self.consume_insts(&uids);
            self.cube_sel.clear();
            let base = self.smart_base(new_rar, "cube", Some(m0.slot), m0.cls);
            let inst = self.make_inst(&base, new_rar, "cube", &mut None, None, false);
            self.grant_inst(inst.uid, "cube");
            self.craft_count210(None);
        }
        self.sync(true);
    }
}

pub fn salvage_dust(rar: &str) -> f64 {
    match rar {
        "Uncommon" => 25.0,
        "Rare" => 45.0,
        "Epic" => 90.0,
        "Legendary" => 200.0,
        _ => 15.0,
    }
}

pub fn truthy_value(v: &Value) -> bool {
    truthy(Some(v))
}
