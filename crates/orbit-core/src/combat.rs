//! Combat intents: damage/kill/partyHit/partyWipe/setStage/setDiff,
//! cast/ultimate/gainUlt buckets, achievements/daily/pet/tier/prestigeFresh
//! hooks, openChest4733, prestige4653 ladder, autoTick, grantOffline.
//! RNG order + conditional consumption + f64 op order follow JS exactly.

use crate::canon::js_round;
use crate::core::{truthy, Core, PETS170};
use crate::data;
use serde_json::json;

pub const ULT_CD_MS: i64 = 45000;

impl Core {
    pub fn boss_phase(&self) -> i64 {
        if !matches!(self.s.stage, 9 | 14 | 19) {
            return 0;
        }
        let f = self.s.enemy_hp / self.s.enemy_max;
        if f > 0.7 { 1 } else if f > 0.4 { 2 } else { 3 }
    }
    pub fn ult_boss(&self) -> bool {
        matches!(self.s.stage, 9 | 14 | 19)
    }
    pub fn ult_cd_left(&self) -> i64 {
        (self.s.ult_cd_until - self.now_ms).max(0)
    }
    pub fn gain_ult(&mut self, n: f64) {
        if self.no_ult_gain || n <= 0.0 {
            return;
        }
        let mult = if self.s.passives.focus != 0 { 1.6 } else { 1.0 };
        self.s.ult = (self.s.ult + n * mult).min(100.0);
    }
    pub fn gain_ult_from_damage(&mut self, amount: f64) {
        if self.no_ult_gain {
            return;
        }
        if self.now_ms - self.ult_gain_win >= 1000 {
            self.ult_gain_win = self.now_ms;
            self.ult_gain_amt = 0.0;
        }
        let cap = if self.ult_boss() { 2.0 } else { 1.0 };
        let fierce = self.party_affix().fierce;
        let leg = if self.party_leg("sun_staff") { 0.85 } else { 1.0 };
        let want = amount / self.s.enemy_max.max(1.0)
            * if self.ult_boss() { 20.0 } else { 5.0 }
            * if self.s.passives.focus != 0 { 1.6 } else { 1.0 }
            * (1.0 + fierce / 100.0)
            * leg;
        let add = want.min((cap - self.ult_gain_amt).max(0.0));
        self.ult_gain_amt += add;
        self.s.ult = (self.s.ult + add).min(100.0);
    }

    /// Effective damage: 3648 bench/bossPity wrapper over 1941 base.
    pub fn damage(&mut self, amount: f64, crit: bool, hero: Option<i64>) {
        let mut amount = amount;
        let boss = matches!(self.s.stage, 9 | 14 | 19);
        if boss {
            let pity = self.ex_obj_get_i64("bossPity", &self.s.stage.to_string());
            if pity != 0 {
                amount *= 1.0 + (pity * 2).min(20) as f64 / 100.0;
            }
        }
        if self.bench_has(5) && self.s.party_hp < self.s.party_max * 0.5 {
            amount *= 1.0 + 28.0 * self.bench_factor() / 100.0;
        }
        if self.in_skill && self.bench_has(3) {
            amount *= 1.0 + 16.0 * self.bench_factor() / 100.0;
        }
        self.damage_base(amount, crit, hero);
        if hero.is_some() && self.bench_has(4) && !self.bench_chain && self.s.enemy_hp > 0.0
            && self.sim() < 24.0 * self.bench_factor() / 100.0
        {
            self.bench_chain = true;
            self.damage_base(amount * 0.4, false, hero);
            self.bench_chain = false;
        }
    }
    fn damage_base(&mut self, amount: f64, crit: bool, hero: Option<i64>) {
        let mut amount = amount;
        if matches!(self.s.stage, 9 | 14 | 19) && self.boss_start.is_none() {
            self.boss_start = Some(self.now_ms);
        }
        amount *= self.prestige_mult();
        if self.s.difficulty >= 3 {
            amount *= 1.0 + 0.02 * self.ex_i64("attune") as f64;
        }
        if self.ptree("ascendant") && self.s.prestige > 0 {
            amount *= 1.05;
        }
        {
            let ca = match hero {
                Some(h) => self.hero_affix(h),
                None => self.party_affix(),
            };
            let boss = matches!(self.s.stage, 9 | 14 | 19);
            let elite = boss || self.s.kills % 10 == 9;
            if elite {
                amount *= 1.0 + ca.bossbane / 100.0;
            }
            if self.s.enemy_max > 0.0 && self.s.enemy_hp / self.s.enemy_max < 0.3 {
                amount *= 1.0 + ca.exec / 100.0;
            }
            if self.party_leg("ring") {
                amount *= if boss { 1.12 } else { 0.94 };
            }
        }
        if self.in_party(0) {
            amount *= 1.0 + self.s.paths.void as f64 * 0.05;
        }
        let bp = self.boss_phase();
        if bp == 2 && !crit {
            amount *= 0.35;
        }
        if bp == 3 {
            amount *= 1.15;
        }
        if crit {
            amount *= 1.5;
        }
        if crit && self.s.passives.critdmg != 0 {
            amount *= 1.35;
        }
        if crit && self.in_party(2) && self.has_hero_pass(2) {
            amount *= 1.15;
        }
        if self.in_party(5) && self.has_hero_pass(5) && self.s.party_hp < self.s.party_max * 0.5 {
            amount *= 1.3;
        }
        if self.in_party(5) && self.talent(5) == Some(0) && self.s.party_hp < self.s.party_max * 0.5 {
            amount *= 1.10;
        }
        if self.s.passives.lifesteal != 0 {
            if self.now_ms - self.ls_win >= 1000 {
                self.ls_win = self.now_ms;
                self.ls_amt = 0.0;
            }
            let ls = (amount * 0.015).min((60.0 - self.ls_amt).max(0.0));
            self.ls_amt += ls;
            self.s.party_hp = self.s.party_max.min(self.s.party_hp + ls);
        }
        self.s.enemy_hp -= amount;
        if self.s.settings.dmg_nums != 0 {
            self.vis();
            self.vis();
            self.vis();
        }
        self.burst(if crit { 34 } else { 16 });
        self.gain_ult_from_damage(amount);
        if crit && hero == Some(2) && self.leg_equipped(2, "starfall_bow") && self.s.enemy_hp > 0.0 {
            let ch = amount * 0.4;
            self.s.enemy_hp -= ch;
        }
        if self.s.enemy_hp <= 0.0 {
            self.kill();
        }
        self.sync_light(); // syncFast: visual/save only beyond this
    }

