//! Buy/upgrade/reroll/auto-equip intents + act() dispatch + snapshot
//! (P1 batch 3, 0.26.7). JS sources: buySlot/buyPassive 1754, buyPet 1753,
//! buyHeroPassive 1670, upgradeBuild 1944, buyRune/runeCost 1977,
//! buyPath 1986, rerollAffixInst/rerollResolve 1157-1173 (+170 wrapper
//! 3671), compareInst 1079, autoEquipPreview/Apply 1099-1125, ptree
//! Auto-Equip+ grant hook 3680-3684. Prices/costs copied exactly; no
//! balance change. confirmSpend() is the host's job: act() assumes the
//! host confirmed (confirm_yes, default true, mirrors the parity harness).
//!
//! Deferred (JS only, documented in docs/parity-p1-batch3.md): awaken,
//! skins, talents, loadouts/presets, ptree purchases, attune, temper-buy,
//! cube upgrade/synth/alchemy UI intents, watch/cloud/db grants, formation
//! editing. Their sim effects already read from State in core.

use crate::canon::js_round;
use crate::core::{truthy, Core};
use crate::derived::item_meta;
use serde_json::{json, Map, Value};

#[derive(Debug, Clone, PartialEq)]
pub struct PendingReroll {
    pub uid: i64,
    pub kind: String,
    pub affix: (String, i64),
}

#[derive(Debug, Clone, PartialEq)]
pub struct AutoPreview {
    pub hero: i64,
    pub role: String,
    pub changes: Vec<(String, Option<i64>, i64)>, // slot, from uid, to uid
}

#[derive(Debug, Clone, PartialEq)]
pub struct CompareResult {
    pub cur_uid: Option<i64>,
    pub d_pow: f64,
    pub d_dps: f64,
    pub d_ehp: f64,
    pub after_dps: f64,
    pub after_ehp: f64,
    pub after_pow: f64,
}

impl Core {
    // ---------- buy / upgrade ----------
    /// buySlot(n) 1754: slot2 12,000 / slot3 150,000 coins.
    pub fn buy_slot(&mut self, n: i64) -> bool {
        let cost = if n == 2 { 12000.0 } else { 150000.0 };
        let owned = if n == 2 { self.s.runes.slot2 } else { self.s.runes.slot3 };
        if owned != 0 || self.s.coins < cost {
            return false;
        }
        self.s.coins -= cost;
        if n == 2 {
            self.s.runes.slot2 = 1;
        } else {
            self.s.runes.slot3 = 1;
        }
        self.log(format!("HERO SLOT {n} UNLOCKED!"));
        self.sync(false);
        true
    }

    pub fn rune_cost(&self, k: &str) -> f64 {
        let lv = match k {
            "dmg" => self.s.runes.dmg,
            "gold" => self.s.runes.gold,
            "xp" => self.s.runes.xp,
            "crit" => self.s.runes.crit,
            "haste" => self.s.runes.haste,
            _ => 0,
        };
        js_round(120.0 * 1.9f64.powf(lv as f64))
    }

    /// buyRune(k) 1977 + craft wrapper 3679.
    pub fn buy_rune(&mut self, k: &str) -> bool {
        let cost = self.rune_cost(k);
        if self.s.coins < cost {
            return false;
        }
        self.s.coins -= cost;
        match k {
            "dmg" => {
                self.s.runes.dmg += 1;
                self.s.build.atk += 1;
            }
            "gold" => self.s.runes.gold += 1,
            "xp" => self.s.runes.xp += 1,
            "crit" => {
                self.s.runes.crit += 1;
                self.s.build.crit += 1;
            }
            "haste" => {
                self.s.runes.haste += 1;
                self.s.build.haste += 1;
            }
            _ => {
                self.s.coins += cost;
                return false;
            }
        }
        self.craft_prog170();
        self.sync(false);
        true
    }