    /// Effective kill: 4643 prestigeFresh over 3608 daily/pet/tier over 1942.
    pub fn kill(&mut self) {
        let pre_stage = self.s.stage;
        let pre_tier = self.s.difficulty;
        let campaign = !self.ex_bool("endless")
            && !truthy(self.ex("chal").and_then(|c| c.get("active")))
            && !truthy(self.ex("dungeon").and_then(|d| d.get("active")))
            && !(self.ex("weeklyAttemptWeek").and_then(|v| v.as_str()) == Some(self.week_key().as_str())
                && pre_stage == self.weekly_boss_stage());
        self.kill170();
        if self.is_strip {
            return;
        }
        if campaign {
            let g = self.prestige_gate();
            if pre_stage == g.0 && pre_tier >= g.1 && !self.ex_bool("prestigeFresh") {
                self.set_ex_i64("prestigeFresh", 1);
                self.sync(false);
            }
        }
        if pre_stage == self.weekly_boss_stage() {
            self.set_ex_i64("weeklyKillTier", pre_tier);
        }
    }
    fn kill170(&mut self) {
        let pre_stage = self.s.stage;
        let pre_diff = self.s.difficulty;
        let pre_max = self.s.max_stage;
        let roster = data::ROSTER[pre_stage as usize];
        let enemy = roster[(self.s.kills.rem_euclid(roster.len() as i64)) as usize];
        self.kill_base();
        if self.is_strip {
            return;
        }
        self.ensure170();
        self.daily_prog("kills", 1.0);
        if pre_stage >= (self.s.max_stage - 2).max(0) {
            self.daily_prog("mapkill", 1.0);
        }
        if pre_diff >= 1 {
            self.daily_prog("tierkill", 1.0);
        }
        for (id, _name, pet_enemy, need) in PETS170 {
            if enemy == *pet_enemy && !self.ex_obj_bool("pets", id) {
                let v = self.ex_obj_get_i64("petKills", id) + 1;
                self.ex_obj("petKills").insert(id.to_string(), json!(v));
                if v >= *need {
                    self.ex_obj("pets").insert(id.to_string(), json!(1));
                    if !self.ex_bool("petShown") {
                        self.set_ex("petShown", json!(id));
                    }
                }
            }
        }
        if matches!(pre_stage, 9 | 14 | 19) {
            if self.ex_obj_get_i64("bossPity", &pre_stage.to_string()) != 0 {
                self.ex_obj("bossPity").insert(pre_stage.to_string(), json!(0));
            }
            self.set_ex_i64("wipeStreak", 0);
            let key = format!("{pre_diff}_{pre_stage}");
            if !self.ex_obj_bool("tierClear", &key) {
                self.ex_obj("tierClear").insert(key, json!(1));
                self.grant_tier_reward(pre_diff, pre_stage, false);
            }
        }
        if self.s.max_stage > pre_max {
            self.set_ex_i64("lastProgressAt", self.now_ms);
            self.set_ex_i64("wipeStreak", 0);
        }
        let dungeon_active = truthy(self.ex("dungeon").and_then(|d| d.get("active")));
        let dungeon_stage = self.ex("dungeon").and_then(|d| d.get("stage")).and_then(|v| v.as_i64());
        if dungeon_active && dungeon_stage == Some(pre_stage) {
            self.dungeon_kill();
        }
        self.challenge_kill(pre_stage);
        self.sync(false);
    }
    fn kill_base(&mut self) {
        self.boss_start = None;
        self.s.kills += 1;
        if self.s.stage == self.weekly_boss_stage() {
            let wk = self.week_key();
            self.set_ex("weeklyKillWeek", json!(wk));
        }
        self.track_comp();
        let mut endless_next: Option<i64> = None;
        if self.ex_bool("endless") {
            let depth = self.ex_i64("endlessDepth") + 1;
            self.set_ex_i64("endlessDepth", depth);
            if depth % 10 == 0 {
                self.s.chests += 1;
            }
            endless_next = Some(if (depth + 1) % 10 == 0 { 14 } else { 15 + depth % 4 });
            let best = self.ex_i64("endlessBest").max(depth);
            self.set_ex_i64("endlessBest", best);
        }
        self.quest_day();
        self.s.quests.kills += 1;
        self.check_ach();
        self.s.combo = (self.s.combo + if self.s.kills % 3 == 0 { 1 } else { 0 }).min(9);
        let wise = self.party_affix().wise;
        self.s.xp += js_round(
            (18.0 + self.s.stage as f64 * 6.0) * self.xp_mult()
                * self.tier_bonus_mult(self.tier_xp(), self.s.stage)
                * self.asc_reward() * self.rested_mult()
                * (1.0 + self.pet_bonus("xp"))
                * (1.0 + wise / 100.0),
        );
        self.ensure_heroes();
        for i in 0..6 {
            if !self.in_party(i) {
                continue;
            }
            let wise = self.party_affix().wise;
            let gain = js_round(
                (10.0 + self.s.stage as f64 * 3.0) * self.xp_mult()
                    * self.tier_bonus_mult(self.tier_xp(), self.s.stage)
                    * self.asc_reward() * self.rested_mult()
                    * (1.0 + self.pet_bonus("xp"))
                    * (1.0 + wise / 100.0),
            );
            let key = i.to_string();
            let mut hero_xp = self.s.hero_xp.get(&key).copied().unwrap_or(0) as f64 + gain;
            let mut need = self.hero_xp_need(i);
            while hero_xp >= need {
                hero_xp -= need;
                let lv = self.hero_lv(i) + 1;
                self.s.hero_lv.insert(key.clone(), lv);
                need = self.hero_xp_need(i);
            }
            self.s.hero_xp.insert(key, hero_xp as i64);
        }
        while self.s.xp >= self.s.xp_next {
            self.s.xp -= self.s.xp_next;
            self.s.level += 1;
            self.s.xp_next = js_round(self.s.xp_next * 1.55);
            self.s.mastery += 1;
        }
        self.s.enemy_x = 1060.0;
        let mut coin_drop = js_round(
            (2.5 + self.sim() * 3.0) * 1.16f64.powf(self.s.stage as f64)
                * if self.s.passives.greed != 0 { 1.25 } else { 1.0 }
                * if self.ex("affix").and_then(|v| v.as_str()) == Some("greed") { 1.1 } else { 1.0 },
        );
        let lucky = self.party_affix().lucky;
        coin_drop = js_round(
            coin_drop * self.diff_mult() * self.frontier_fall(self.s.stage)
                * self.asc_reward() * self.endless_reward_mult() * self.prestige_mult()
                * self.gold_mult() * self.combo_coin_mult() * self.rested_mult()
                * (1.0 + self.pet_bonus("coins"))
                * (1.0 + lucky / 100.0),
        );
        self.gain_coins(coin_drop);
        if self.sim() < 0.04 * self.tier_dust_shard(self.s.difficulty) * self.frontier_fall(self.s.stage) {
            self.s.shards += 1.0;
        }
        self.vis();
        self.vis();
        if self.sim() < self.chest_chance() && self.s.chests < 20 {
            self.s.chests += 1;
            let mut stamps = self.ex("chestStamp").and_then(|v| v.as_array()).cloned().unwrap_or_default();
            stamps.push(json!([self.s.stage, self.s.difficulty]));
            self.set_ex("chestStamp", serde_json::Value::Array(stamps));
        }
        if self.s.auto_chest && self.s.chests >= 5 {
            self.open_chest();
        }
        let dust_gain = js_round(
            (4.0 + self.s.stage as f64) * self.tier_dust_shard(self.s.difficulty)
                * self.frontier_fall(self.s.stage) * self.asc_reward() * self.endless_reward_mult(),
        );
        self.s.dust += dust_gain;
        self.burst(55);
        if self.s.stage == 9 && self.s.entropy_down == 0 {
            self.s.entropy_down = 1;
            self.s.max_stage = self.s.max_stage.max(10);
            self.s.map_kills = 0;
            self.s.chests += 3;
            self.s.shards += 10.0;
            self.s.dust += 500.0;
        } else if self.s.stage == 14 && self.ex_i64("throneDown") == 0 {
            self.set_ex_i64("throneDown", 1);
            self.s.max_stage = self.s.max_stage.max(15);
            self.s.map_kills = 0;
            self.s.chests += 5;
            self.s.shards += 20.0;
            self.s.dust += 1200.0;
        } else if self.s.stage == 19 && self.ex_i64("driftDown") == 0 {
            self.set_ex_i64("driftDown", 1);
            self.s.chests += 8;
            self.s.shards += 35.0;
            self.s.dust += 2500.0;
        } else if self.s.stage == 19 {
            let bs = self.boss_refarm_shards(19);
            self.s.shards += bs as f64;
        } else if self.s.stage == 14 {
            let bs = self.boss_refarm_shards(14);
            self.s.shards += bs as f64;
        } else if self.s.stage == 9 {
            let bs = self.boss_refarm_shards(9);
            self.s.shards += bs as f64;
        }
        let mend = self.party_affix().mend;
        if mend > 0.0 {
            let mh = js_round(self.s.party_max * mend / 100.0);
            if mh > 0.0 && self.s.party_hp < self.s.party_max {
                self.s.party_hp = self.s.party_max.min(self.s.party_hp + mh);
            }
        }
        if self.party_leg("eclipse_blade") {
            self.gain_ult(6.0);
        }
        if self.party_leg("black_hole_core") {
            self.gain_ult(2.0);
        }
        let boss_kill = matches!(self.s.stage, 9 | 14 | 19);
        if boss_kill {
            let last = self.ex_obj_get_i64("bossLootAt", &self.s.stage.to_string());
            if self.now_ms - last >= 600_000 {
                let (stage_key, now) = (self.s.stage.to_string(), self.now_ms);
                self.ex_obj("bossLootAt").insert(stage_key, json!(now));
                self.roll_loot_drop("boss");
                if self.s.difficulty >= 3 {
                    self.roll_loot_drop("boss");
                }
            } else if self.sim() < 0.35 {
                self.roll_loot_drop("boss");
            }
        } else if self.s.kills % 10 == 0 {
            if self.sim() < 0.3 {
                self.roll_loot_drop("elite");
            }
        } else if self.sim() < (0.05 + self.s.stage as f64 * 0.001).min(0.07) {
            self.roll_loot_drop("kill");
        }
        let mut advanced = false;
        if !self.ex_bool("endless") && self.s.stage == self.s.max_stage
            && self.s.max_stage < 19 && !Self::is_boss_stage(self.s.stage)
        {
            self.s.map_kills += 1;
            if self.s.map_kills >= Self::gate_kills(self.s.stage) {
                self.s.map_kills = 0;
                self.s.max_stage += 1;
                advanced = true;
                if self.s.party_hp > self.s.party_max * 0.5 {
                    let next = self.s.max_stage;
                    self.set_stage(next, false);
                }
            }
        }
        if let Some(next) = endless_next {
            self.s.stage = next;
            self.s.enemy_max = js_round(
                data::STAGES[next as usize].hp * self.tier_hp() * self.asc_hp()
                    * 1.06f64.powf(self.ex_i64("endlessDepth") as f64),
            );
            self.s.enemy_hp = self.s.enemy_max;
        } else if !advanced || self.s.stage != self.s.max_stage {
            self.s.enemy_hp = self.s.enemy_max;
        }
        self.sync(false);
    }

    pub fn track_comp(&mut self) {
        self.ensure_heroes();
        let fielded: Vec<i64> = self.s.formation.clone().into_iter()
            .filter(|i| self.hero_unlocked(*i)).collect();
        let key = fielded.iter()
            .map(|i| data::HEROES[*i as usize].name.split(' ').nth(1).unwrap_or(data::HEROES[*i as usize].name))
            .collect::<Vec<_>>().join(" + ");
        let dps: f64 = fielded.iter().map(|i| self.hero_dps(*i)).sum();
        let meta = self.ex_obj("meta");
        let entry = meta.entry(key).or_insert_with(|| json!({"kills": 0, "dps": 0}));
        let kills = entry.get("kills").and_then(|v| v.as_i64()).unwrap_or(0) + 1;
        let best = entry.get("dps").and_then(|v| v.as_f64()).unwrap_or(0.0).max(dps);
        entry["kills"] = json!(kills);
        entry["dps"] = json!(best);
    }

    pub fn dungeon_kill(&mut self) {
        // State-only port; reward table by dungeon reward id.
        let mut d = match self.ex("dungeon").cloned() {
            Some(d) if truthy(d.get("active")) => d,
            _ => return,
        };
        let kills_in_wave = d.get("killsInWave").and_then(|v| v.as_i64()).unwrap_or(0) + 1;
        d["killsInWave"] = json!(kills_in_wave);
        let need = d.get("need").and_then(|v| v.as_i64()).unwrap_or(0);
        if kills_in_wave < need {
            self.set_ex("dungeon", d);
            self.apply_dungeon_enemy();
            return;
        }
        let wave = d.get("curWave").and_then(|v| v.as_i64()).unwrap_or(0);
        d["wave"] = json!(wave);
        d["active"] = json!(0);
        let reward_id = d.get("reward").and_then(|v| v.as_str()).unwrap_or("").to_string();
        self.set_ex("dungeon", d);
        let rew = dungeon_reward(&reward_id);
        let mult = (1.0 + 0.4 * (wave - 1) as f64) * (1.0 + self.s.difficulty as f64 * 0.5) * self.asc_reward();
        self.grant_reward170(rew, mult, true);
        if wave >= 5 {
            let mut d = self.ex("dungeon").cloned().unwrap_or(json!({}));
            d["cleared"] = json!(1);
            self.set_ex("dungeon", d);
            let v = self.ex_obj_get_i64("cnt", "dungeonClears") + 1;
            self.ex_obj("cnt").insert("dungeonClears".into(), json!(v));
            self.grant_reward170((0.0, 800.0, 2.0, 15.0, 0.0),
                (1.0 + self.s.difficulty as f64 * 0.5) * self.asc_reward(), true);
        }
        self.sync(true);
    }
    fn apply_dungeon_enemy(&mut self) {
        let d = match self.ex("dungeon").cloned() {
            Some(d) if truthy(d.get("active")) => d,
            _ => return,
        };
        let wave = d.get("curWave").and_then(|v| v.as_i64()).unwrap_or(1);
        let mut m = 1.0 + 0.25 * (wave - 1) as f64;
        match d.get("mod").and_then(|v| v.as_str()) {
            Some("hp") => m *= 1.3,
            Some("both") => m *= 1.15,
            Some("glass") => m *= 0.8,
            _ => {}
        }
        if wave == 5 {
            m *= 3.0;
        }
        let stage = d.get("stage").and_then(|v| v.as_i64()).unwrap_or(self.s.stage);
        self.s.enemy_max = js_round(data::STAGES[stage as usize].hp * self.tier_hp() * self.asc_hp() * m);
        self.s.enemy_hp = self.s.enemy_max;
    }
    /// grantReward170(r, mult): (coins, dust, chests, shards, pp); scaled=true
    /// means caller already folded wave/tier scaling into mult per-key round.
    pub fn grant_reward170(&mut self, r: (f64, f64, f64, f64, f64), mult: f64, _scaled: bool) {
        if r.0 != 0.0 {
            self.gain_coins(js_round(r.0 * mult));
        }
        if r.1 != 0.0 {
            self.s.dust += js_round(r.1 * mult);
        }
        if r.2 != 0.0 {
            self.s.chests += js_round(r.2 * mult).max(1.0) as i64;
        }
        if r.3 != 0.0 {
            self.s.shards += js_round(r.3 * mult);
        }
        if r.4 != 0.0 {
            let pp = self.ex_i64("pp") + js_round(r.4 * mult) as i64;
            self.set_ex_i64("pp", pp);
        }
    }
    pub fn challenge_kill(&mut self, pre_stage: i64) {
        let active = self.ex("chal").and_then(|c| c.get("active")).cloned();
        let Some(mut a) = active.filter(|a| a.is_object()) else { return };
        if a.get("id").and_then(|v| v.as_str()) == Some("speed") {
            let started = a.get("startedAt").and_then(|v| v.as_i64()).unwrap_or(0);
            if self.now_ms - started > 25 * 60 * 1000 {
                self.end_challenge();
                return;
            }
            if pre_stage == 9 {
                self.complete_challenge();
                return;
            }
            let map_idx = a.get("mapIdx").and_then(|v| v.as_i64()).unwrap_or(0);
            if pre_stage != map_idx {
                return;
            }
            let kills = a.get("killsInMap").and_then(|v| v.as_i64()).unwrap_or(0) + 1;
            a["killsInMap"] = json!(kills);
            if kills >= 25 {
                a["mapIdx"] = json!(map_idx + 1);
                a["killsInMap"] = json!(0);
                self.set_chal_active(a);
                self.set_stage(map_idx + 1, true);
            } else {
                self.set_chal_active(a);
            }
            return;
        }
        let target = a.get("targetStage").and_then(|v| v.as_i64()).unwrap_or(9);
        let tier = a.get("targetTier").and_then(|v| v.as_i64()).unwrap_or(0);
        if pre_stage == target && self.s.difficulty >= tier {
            self.complete_challenge();
        }
    }
    fn set_chal_active(&mut self, a: serde_json::Value) {
        let mut chal = self.ex("chal").cloned().unwrap_or(json!({"active": null, "clears": {}}));
        chal["active"] = a;
        self.set_ex("chal", chal);
    }
    pub fn end_challenge(&mut self) {
        let mut chal = self.ex("chal").cloned().unwrap_or(json!({"active": null, "clears": {}}));
        if chal.get("active").map(|a| a.is_null()).unwrap_or(true) {
            return;
        }
        chal["active"] = json!(null);
        self.set_ex("chal", chal);
        self.recalc_gear();
        self.sync(false);
    }
    fn complete_challenge(&mut self) {
        let active = self.ex("chal").and_then(|c| c.get("active")).cloned();
        let Some(a) = active.filter(|a| a.is_object()) else { return };
        let id = a.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
        self.ensure170();
        let mut chal = self.ex("chal").cloned().unwrap_or(json!({"active": null, "clears": {}}));
        if chal.get("clears").map(|c| !c.is_object()).unwrap_or(true) {
            chal["clears"] = json!({});
        }
        let n = chal["clears"].get(&id).and_then(|v| v.as_i64()).unwrap_or(0) + 1;
        chal["clears"][&id] = json!(n);
        chal["active"] = json!(null);
        self.set_ex("chal", chal);
        let clears = self.ex_obj_get_i64("cnt", "chalClears") + 1;
        self.ex_obj("cnt").insert("chalClears".into(), json!(clears));
        self.recalc_gear();
        let pp = [3.0, 2.0, 5.0].get((n - 1) as usize).copied().unwrap_or(0.0);
        let dust = [500.0, 500.0, 1500.0].get((n - 1) as usize).copied().unwrap_or(0.0);
        self.grant_reward170((0.0, dust, 0.0, 0.0, pp), 1.0, false);
        if n == 3 {
            self.s.skin_voucher += 1;
        }
        if clears >= 12 {
            self.grant_title("Rulebreaker");
        }
        self.sync(true);
    }