    /// upgradeBuild(k) 1944: mastery point first, else Stardust.
    pub fn upgrade_build(&mut self, k: &str) -> bool {
        let lv = match k {
            "atk" => self.s.build.atk,
            "crit" => self.s.build.crit,
            "haste" => self.s.build.haste,
            "armor" => self.s.build.armor,
            _ => return false,
        };
        let cost = js_round(60.0 * 1.75f64.powf(lv as f64));
        if self.s.mastery > 0 {
            self.s.mastery -= 1;
        } else if self.s.dust >= cost {
            self.s.dust -= cost;
        } else {
            return false;
        }
        match k {
            "atk" => self.s.build.atk += 1,
            "crit" => self.s.build.crit += 1,
            "haste" => self.s.build.haste += 1,
            _ => self.s.build.armor += 1,
        }
        self.sync(false);
        true
    }

    /// buyPath(k) 1986: skill-tree paths, max tier 3.
    pub fn buy_path(&mut self, k: &str) -> bool {
        let lvl = match k {
            "crit" => self.s.paths.crit,
            "speed" => self.s.paths.speed,
            "pierce" => self.s.paths.pierce,
            "heal" => self.s.paths.heal,
            "buff" => self.s.paths.buff,
            "tank" => self.s.paths.tank,
            "void" => self.s.paths.void,
            _ => return false,
        };
        if lvl >= 3 {
            return false;
        }
        let cost = js_round(150.0 * 3.2f64.powf(lvl as f64));
        if self.s.coins < cost {
            return false;
        }
        self.s.coins -= cost;
        match k {
            "crit" => {
                self.s.paths.crit += 1;
                self.s.crit += 4.0;
            }
            "speed" => {
                self.s.paths.speed += 1;
                self.s.build.haste += 1;
            }
            "pierce" => {
                self.s.paths.pierce += 1;
                self.s.build.atk += 1;
            }
            "heal" => self.s.paths.heal += 1,
            "buff" => self.s.paths.buff += 1,
            "tank" => {
                self.s.paths.tank += 1;
                self.s.armor += 6.0;
            }
            _ => self.s.paths.void += 1,
        }
        self.sync(false);
        true
    }

    /// buyPassive(k, c) 1754: shard cost comes from the UI table in JS.
    pub fn buy_passive(&mut self, k: &str, cost: f64) -> bool {
        let owned = match k {
            "lifesteal" => self.s.passives.lifesteal,
            "critdmg" => self.s.passives.critdmg,
            "regen" => self.s.passives.regen,
            "thorns" => self.s.passives.thorns,
            "greed" => self.s.passives.greed,
            "focus" => self.s.passives.focus,
            _ => return false,
        };
        if owned != 0 || self.s.shards < cost {
            return false;
        }
        self.s.shards -= cost;
        match k {
            "lifesteal" => self.s.passives.lifesteal = 1,
            "critdmg" => self.s.passives.critdmg = 1,
            "regen" => self.s.passives.regen = 1,
            "thorns" => self.s.passives.thorns = 1,
            "greed" => self.s.passives.greed = 1,
            _ => self.s.passives.focus = 1,
        }
        self.sync(false);
        true
    }

    /// buyHeroPassive(i) 1670.
    pub fn buy_hero_passive(&mut self, i: i64) -> bool {
        const COST: [f64; 6] = [20.0, 18.0, 15.0, 24.0, 24.0, 27.0];
        if !(0..6).contains(&i) || !self.hero_unlocked(i) || self.has_hero_pass(i) {
            return false;
        }
        let c = COST[i as usize];
        if self.s.shards < c {
            return false;
        }
        self.s.shards -= c;
        self.s.hero_pass.insert(i.to_string(), json!(1));
        self.sync(false);
        true
    }