    /// Effective partyHit: 3657 bench/dungeon wrapper over 1922 base.
    pub fn party_hit(&mut self, d: f64) -> f64 {
        let mut d = d;
        if self.bench_has(0) {
            d *= 1.0 - 10.0 * self.bench_factor() / 100.0;
        }
        if truthy(self.ex("dungeon").and_then(|x| x.get("active"))) {
            match self.ex("dungeon").and_then(|x| x.get("mod")).and_then(|v| v.as_str()) {
                Some("dmg") => d *= 1.3,
                Some("both") => d *= 1.15,
                Some("glass") => d *= 1.45,
                _ => {}
            }
        }
        self.party_hit_base(d)
    }
    fn party_hit_base(&mut self, d: f64) -> f64 {
        let mut d = d;
        if self.s.difficulty >= 3 && self.ptree("tormentward") {
            d *= 0.92;
        }
        // hurt-target weighted pick consumes one sim draw (visual, but sim stream)
        let weights = [60.0, 25.0, 15.0];
        let pool: Vec<(i64, f64)> = self.s.formation.clone().into_iter().enumerate()
            .filter(|(_, x)| self.hero_unlocked(*x))
            .map(|(p, x)| (x, weights[p]))
            .collect();
        let tot: f64 = pool.iter().map(|a| a.1).sum();
        let mut r = self.sim() * tot;
        for a in &pool {
            r -= a.1;
            if r <= 0.0 {
                break;
            }
        }
        if self.in_party(0) {
            let mut red = 0.75;
            let taunt = self.ex_i64("taunt");
            if taunt != 0 && self.now_ms < taunt {
                red = if self.s.formation[0] == 0 { 0.45 } else { 0.55 };
                if self.talent(0) == Some(0) {
                    red -= 0.05;
                }
            }
            d *= red;
        }
        if self.in_party(0) && self.has_hero_pass(0) {
            d *= 0.9;
        }
        let def = self.party_def();
        d *= 1.0 - (def / (def + 200.0)).min(0.5);
        if self.party_leg("orbit_shield") && self.knight_guard != 0 && d > 0.0 {
            self.knight_guard = 0;
            return 0.0;
        }
        let absorbed = self.s.shield.min(d);
        self.s.shield -= absorbed;
        d -= absorbed;
        if d > 0.0 {
            self.s.party_hp = (self.s.party_hp - d).max(0.0);
        }
        if self.s.party_hp <= 0.0 {
            self.party_wipe();
        }
        d
    }

    /// Effective partyWipe: 4573 chip over 3628 streak/pity over 1921 base.
    /// JS _wiping resets on an 800ms timer; core uses the injected clock
    /// (production-equivalent; harness timers never fire mid-scenario).
    pub fn party_wipe(&mut self) {
        let pre_stage = self.s.stage;
        self.party_wipe_base();
        if self.is_strip {
            return;
        }
        self.ensure170();
        let streak = self.ex_i64("wipeStreak") + 1;
        self.set_ex_i64("wipeStreak", streak);
        if matches!(pre_stage, 9 | 14 | 19) {
            let pity = (self.ex_obj_get_i64("bossPity", &pre_stage.to_string()) + 1).min(10);
            self.ex_obj("bossPity").insert(pre_stage.to_string(), json!(pity));
        }
        if truthy(self.ex("dungeon").and_then(|d| d.get("active"))) {
            let mut d = self.ex("dungeon").cloned().unwrap_or(json!({}));
            d["active"] = json!(0);
            self.set_ex("dungeon", d);
        }
        if truthy(self.ex("chal").and_then(|c| c.get("active"))) {
            self.end_challenge();
        }
        self.sync(false);
    }
    fn party_wipe_base(&mut self) {
        if self.is_strip || self.now_ms < self.wiping_until_ms {
            return;
        }
        self.wiping_until_ms = self.now_ms + 800;
        let wipes = self.ex_i64("wipes") + 1;
        self.set_ex_i64("wipes", wipes);
        let from = self.s.stage;
        let to = (from - 1).max(0);
        self.s.map_kills = 0;
        self.s.shield = 0.0;
        self.s.combo = 1;
        self.burst(90);
        self.s.shake = 22.0;
        self.set_stage(to, true);
        self.s.party_hp = js_round(self.s.party_max * 0.5);
        self.sync(false);
    }