    /// buyPet() 1753: Mini-Satellite, 15 shards.
    pub fn buy_pet(&mut self) -> bool {
        if self.s.pet != 0 || self.s.shards < 15.0 {
            return false;
        }
        self.s.shards -= 15.0;
        self.s.pet = 1;
        self.s.build.atk += 2;
        self.sync(false);
        true
    }

    // ---------- reroll ----------
    pub fn reroll_cost(&self, uid: i64) -> Option<f64> {
        let idx = self.inst_idx_by_uid(uid)?;
        let rr = self.s.inst.as_ref().unwrap().list[idx].rr;
        Some(60.0 * 2.0f64.powf(rr as f64))
    }

    /// rerollAffixInst(uid, kind) 1158: pays, rolls, parks pending choice.
    pub fn reroll_affix(&mut self, uid: i64, kind: &str) -> bool {
        if !self.confirm_yes || !matches!(kind, "pre" | "suf") {
            return false;
        }
        let Some(idx) = self.inst_idx_by_uid(uid) else { return false };
        let (base, cur, other) = {
            let inst = &self.s.inst.as_ref().unwrap().list[idx];
            let cur = if kind == "pre" { inst.pre.clone() } else { inst.suf.clone() };
            let other = if kind == "pre" { inst.suf.clone() } else { inst.pre.clone() };
            (inst.base.clone(), cur, other)
        };
        let Some((_, tier)) = cur else { return false };
        let cost = self.reroll_cost(uid).unwrap();
        if self.s.dust < cost {
            return false;
        }
        self.s.dust -= cost;
        if let Some(inst) = &mut self.s.inst {
            if let Some(x) = inst.list.iter_mut().find(|x| x.uid == uid) {
                x.rr += 1;
            }
        }
        let key = self.roll_affix_key(kind, &base, other.as_ref().map(|o| o.0.as_str()), &mut None);
        self.pending_reroll = Some(PendingReroll {
            uid,
            kind: kind.into(),
            affix: (key, tier), // reroll keeps tier; temper raises it
        });
        self.sync(true);
        true
    }

    /// rerollResolve(take) 1169 + 170 wrapper 3671 (cnt + craft prog).
    pub fn reroll_resolve(&mut self, take: bool) -> bool {
        let Some(p) = self.pending_reroll.take() else { return false };
        self.ensure170();
        let v = self.ex_obj_get_i64("cnt", "reroll") + 1;
        self.ex_obj("cnt").insert("reroll".into(), json!(v));
        self.craft_prog170();
        if take {
            if let Some(inst) = &mut self.s.inst {
                if let Some(x) = inst.list.iter_mut().find(|x| x.uid == p.uid) {
                    if p.kind == "pre" {
                        x.pre = Some(p.affix.clone());
                    } else {
                        x.suf = Some(p.affix.clone());
                    }
                }
            }
        }
        self.sync(true);
        true
    }

    // ---------- compare / auto-equip ----------
    pub fn party_ehp(&mut self) -> f64 {
        let def = self.party_def();
        js_round(self.s.party_max / (1.0 - (def / (def + 200.0)).min(0.5)))
    }