    pub fn diff_unlocked(&self, d: i64) -> bool {
        // 3641 Torment wrapper over 1789 base
        if d == 3 {
            return self.ex_i64("driftDown") != 0 || self.ex_bool("driftEver");
        }
        if d <= 0 {
            return true;
        }
        if d == 1 {
            return self.s.max_stage >= 5 || self.s.entropy_down != 0 || self.s.prestige > 0;
        }
        self.s.entropy_down != 0 || self.s.prestige > 0
    }
    pub fn set_stage(&mut self, i: i64, force: bool) {
        // 3636 wrapper
        if !self.is_strip && !force {
            if truthy(self.ex("chal").and_then(|c| c.get("active"))) {
                return;
            }
            if truthy(self.ex("dungeon").and_then(|d| d.get("active"))) {
                return;
            }
        }
        self.set_stage_base(i, force);
        if !self.is_strip && matches!(i, 9 | 14 | 19) && self.s.stage == i {
            self.daily_prog("boss", 1.0);
        }
    }
    fn set_stage_base(&mut self, i: i64, force: bool) {
        if !force && i >= 10 && self.s.entropy_down == 0 {
            return;
        }
        if !force && i >= 15 && self.ex_i64("throneDown") == 0 {
            return;
        }
        if !force && i > self.s.max_stage {
            return;
        }
        self.s.stage = i;
        self.s.enemy_max = js_round(data::STAGES[i as usize].hp * self.tier_hp() * self.asc_hp());
        self.s.enemy_hp = self.s.enemy_max;
        self.knight_guard = 1;
        self.boss_start = if matches!(i, 9 | 14 | 19) { Some(self.now_ms) } else { None };
        self.grant_warded();
        self.sync(false);
    }
    pub fn set_diff(&mut self, d: i64) {
        // 3643 wrapper
        if d == 3 && !self.diff_unlocked(3) {
            return;
        }
        self.set_diff_base(d);
        if d == 3 {
            self.s.enemy_max = js_round(data::STAGES[self.s.stage as usize].hp * self.tier_hp() * self.asc_hp());
            self.s.enemy_hp = self.s.enemy_max;
            self.sync(false);
        }
    }
    fn set_diff_base(&mut self, d: i64) {
        if !self.diff_unlocked(d) {
            return;
        }
        self.s.difficulty = d;
        self.s.enemy_max = js_round(data::STAGES[self.s.stage as usize].hp * self.tier_hp() * self.asc_hp());
        self.s.enemy_hp = self.s.enemy_max;
        self.sync(false);
    }

    pub fn skill_hero(i: i64) -> i64 {
        if i < 6 { 2 } else if i < 12 { 1 } else if i < 18 { 0 } else if i < 24 { -1 } else { 3 + (i - 24) / 3 }
    }
    pub fn skill_unlocked(&mut self, i: i64) -> bool {
        let p = &self.s.paths;
        match i {
            0 => true,
            1 => p.speed >= 1,
            2 => p.pierce >= 1,
            3 => p.crit >= 2,
            4 => p.speed >= 2,
            5 => p.crit >= 3 || p.pierce >= 3 || p.speed >= 3,
            18 => p.crit >= 1,
            19 => p.pierce >= 2,
            20 => p.speed >= 3,
            21 => self.s.passives.thorns != 0,
            22 => self.s.passives.greed != 0,
            23 => self.s.passives.focus != 0,
            24..=32 => {
                let h = 3 + (i - 24) / 3;
                let t = (i - 24) % 3;
                self.in_party(h) && (t == 0 || (t == 1 && self.has_hero_pass(h))
                    || (t == 2 && self.has_hero_pass(h) && self.hero_lv(h) >= 5))
            }
            6..=11 => self.in_party(1) && (i == 6 || self.s.paths.heal >= i - 6 || self.s.paths.buff >= i - 6),
            12..=17 => self.in_party(0) && (i == 12 || self.s.paths.tank >= i - 12 || self.s.paths.void >= i - 12),
            _ => false,
        }
    }
    /// Effective cast: 3662 inSkill wrapper over 1988 base.
    pub fn cast(&mut self, i: i64, auto: bool) -> bool {
        self.in_skill = true;
        let r = self.cast_base(i, auto);
        self.in_skill = false;
        r
    }
    fn cast_base(&mut self, i: i64, auto: bool) -> bool {
        let h = Self::skill_hero(i);
        if h >= 0 && !self.in_party(h) {
            return false;
        }
        if !self.skill_unlocked(i) {
            return false;
        }
        if i < 18 && i % 6 == 5 {
            return self.ultimate(auto);
        }
        if self.now_ms < self.skill_cd.get(&i.to_string()).copied().unwrap_or(0) {
            return false;
        }
        if auto {
            self.auto_casts += 1;
            *self.auto_by_skill.entry(i).or_insert(0) += 1;
        }
        let cdt = 2500 + (i % 6) * 700;
        self.skill_cd.insert(i.to_string(), self.now_ms + cdt);
        self.skill_cd.insert(format!("{i}_t"), cdt);
        if i >= 24 {
            let hero = 3 + (i - 24) / 3;
            let base = self.hero_dps(hero) + self.s.equip_power * 0.2;
            let aoe = (if self.has_hero_pass(3) { 1.4 } else { 1.0 })
                * (if self.talent(3) == Some(0) { 1.2 } else { 1.0 });
            let low = 1.0 - self.s.party_hp / self.s.party_max;
            match i {
                24 => {
                    self.damage(base * 1.6 * aoe, false, None);
                    self.damage(base * 0.7 * aoe, false, None);
                }
                25 => {
                    self.damage(base * 1.1 * aoe, false, None);
                    let push = if self.talent(3) == Some(1) { 110.0 } else { 70.0 };
                    self.s.enemy_x = (self.s.enemy_x + push).min(1180.0);
                    self.gain_ult(4.0);
                }
                26 => {
                    self.damage(base * 3.2 * aoe, true, None);
                    self.burst(70);
                }
                27 => {
                    let hits = (if self.has_hero_pass(4) { 4 } else { 3 })
                        + if self.talent(4) == Some(0) { 1 } else { 0 };
                    for k in 0..hits {
                        let mult = [1.0, 0.65, 0.4, 0.3][k as usize];
                        self.damage(base * mult, k == 0, None);
                    }
                }
                28 => {
                    self.damage(base * 0.9, false, None);
                    self.s.combo = (self.s.combo + 1).min(9);
                    self.gain_ult(3.0);
                }
                29 => {
                    for k in 0..5 {
                        self.damage(base * 0.45, k == 4, None);
                    }
                }
                30 => {
                    let cost = js_round((if self.has_hero_pass(5) { 30.0 } else { 60.0 })
                        * if self.talent(5) == Some(1) { 0.5 } else { 1.0 });
                    self.s.party_hp = (self.s.party_hp - cost).max(80.0);
                    self.damage(base * 2.0 + low * 120.0, low > 0.5, None);
                }
                31 => {
                    self.damage(base * (1.4 + low * 1.6), low > 0.4, None);
                }
                32 => {
                    let cost = js_round((if self.has_hero_pass(5) { 45.0 } else { 90.0 })
                        * if self.talent(5) == Some(1) { 0.5 } else { 1.0 });
                    self.s.party_hp = (self.s.party_hp - cost).max(80.0);
                    self.damage(base * 2.6, true, None);
                    self.s.party_hp = self.s.party_max.min(self.s.party_hp + base * 0.9);
                }
                _ => {}
            }
            self.sync(false);
            return true;
        }
        let mut dmg = 45.0 + i as f64 * 7.0 + self.s.equip_power * 0.5;
        if self.in_party(3) && self.leg_equipped(3, "galaxy_orb") {
            dmg *= 1.25;
        }
        self.vis();
        self.vis();
        let crit = self.sim() < self.crit_chance() / 100.0;
        self.damage(dmg, crit, None);
        if (6..12).contains(&i) {
            self.s.party_hp = self.s.party_max.min(self.s.party_hp + 55.0);
        }
        if i == 7 {
            self.s.shield = (self.s.shield + 150.0).min(300.0);
        }
        if (12..18).contains(&i) {
            self.set_ex_i64("taunt", self.now_ms + 12000);
        }
        self.sync(false);
        true
    }
    pub fn ultimate(&mut self, _auto: bool) -> bool {
        if self.ult_cd_left() > 0 {
            return false;
        }
        if self.s.ult < 50.0 {
            return false;
        }
        let charge = self.s.ult;
        let mult = 1.0 + (charge - 50.0) / 50.0 * 0.8;
        self.s.ult = 0.0;
        self.s.ult_cd_until = self.now_ms + ULT_CD_MS;
        self.s.ult_fx = 95.0;
        self.s.shake = 18.0;
        self.no_ult_gain = true;
        self.damage((420.0 + self.s.stage as f64 * 45.0) * mult, true, None);
        self.no_ult_gain = false;
        self.sync(false);
        true
    }
    pub fn auto_skill_wanted(&mut self, i: i64) -> bool {
        if self.s.auto_skills.get(&i.to_string()) == Some(&json!(false)) {
            return false;
        }
        if !self.skill_unlocked(i) || self.now_ms < self.skill_cd.get(&i.to_string()).copied().unwrap_or(0) {
            return false;
        }
        let h = Self::skill_hero(i);
        if h >= 0 && !self.in_party(h) {
            return false;
        }
        let hp_frac = self.s.party_hp / self.s.party_max;
        let boss = matches!(self.s.stage, 9 | 14 | 19);
        if i < 18 && i % 6 == 5 {
            return false;
        }
        if (6..12).contains(&i) {
            if i == 7 {
                return hp_frac < 0.75 && self.s.shield < 80.0;
            }
            return hp_frac < 0.85;
        }
        if (12..18).contains(&i) {
            let taunt = self.ex_i64("taunt");
            return taunt == 0 || self.now_ms > taunt - 1500;
        }
        if i == 30 {
            return self.s.party_hp > 260.0;
        }
        if i == 32 {
            return self.s.party_hp > 320.0;
        }
        if i == 31 {
            return hp_frac < 0.85 || boss;
        }
        let est = if i >= 24 {
            (self.hero_dps(3 + (i - 24) / 3) + self.s.equip_power * 0.2) * 1.6
        } else {
            45.0 + i as f64 * 7.0 + self.s.equip_power * 0.5
        };
        if !boss && self.s.enemy_hp < est * 0.35 && self.s.enemy_x <= 880.0 {
            return false;
        }
        true
    }
    pub fn auto_tick(&mut self) {
        if self.is_strip || self.ex_bool("paused") || !self.s.auto_combat {
            return;
        }
        let now = self.now_ms;
        if now < self.auto_next {
            return;
        }
        let phase = self.boss_phase();
        let hp_frac = self.s.party_hp / self.s.party_max;
        if self.ult_cd_left() <= 0
            && (self.s.ult >= 100.0 || (self.s.ult >= 75.0 && (phase == 2 || hp_frac < 0.30)))
            && self.ultimate(true)
        {
            self.auto_next = now + 900;
            return;
        }
        for i in [7, 6, 8, 9, 10, 12, 13, 14, 15, 16, 0, 1, 2, 3, 4, 18, 19, 20, 21, 22, 23,
                  24, 25, 26, 27, 28, 29, 30, 31, 32] {
            if self.auto_skill_wanted(i) && self.cast(i, true) {
                self.auto_next = now + 600 + (self.sim() * 300.0) as i64;
                self.auto_last_cast = now;
                return;
            }
        }
    }

    /// openChest4733 (stamped chests; 3664 wrapper is dead).
    pub fn open_chest(&mut self) {
        if self.is_strip {
            return;
        }
        if self.s.chests < 1 {
            return;
        }
        self.s.chests -= 1;
        self.quest_day();
        self.s.quests.chests += 1;
        let mut stamps = self.ex("chestStamp").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        let (st, tr) = if !stamps.is_empty() {
            let first = stamps.remove(0);
            self.set_ex("chestStamp", serde_json::Value::Array(stamps));
            (
                first.get(0).and_then(|v| v.as_i64()).unwrap_or(self.s.stage),
                first.get(1).and_then(|v| v.as_i64()).unwrap_or(0),
            )
        } else {
            (self.s.stage, 0)
        };
        let gain = js_round((10.0 + st as f64 * 2.0 + self.sim() * 10.0) * self.tier_dust_shard(tr));
        let lucky = self.party_affix().lucky;
        let cg = js_round(
            (8.0 + self.sim() * 12.0) * 1.16f64.powf(st as f64)
                * self.gold_mult() * self.prestige_mult() * (1.0 + lucky / 100.0),
        );
        self.s.dust += gain;
        self.gain_coins(cg);
        let inst = self.roll_loot_drop("chest");
        let bonus = match inst.as_ref().map(|i| i.rar.as_str()) {
            Some("Rare") => 1.0,
            Some("Epic") => 2.0,
            Some("Legendary") => 5.0,
            _ => 0.0,
        };
        self.s.shards += bonus;
        if self.sim() < 0.15 {
            self.s.shards += 1.0;
        }
        self.daily_prog("chests", 1.0);
        self.sync(false);
    }