    /// compareInst(inst, hero) 1079: swap in, measure, restore exactly.
    pub fn compare_inst(&mut self, uid: i64, hero: i64) -> Option<CompareResult> {
        self.ensure_heroes();
        let idx = self.inst_idx_by_uid(uid)?;
        let (base, eq_new) = {
            let i = &self.s.inst.as_ref().unwrap().list[idx];
            (i.base.clone(), i.eq)
        };
        let m = item_meta(&base);
        let cur_idx = self.equipped_inst_idx(hero, m.slot);
        let cur_uid = cur_idx.map(|i| self.s.inst.as_ref().unwrap().list[i].uid);
        let cur_eq = cur_idx.and_then(|i| self.s.inst.as_ref().unwrap().list[i].eq);
        let before_dps = self.hero_dps(hero);
        let before_ehp = self.party_ehp();
        let before_pow = cur_idx
            .map(|i| self.inst_power(&self.s.inst.as_ref().unwrap().list[i].clone()))
            .unwrap_or(0.0);
        let saved_slots = self.ex("heroSlots").cloned();
        let saved_insts = self.ex("heroInst").cloned();
        let (saved_max, saved_hp, saved_pow) =
            (self.s.party_max, self.s.party_hp, self.s.equip_power);
        self.set_hero_slot(hero, m.slot, &base);
        self.set_hero_inst(hero, m.slot, uid);
        if let Some(inst) = &mut self.s.inst {
            if let Some(ci) = cur_idx {
                inst.list[ci].eq = None;
            }
            if let Some(x) = inst.list.iter_mut().find(|x| x.uid == uid) {
                x.eq = Some(hero);
            }
        }
        self.recalc_gear();
        let after_dps = self.hero_dps(hero);
        let after_ehp = self.party_ehp();
        let after_pow = self.inst_power(&self.s.inst.as_ref().unwrap().list[idx].clone());
        // restore
        match saved_slots {
            Some(v) => self.set_ex("heroSlots", v),
            None => self.del_ex("heroSlots"),
        }
        match saved_insts {
            Some(v) => self.set_ex("heroInst", v),
            None => self.del_ex("heroInst"),
        }
        if let Some(inst) = &mut self.s.inst {
            if let Some(ci) = cur_idx {
                inst.list[ci].eq = cur_eq;
            }
            if let Some(x) = inst.list.iter_mut().find(|x| x.uid == uid) {
                x.eq = eq_new;
            }
        }
        self.s.party_max = saved_max;
        self.s.party_hp = saved_hp;
        self.s.equip_power = saved_pow;
        Some(CompareResult {
            cur_uid,
            d_pow: after_pow - before_pow,
            d_dps: after_dps - before_dps,
            d_ehp: after_ehp - before_ehp,
            after_dps,
            after_ehp,
            after_pow,
        })
    }

    fn auto_score(&mut self, uid: i64, hero: i64, role: &str) -> f64 {
        let c = self.compare_inst(uid, hero);
        match role {
            "dps" => c.map(|c| c.after_dps).unwrap_or(0.0),
            "tank" => {
                c.map(|c| c.after_ehp).unwrap_or(0.0) + self.hero_affix(hero).mend * 10.0
            }
            _ => {
                let idx = self.inst_idx_by_uid(uid).unwrap();
                let pow = self.inst_power(&self.s.inst.as_ref().unwrap().list[idx].clone());
                let (dps, ehp) = c.map(|c| (c.after_dps, c.after_ehp)).unwrap_or((0.0, 0.0));
                pow * 2.0 + dps / 5.0 + ehp / 200.0
            }
        }
    }