    /// prestigeGate: (stage, tier, pp, depth, target)
    pub fn prestige_gate(&self) -> (i64, i64, i64, i64, i64) {
        const LADDER: [(i64, i64, i64); 6] = [(9, 0, 6), (14, 0, 9), (19, 0, 14), (14, 2, 16), (19, 2, 24), (19, 3, 36)];
        let p = self.s.prestige;
        if p < 6 {
            let g = LADDER[p as usize];
            (g.0, g.1, g.2, 0, p + 1)
        } else {
            (19, 3, 36 + 6 * (p - 5), 10 * (p - 5), p + 1)
        }
    }
    pub fn prestige_gate_met(&self) -> bool {
        let g = self.prestige_gate();
        self.ex_bool("prestigeFresh") && self.ex_i64("endlessBest") >= g.3
    }
    pub fn prestige_start_stage(&self) -> i64 {
        let g = self.prestige_gate();
        (g.0 - 5 + if self.ptree("start") { 2 } else { 0 }).min(g.0 - 1).max(0)
    }
    /// prestige4653 ladder (1872/3734 dead).
    pub fn prestige(&mut self) {
        self.ensure170();
        let g = self.prestige_gate();
        let start = self.prestige_start_stage();
        if !self.prestige_gate_met() {
            return;
        }
        let keep_coins = if self.ptree("vault") {
            (self.s.coins * 0.10).floor().min(50000.0)
        } else {
            0.0
        };
        if !self.confirm_yes {
            return;
        }
        self.s.prestige = g.4;
        let pp = self.ex_i64("pp") + g.2;
        self.set_ex_i64("pp", pp);
        self.set_ex_i64("lastPrestigeGain", g.2);
        self.set_ex_i64("prestigeFresh", 0);
        self.s.stage = start;
        self.s.max_stage = start;
        self.s.map_kills = 0;
        self.s.level = 1;
        self.s.xp = 0.0;
        self.s.xp_next = 60.0;
        self.s.coins = 120.0 + keep_coins;
        self.s.entropy_down = if start >= 10 { 1 } else { 0 };
        self.set_ex_i64("throneDown", if start >= 15 { 1 } else { 0 });
        self.set_ex_i64("driftDown", 0);
        self.set_ex_i64("endless", 0);
        self.set_ex_i64("endlessDepth", 0);
        self.s.shield = 0.0;
        self.set_ex("bossPity", json!({}));
        self.set_ex_i64("wipeStreak", 0);
        self.set_ex_i64("lastProgressAt", self.now_ms);
        if truthy(self.ex("chal").and_then(|c| c.get("active"))) {
            let mut chal = self.ex("chal").cloned().unwrap_or(json!({}));
            chal["active"] = json!(null);
            self.set_ex("chal", chal);
        }
        if truthy(self.ex("dungeon").and_then(|d| d.get("active"))) {
            let mut d = self.ex("dungeon").cloned().unwrap_or(json!({}));
            d["active"] = json!(0);
            self.set_ex("dungeon", d);
        }
        if !self.diff_unlocked(self.s.difficulty) {
            self.s.difficulty = 0;
        }
        self.recalc_gear();
        self.s.party_hp = self.s.party_max;
        self.s.enemy_max = js_round(data::STAGES[start as usize].hp * self.tier_hp() * self.asc_hp());
        self.s.enemy_hp = self.s.enemy_max;
        self.boss_start = None;
        self.sync(true);
    }

    pub fn offline_gains(&self, away_sec: f64) -> (f64, f64, i64, f64) {
        let h = (away_sec / 3600.0).min(168.0);
        let eff_h = if h <= 12.0 {
            h
        } else {
            12.0 + (h.min(48.0) - 12.0) * 0.25 + (h - 48.0).max(0.0) * 0.05
        };
        let rate = (120.0 + self.s.stage as f64 * 45.0)
            * self.gold_mult() * self.prestige_mult() * (1.0 + self.offline_bonus());
        let coins = js_round(rate * eff_h).min(12000.0);
        (
            coins,
            js_round(coins * 0.6),
            (eff_h / 4.0).floor().min(2.0) as i64,
            js_round(eff_h * (120.0 + self.s.stage as f64 * 40.0)),
        )
    }
    /// Effective grantOffline: 4579 digest over 3781 rested over 1796 base.
    pub fn grant_offline(&mut self, away_sec: f64) -> Option<(f64, f64, i64, f64)> {
        if self.is_strip || away_sec <= 300.0 {
            return None;
        }
        let g = self.offline_gains(away_sec);
        self.gain_coins(g.0);
        self.s.dust += g.1;
        self.s.chests += g.2;
        self.s.xp += g.3;
        while self.s.xp >= self.s.xp_next {
            self.s.xp -= self.s.xp_next;
            self.s.level += 1;
            self.s.xp_next = js_round(self.s.xp_next * 1.55);
            self.s.mastery += 1;
        }
        self.ensure_heroes();
        for i in 0..6 {
            if !self.in_party(i) {
                continue;
            }
            let key = i.to_string();
            let mut hero_xp = self.s.hero_xp.get(&key).copied().unwrap_or(0) as f64 + js_round(g.3 / 2.0);
            let mut need = self.hero_xp_need(i);
            while hero_xp >= need {
                hero_xp -= need;
                let lv = self.hero_lv(i) + 1;
                self.s.hero_lv.insert(key.clone(), lv);
                need = self.hero_xp_need(i);
            }
            self.s.hero_xp.insert(key, hero_xp as i64);
        }
        self.sync(true);
        if away_sec >= 3.0 * 86400.0 {
            self.set_ex_i64("restedUntil", self.now_ms + 30 * 60 * 1000);
            self.sync(false);
        }
        Some(g)
    }
}

fn dungeon_reward(id: &str) -> (f64, f64, f64, f64, f64) {
    // DUNG_REWARDS fallback (first entry) when id unknown; exact table in JS.
    match id {
        "dust" => (0.0, 600.0, 0.0, 0.0, 0.0),
        "shards" => (0.0, 0.0, 0.0, 12.0, 0.0),
        "chest" => (0.0, 0.0, 2.0, 0.0, 0.0),
        _ => (1500.0, 0.0, 0.0, 0.0, 0.0), // coins + fallback DUNG_REWARDS[0]
    }
}