    /// autoEquipPreview(role) 1099. JS sort is stable; score ties keep
    /// inventory order (Rust sort_by is stable too).
    pub fn auto_equip_preview(&mut self, role: &str) -> AutoPreview {
        let hero = if self.hero_unlocked(self.s.sel_hero) { self.s.sel_hero } else { 2 };
        let mut changes = Vec::new();
        for slot in ["weapon", "armor", "ring", "amulet"] {
            let cur_idx = self.equipped_inst_idx(hero, slot);
            let cur = cur_idx.map(|i| self.s.inst.as_ref().unwrap().list[i].clone());
            if let Some(c) = &cur {
                if c.lock != 0 {
                    continue; // locked slot respected
                }
            }
            let hero_lv = self.hero_lv(hero);
            let mut cands: Vec<i64> = self
                .s
                .inst
                .as_ref()
                .map(|s| {
                    s.list
                        .iter()
                        .filter(|x| {
                            let m = item_meta(&x.base);
                            m.slot == slot
                                && (m.cls.is_none() || m.cls == Some(hero))
                                && hero_lv >= m.level
                                && (x.eq.is_none() || x.eq == Some(hero))
                        })
                        .map(|x| x.uid)
                        .collect()
                })
                .unwrap_or_default();
            if cands.is_empty() {
                continue;
            }
            let mut scored: Vec<(i64, f64)> =
                cands.drain(..).map(|u| (u, self.auto_score(u, hero, role))).collect();
            scored.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
            let best = scored[0].0;
            if let Some(c) = &cur {
                if best == c.uid {
                    continue;
                }
                // keep-set: don't break a 2pc+
                if self.ex("keepSet").and_then(|v| v.as_i64()) != Some(0) {
                    if let Some(set) = item_meta(&c.base).set {
                        let best_base = self.s.inst.as_ref().unwrap().list
                            [self.inst_idx_by_uid(best).unwrap()]
                        .base
                        .clone();
                        if item_meta(&best_base).set != Some(set) {
                            let worn = ["weapon", "armor", "ring", "amulet"]
                                .iter()
                                .filter_map(|sl| self.equipped_inst_idx(hero, sl))
                                .filter(|i| {
                                    item_meta(&self.s.inst.as_ref().unwrap().list[*i].base).set
                                        == Some(set)
                                })
                                .count();
                            if worn >= 2 {
                                continue;
                            }
                        }
                    }
                }
                if scored[0].1 <= self.auto_score(c.uid, hero, role) {
                    continue;
                }
            }
            changes.push((slot.to_string(), cur.map(|c| c.uid), best));
        }
        let preview = AutoPreview { hero, role: role.into(), changes };
        self.auto_preview = Some(preview.clone());
        preview
    }

    /// autoEquipApply() 1122.
    pub fn auto_equip_apply(&mut self) -> i64 {
        let Some(p) = self.auto_preview.take() else { return 0 };
        if p.changes.is_empty() {
            return 0;
        }
        let n = p.changes.len() as i64;
        for (_, _, to) in &p.changes {
            self.equip_inst(*to, Some(p.hero));
        }
        self.sync(false);
        n
    }

    /// ptree Auto-Equip+ hook inside grantInst (3683-3684).
    pub fn auto_equip_plus(&mut self) {
        if self.ptree("autoequip") && !self.is_strip {
            let p = self.auto_equip_preview("dps");
            if !p.changes.is_empty() {
                self.auto_equip_apply();
            }
        }
    }

    // ---------- snapshot + act dispatch (bridge) ----------
    /// Snapshot = serialized State + minimal derived readouts + drained
    /// event log lines. JS applies state into S and sync()s; derived is
    /// for HUD readouts without recomputing in JS.
    pub fn snapshot(&mut self, result: Value) -> Value {
        let mut cd = Map::new();
        for (k, until) in &self.skill_cd {
            if k.chars().all(|c| c.is_ascii_digit()) {
                cd.insert(k.clone(), json!((until - self.now_ms).max(0)));
            }
        }
        let derived = json!({
            "ult": self.s.ult,
            "ultCdLeftMs": self.ult_cd_left(),
            "enemyHp": self.s.enemy_hp,
            "enemyMax": self.s.enemy_max,
            "partyHp": self.s.party_hp,
            "partyMax": self.s.party_max,
            "bossPhase": self.boss_phase(),
            "enrageMult": self.enrage_mult(),
            "skillCdLeftMs": Value::Object(cd),
            "frame": self.frame,
            "projectiles": self.projectiles.iter()
                .map(|p| json!({"x": p.x, "hero": p.hero})).collect::<Vec<_>>(),
            "pendingReroll": self.pending_reroll.as_ref().map(|p| json!({
                "uid": p.uid, "kind": p.kind, "affix": [p.affix.0, p.affix.1]})),
        });
        let events: Vec<Value> = self.events.drain(..).map(|e| json!(e)).collect();
        json!({
            "state": serde_json::to_value(&self.s).unwrap_or(Value::Null),
            "derived": derived,
            "events": events,
            "result": result,
        })
    }

    /// Intent dispatch for the Tauri bridge. Unknown action = Err so the
    /// JS host falls back to the JS sim for that action.
    pub fn act(&mut self, action: &str, args: &Value) -> Result<Value, String> {
        if self.is_strip {
            return Err("strip is view-only".into());
        }
        let i = |k: &str| args.get(k).and_then(|v| v.as_i64()).unwrap_or(0);
        let s = |k: &str| args.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
        let b = |k: &str| truthy(args.get(k));
        let result = match action {
            "openChest" => {
                let before = self.s.chests;
                self.open_chest();
                json!(self.s.chests < before)
            }
            "ultimate" => json!(self.ultimate(b("auto"))),
            "cast" => json!(self.cast(i("i"), b("auto"))),
            "buySlot" => json!(self.buy_slot(i("n"))),
            "buyRune" => json!(self.buy_rune(&s("k"))),
            "upgradeBuild" => json!(self.upgrade_build(&s("k"))),
            "buyPath" => json!(self.buy_path(&s("k"))),
            "buyPassive" => json!(self.buy_passive(
                &s("k"),
                args.get("cost").and_then(|v| v.as_f64()).unwrap_or(0.0)
            )),
            "buyHeroPassive" => json!(self.buy_hero_passive(i("i"))),
            "buyPet" => json!(self.buy_pet()),
            "reroll" => json!(self.reroll_affix(i("uid"), &s("kind"))),
            "rerollResolve" => json!(self.reroll_resolve(b("take"))),
            "equipInst" => json!(self.equip_inst(
                i("uid"),
                args.get("hero").and_then(|v| v.as_i64())
            )),
            "autoEquipPreview" => {
                let p = self.auto_equip_preview(&s("role"));
                json!({"hero": p.hero, "role": p.role, "changes": p.changes.iter()
                    .map(|(slot, from, to)| json!({"slot": slot, "from": from, "to": to}))
                    .collect::<Vec<_>>()})
            }
            "autoEquipApply" => json!(self.auto_equip_apply()),
            "compareInst" => match self.compare_inst(i("uid"), i("hero")) {
                Some(c) => json!({"curUid": c.cur_uid, "dPow": c.d_pow,
                    "dDps": c.d_dps, "dEhp": c.d_ehp}),
                None => Value::Null,
            },
            "setStage" => {
                self.set_stage(i("i"), b("force"));
                json!(self.s.stage)
            }
            "setDiff" => {
                self.set_diff(i("d"));
                json!(self.s.difficulty)
            }
            "prestige" => {
                self.prestige();
                json!(self.s.prestige)
            }
            other => return Err(format!("unknown core action: {other}")),
        };
        Ok(self.snapshot(result))
    }
}

#[cfg(test)]
mod tests {
    use crate::core::Core;
    use serde_json::json;

    fn rich() -> Core {
        let mut c = Core::fresh(777, 1767225600000);
        c.s.coins = 200_000.0;
        c.s.shards = 100.0;
        c.s.dust = 10_000.0;
        c.sync_full();
        c
    }

    #[test]
    fn buy_slot_rune_upgrade_path() {
        let mut c = rich();
        assert!(c.buy_slot(2));
        assert_eq!(c.s.runes.slot2, 1);
        assert_eq!(c.s.coins, 188_000.0);
        assert!(!c.buy_slot(2), "already owned");
        assert!(c.buy_slot(3));
        assert_eq!(c.s.coins, 38_000.0);
        let mut poor = Core::fresh(1, 0);
        assert!(!poor.buy_slot(2), "120 coins cannot buy slot2");

        let cost = c.rune_cost("dmg");
        assert!(c.buy_rune("dmg"));
        assert_eq!((c.s.runes.dmg, c.s.build.atk), (1, 1));
        assert_eq!(c.s.coins, 38_000.0 - cost);
        assert!(!c.buy_rune("nope"));

        c.s.mastery = 1;
        let dust = c.s.dust;
        assert!(c.upgrade_build("crit"));
        assert_eq!((c.s.mastery, c.s.build.crit), (0, 1));
        assert_eq!(c.s.dust, dust, "mastery spent before dust");
        assert!(c.upgrade_build("crit"));
        assert!(c.s.dust < dust, "then dust");

        assert!(c.buy_path("crit"));
        assert_eq!(c.s.paths.crit, 1);
        assert_eq!(c.s.crit, 14.0);
        assert!(c.buy_passive("regen", 5.0));
        assert_eq!(c.s.passives.regen, 1);
        assert!(!c.buy_passive("regen", 5.0));
        assert!(c.buy_pet());
        assert_eq!(c.s.pet, 1);
    }

    #[test]
    fn reroll_keep_or_take() {
        let mut c = rich();
        c.migrate_loot();
        let inst = c.roll_loot_drop("chest").unwrap();
        // force an affix to reroll
        if let Some(s) = &mut c.s.inst {
            let x = s.list.iter_mut().find(|x| x.uid == inst.uid).unwrap();
            x.pre = Some(("sharp".into(), 2));
        }
        let dust = c.s.dust;
        assert!(c.reroll_affix(inst.uid, "pre"));
        assert_eq!(c.s.dust, dust - 60.0);
        let pending = c.pending_reroll.clone().unwrap();
        assert_eq!(pending.affix.1, 2, "tier kept");
        assert!(c.reroll_resolve(false));
        let idx = c.inst_idx_by_uid(inst.uid).unwrap();
        assert_eq!(
            c.s.inst.as_ref().unwrap().list[idx].pre,
            Some(("sharp".into(), 2)),
            "keep = unchanged"
        );
        assert!(c.reroll_affix(inst.uid, "pre"), "second reroll costs 120");
        assert_eq!(c.s.dust, dust - 180.0);
        let pending = c.pending_reroll.clone().unwrap();
        assert!(c.reroll_resolve(true));
        let idx = c.inst_idx_by_uid(inst.uid).unwrap();
        assert_eq!(c.s.inst.as_ref().unwrap().list[idx].pre, Some(pending.affix));
        assert_eq!(c.ex_obj_get_i64("cnt", "reroll"), 2);
    }

    #[test]
    fn compare_and_auto_equip() {
        let mut c = rich();
        c.s.hero_lv.insert("2".into(), 5); // ring req Lv2 (JS gate)
        c.migrate_loot();
        // a strong ring for the Ranger (universal slot)
        let ring = c.grant_loot("ring", "chest");
        let cmp = c.compare_inst(ring.uid, 2).unwrap();
        assert!(cmp.d_pow > 0.0, "empty slot -> power gain {cmp:?}");
        // compare must restore state exactly
        assert!(c.equipped_inst_idx(2, "ring").is_none());
        let p = c.auto_equip_preview("dps");
        assert!(
            p.changes.iter().any(|(slot, _, to)| slot == "ring" && *to == ring.uid),
            "preview picks the ring: {p:?}"
        );
        assert!(c.auto_equip_apply() >= 1);
        assert_eq!(c.equipped_inst_idx(2, "ring").map(|i| c.s.inst.as_ref().unwrap().list[i].uid), Some(ring.uid));
    }

    #[test]
    fn act_dispatch_and_snapshot() {
        let mut c = rich();
        let snap = c.act("buySlot", &json!({"n": 2})).unwrap();
        assert_eq!(snap["result"], json!(true));
        assert_eq!(snap["state"]["runes"]["slot2"], json!(1));
        assert!(snap["derived"]["ult"].is_number());
        assert!(snap["derived"]["skillCdLeftMs"].is_object());
        assert!(c.act("nonsense", &json!({})).is_err());
        c.is_strip = true;
        assert!(c.act("openChest", &json!({})).is_err(), "strip never acts");
    }
}
