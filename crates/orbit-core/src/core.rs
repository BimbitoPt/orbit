//! Core struct: owns State + every sim global that lived outside `S` in JS
//! (skillCd, ult/lifesteal buckets, bossStart, knightGuard, benchChain,
//! auto scheduler, cube/forge selections, coin events) + injected clock.
//! P1 batch 2 (0.26.6): loot pipeline + combat intents replaying the golden
//! traces. JS sim still authoritative behind flag fallback; no balance change.
//!
//! Effective chains only (dead definitions skipped):
//! damage=3648 wrapper over 1941, kill=4643 over 3608 over 1942,
//! partyHit=3657 over 1922, partyWipe=4573 over 3628 over 1921,
//! setStage/setDiff 3636/3643 wrappers, cast 3662 over 1988,
//! openChest=4733 (3664 wrapper dead), prestige=4653 ladder (1872/3734 dead),
//! grantInst=4567 over 3680 over 1014, grantOffline=4579 over 3781 over 1796,
//! checkAch 3718 over 1763, sync light/full 4848 over 3787 over 1844,
//! partyAffix/hasteMult memo wrappers 4825/4830 are value-identical (skipped).

use crate::canon::{js_number, js_round};
use crate::rng::{Mulberry32, RngStreams};
use crate::state::State;
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq)]
pub struct ForgeChoice {
    pub base: String,
    pub rar: String,
    pub pre: Option<(String, i64)>,
    pub suf: Option<(String, i64)>,
}

#[derive(Debug, Clone)]
pub struct Core {
    pub s: State,
    pub rng: RngStreams,
    /// Injected clock, ms since epoch (JS Date.now()).
    pub now_ms: i64,
    /// Local offset for weekKey() (JS local date); 0 = UTC.
    pub tz_offset_min: i64,
    pub is_strip: bool,
    /// confirmSpend() answer (harness: window.confirm = () => true).
    pub confirm_yes: bool,
    // --- globals outside S ---
    pub skill_cd: BTreeMap<String, i64>,
    pub ult_gain_win: i64,
    pub ult_gain_amt: f64,
    pub no_ult_gain: bool,
    pub ls_win: i64,
    pub ls_amt: f64,
    pub auto_next: i64,
    pub auto_last_cast: i64,
    pub auto_casts: i64,
    pub auto_by_skill: BTreeMap<i64, i64>,
    pub boss_start: Option<i64>,
    pub boss_phase_seen: i64,
    pub knight_guard: i64,
    pub bench_chain: bool,
    pub in_skill: bool,
    pub wiping_until_ms: i64,
    pub coin_events: Vec<(i64, f64)>,
    pub coin_session_start: i64,
    // --- host loop (batch 3): draw() frame sim globals ---
    pub attack_t: [f64; 6],
    pub enemy_t: f64,
    pub regen_t: f64,
    pub frame: i64,
    pub shot_n: [i64; 6],
    pub projectiles: Vec<crate::host::Projectile>,
    pub tick_acc_units: i64,
    pub frame_ms_acc: i64,
    pub pending_reroll: Option<crate::intents::PendingReroll>,
    pub auto_preview: Option<crate::intents::AutoPreview>,
    pub cube_sel: Vec<i64>,
    pub cube_mode: String,
    pub forge_choices: Option<Vec<ForgeChoice>>,
    pub forge_cls: Option<i64>,
    /// log()/toast() lines for the host UI (JS DOM log capped at 60).
    pub events: Vec<String>,
}

impl Core {
    pub fn new(s: State, seed: u32, now_ms: i64) -> Self {
        Self {
            s,
            rng: RngStreams::seeded(seed),
            now_ms,
            tz_offset_min: 0,
            is_strip: false,
            confirm_yes: true,
            skill_cd: BTreeMap::new(),
            ult_gain_win: 0,
            ult_gain_amt: 0.0,
            no_ult_gain: false,
            ls_win: 0,
            ls_amt: 0.0,
            auto_next: 0,
            auto_last_cast: 0,
            auto_casts: 0,
            auto_by_skill: BTreeMap::new(),
            boss_start: None,
            boss_phase_seen: 0,
            knight_guard: 0,
            bench_chain: false,
            in_skill: false,
            wiping_until_ms: 0,
            coin_events: Vec::new(),
            coin_session_start: now_ms,
            attack_t: [-38.0, -19.0, 0.0, -47.0, -28.0, -9.0], // JS 1646
            enemy_t: 0.0,
            regen_t: 0.0,
            frame: 0,
            shot_n: [0; 6],
            projectiles: Vec::new(),
            tick_acc_units: 0,
            frame_ms_acc: 0,
            pending_reroll: None,
            auto_preview: None,
            cube_sel: Vec::new(),
            cube_mode: "fuse".into(),
            forge_choices: None,
            forge_cls: None,
            events: Vec::new(),
        }
    }
    pub fn fresh(seed: u32, now_ms: i64) -> Self {
        Self::new(State::fresh(), seed, now_ms)
    }
    pub fn seed_rng(&mut self, seed: u32) {
        self.rng.reseed(seed);
    }
    pub fn sim(&mut self) -> f64 {
        self.rng.sim.next_f64()
    }
    pub fn vis(&mut self) -> f64 {
        self.rng.vis.next_f64()
    }
    pub fn log(&mut self, m: String) {
        self.events.push(m);
        if self.events.len() > 120 {
            self.events.drain(..60);
        }
    }
    /// burst(): visual particles only — draws vis stream, never sim.
    pub fn burst(&mut self, n: i64) {
        let density = self
            .s
            .settings
            .extras
            .get("particleDensity")
            .and_then(|v| v.as_str())
            .unwrap_or("medium");
        let k = match density {
            "low" => 0.4,
            "high" => 1.6,
            _ => 1.0,
        };
        let count = ((n as f64 * k).round() as i64).max(1);
        for _ in 0..count {
            self.vis();
            self.vis();
            self.vis();
        }
    }

    // ---------- extras (lazy S fields) ----------
    pub fn ex(&self, key: &str) -> Option<&Value> {
        self.s.extras.get(key)
    }
    pub fn ex_i64(&self, key: &str) -> i64 {
        match self.ex(key) {
            Some(Value::Number(n)) => n.as_i64().unwrap_or_else(|| js_round(n.as_f64().unwrap_or(0.0)) as i64),
            Some(Value::Bool(b)) => *b as i64,
            _ => 0,
        }
    }
    pub fn ex_f64(&self, key: &str) -> f64 {
        match self.ex(key) {
            Some(Value::Number(n)) => n.as_f64().unwrap_or(0.0),
            Some(Value::Bool(b)) => *b as i64 as f64,
            _ => 0.0,
        }
    }
    pub fn ex_bool(&self, key: &str) -> bool {
        truthy(self.ex(key))
    }
    pub fn set_ex(&mut self, key: &str, v: Value) {
        self.s.extras.insert(key.into(), v);
    }
    pub fn set_ex_i64(&mut self, key: &str, v: i64) {
        self.set_ex(key, json!(v));
    }
    pub fn set_ex_f64(&mut self, key: &str, v: f64) {
        self.set_ex(key, json!(v));
    }
    pub fn del_ex(&mut self, key: &str) {
        self.s.extras.remove(key);
    }
    /// Ensure extras[key] is an object; return it mutably.
    pub fn ex_obj(&mut self, key: &str) -> &mut Map<String, Value> {
        let e = self.s.extras.entry(key.into()).or_insert_with(|| json!({}));
        if !e.is_object() {
            *e = json!({});
        }
        e.as_object_mut().unwrap()
    }
    pub fn ex_obj_get_i64(&self, key: &str, sub: &str) -> i64 {
        self.ex(key)
            .and_then(|v| v.get(sub))
            .map(|v| v.as_i64().unwrap_or_else(|| js_round(v.as_f64().unwrap_or(0.0)) as i64))
            .unwrap_or(0)
    }
    pub fn ex_obj_bool(&self, key: &str, sub: &str) -> bool {
        truthy(self.ex(key).and_then(|v| v.get(sub)))
    }
    pub fn ptree(&self, node: &str) -> bool {
        self.ex_obj_bool("ptree", node)
    }

    // ---------- dates (injected clock) ----------
    pub fn day_key(&self) -> String {
        // dayKey170/questDay: new Date(now).toISOString().slice(0,10) (UTC)
        let (y, m, d) = civil_from_days(self.now_ms.div_euclid(86_400_000));
        format!("{y:04}-{m:02}-{d:02}")
    }
    pub fn week_key(&self) -> String {
        // weekKey(): local date; o=Jan1; ceil(((d-o)/864e5 + o.getDay()+1)/7)
        let local = self.now_ms + self.tz_offset_min * 60_000;
        let days = local.div_euclid(86_400_000);
        let (y, _, _) = civil_from_days(days);
        let jan1 = days_from_civil(y, 1, 1);
        // JS getDay: 0=Sunday. 1970-01-01 was Thursday (4).
        let jan1_dow = (jan1 + 4).rem_euclid(7);
        // (d - o) in ms includes time-of-day; ceil of fractional weeks.
        let diff_ms = local - jan1 * 86_400_000;
        let num = diff_ms as f64 / 86_400_000.0 + jan1_dow as f64 + 1.0;
        let week = (num / 7.0).ceil() as i64;
        format!("{y}-W{week}")
    }
    pub fn week_num(&self) -> i64 {
        self.week_key().split('W').nth(1).and_then(|w| w.parse().ok()).unwrap_or(0)
    }
    pub fn weekly_boss_stage(&self) -> i64 {
        // weeklyBossStage170 (3748 override of the 2776 definition)
        let mut rot = vec![9, 14];
        if self.ex_i64("driftDown") != 0 {
            rot.push(19);
        }
        rot[(self.week_num().rem_euclid(rot.len() as i64)) as usize]
    }

    // ---------- sync (4848 light/full over 3787 over 1844) ----------
    /// Light sync: recalcGear + syncFast (visual/save only in JS).
    pub fn sync_light(&mut self) {
        self.recalc_gear();
    }
    /// Full sync: ensure170 + recalcGear + checkAch (renders/save are host).
    pub fn sync_full(&mut self) {
        self.ensure170();
        self.recalc_gear();
        self.check_ach();
    }
    pub fn sync(&mut self, force: bool) {
        if force || self.is_strip {
            self.sync_full();
        } else {
            self.sync_light();
        }
    }

    // ---------- coins ----------
    pub fn track_coins(&mut self, n: f64) {
        if n > 0.0 {
            self.coin_events.push((self.now_ms, n));
            if self.coin_events.len() > 512 {
                let now = self.now_ms;
                self.coin_events.retain(|e| now - e.0 < 60_000);
            }
            let earned = self.ex_f64("coinsEarned") + n;
            self.set_ex_f64("coinsEarned", earned);
        }
    }
    pub fn gain_coins(&mut self, n: f64) {
        // 3663 wrapper over 1772
        self.s.coins += n;
        self.track_coins(n);
        if n > 0.0 {
            self.daily_prog("coins", n);
        }
    }

    // ---------- ensure170 / dailies / tier rewards / achievements ----------
    pub fn ensure170(&mut self) {
        if self.ex("tierClear").map(|v| !v.is_object()).unwrap_or(true) {
            self.set_ex("tierClear", json!({}));
        }
        if self.ex("pp").is_none() {
            self.set_ex_i64("pp", 0);
        }
        if self.ex("ptree").map(|v| !v.is_object()).unwrap_or(true) {
            self.set_ex("ptree", json!({}));
        }
        if self.ex("titles").map(|v| !v.is_array()).unwrap_or(true) {
            self.set_ex("titles", json!([]));
        }
        {
            let cnt = self.ex_obj("cnt");
            for k in ["forge", "reroll", "temper", "salvage", "legFound", "dailyClaimed",
                      "weeklyClaimed", "dungeonClears", "chalClears"] {
                cnt.entry(k.to_string()).or_insert(json!(0));
            }
        }
        if self.ex("codex").map(|v| !v.is_object()).unwrap_or(true) {
            self.set_ex("codex", json!({}));
        }
        let bases: Vec<String> = self.inst_bases();
        {
            let codex = self.ex_obj("codex");
            for b in bases {
                codex.insert(b, json!(1));
            }
        }
        if self.ex("pets").map(|v| !v.is_object()).unwrap_or(true) {
            self.set_ex("pets", json!({}));
        }
        if self.s.pet != 0 {
            self.ex_obj("pets").insert("satellite".into(), json!(1));
        }
        {
            let pk = self.ex_obj("petKills");
            for k in ["gremlin", "wisp", "golem"] {
                pk.entry(k.to_string()).or_insert(json!(0));
            }
        }
        if self.ex("bossPity").map(|v| !v.is_object()).unwrap_or(true) {
            self.set_ex("bossPity", json!({}));
        }
        if self.ex("wipeStreak").is_none() {
            self.set_ex_i64("wipeStreak", 0);
        }
        if self.ex_i64("lastProgressAt") == 0 {
            self.set_ex_i64("lastProgressAt", self.now_ms);
        }
        for k in ["achClaimed", "achUnlocked", "compMilestones"] {
            if self.ex(k).map(|v| !v.is_object()).unwrap_or(true) {
                self.set_ex(k, json!({}));
            }
        }
        if self.ex("chal").map(|v| !v.is_object()).unwrap_or(true) {
            self.set_ex("chal", json!({"active": null, "clears": {}}));
        }
        if self.ex("restedTokens").is_none() {
            self.set_ex_i64("restedTokens", 0);
        }
        if self.ex("daysPlayed").is_none() {
            self.set_ex_i64("daysPlayed", 0);
        }
        if self.ex_i64("driftDown") != 0 {
            self.set_ex_i64("driftEver", 1);
        }
        if !self.is_strip && !self.ex_bool("tierRetro170") {
            self.set_ex_i64("tierRetro170", 1);
            let mut retro = Vec::new();
            for (down, st) in [(self.s.entropy_down, 9), (self.ex_i64("throneDown"), 14),
                               (self.ex_i64("driftDown"), 19)] {
                if down != 0 && !self.ex_obj_bool("tierClear", &format!("0_{st}")) {
                    self.ex_obj("tierClear").insert(format!("0_{st}"), json!(1));
                    retro.push(st);
                }
            }
            for st in retro {
                self.grant_tier_reward(0, st, true);
            }
        }
        self.daily_rollover();
        self.weekly_rollover();
        self.dungeon_rollover();
    }

    pub fn daily_rollover(&mut self) {
        let today = self.day_key();
        let cur_day = self.ex("daily").and_then(|d| d.get("day")).and_then(|v| v.as_str()).map(|s| s.to_string());
        if cur_day.as_deref() == Some(today.as_str()) {
            return;
        }
        if let Some(day) = &cur_day {
            if !day.is_empty() {
                let (chosen_len, missed) = {
                    let d = self.ex("daily").cloned().unwrap_or(json!({}));
                    let chosen = d.get("chosen").and_then(|v| v.as_array()).cloned().unwrap_or_default();
                    let claimed = d.get("claimed").cloned().unwrap_or(json!({}));
                    let missed = chosen.iter()
                        .filter(|id| !truthy(id.as_str().and_then(|s| claimed.get(s))))
                        .count() as i64;
                    (chosen.len(), missed)
                };
                let missed = if chosen_len == 0 { 1 } else { missed };
                let banked = missed.min(3 - self.ex_i64("restedTokens"));
                if banked > 0 {
                    let t = self.ex_i64("restedTokens") + banked;
                    self.set_ex_i64("restedTokens", t);
                }
            }
        }
        if self.ex("lastDaySeen").and_then(|v| v.as_str()) != Some(today.as_str()) {
            let dp = self.ex_i64("daysPlayed") + 1;
            self.set_ex_i64("daysPlayed", dp);
            self.set_ex("lastDaySeen", json!(today));
        }
        let mut pool: Vec<&str> = DAILY_POOL.iter().map(|x| x.0)
            .filter(|id| *id != "tierkill" || self.diff_unlocked(1))
            .collect();
        let mut rng = Mulberry32::new(hash_seed(&format!("daily{today}")));
        for i in (1..pool.len()).rev() {
            let j = (rng.next_f64() * (i as f64 + 1.0)).floor() as usize;
            pool.swap(i, j);
        }
        let offered: Vec<&str> = pool.into_iter().take(5).collect();
        self.set_ex("daily", json!({"day": today, "offered": offered, "chosen": [],
            "prog": {}, "claimed": {}, "points": 0, "pointClaimed": {}}));
    }

    pub fn weekly_rollover(&mut self) {
        let wk = self.week_key();
        let cur = self.ex("weekly170").cloned();
        match cur {
            None | Some(Value::Null) => {
                self.set_ex("weekly170", json!({"week": wk, "attempts": 1, "pts": 0, "ptsClaimed": ""}));
            }
            Some(w) => {
                if w.get("week").and_then(|v| v.as_str()) == Some(wk.as_str()) {
                    return;
                }
                let prev_num: i64 = w.get("week").and_then(|v| v.as_str())
                    .and_then(|s| s.split('W').nth(1)).and_then(|s| s.parse().ok()).unwrap_or(0);
                let elapsed = (self.week_num() - prev_num).max(1);
                let attempts = (w.get("attempts").and_then(|v| v.as_i64()).unwrap_or(0) + elapsed).min(3);
                let mut w = w;
                w["attempts"] = json!(attempts);
                w["week"] = json!(wk);
                w["pts"] = json!(0);
                self.set_ex("weekly170", w);
            }
        }
    }

    pub fn dungeon_rollover(&mut self) {
        let reset_at = self.ex("dungeon").and_then(|d| d.get("resetAt")).and_then(|v| v.as_i64());
        let active = truthy(self.ex("dungeon").and_then(|d| d.get("active")));
        if reset_at.is_none() || (self.now_ms > reset_at.unwrap() && !active) {
            self.set_ex("dungeon", json!({"resetAt": self.now_ms + 48 * 3600 * 1000,
                "cleared": 0, "wave": 0, "active": 0, "claimedNodes": {},
                "seed": self.now_ms.div_euclid(1000)}));
        }
    }

    pub fn daily_prog(&mut self, id: &str, n: f64) {
        if self.is_strip {
            return;
        }
        self.ensure170();
        let mut d = match self.ex("daily").cloned() {
            Some(d) if d.is_object() => d,
            _ => return,
        };
        let chosen = d.get("chosen").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        if !chosen.iter().any(|c| c.as_str() == Some(id)) {
            return;
        }
        if truthy(d.get("claimed").and_then(|c| c.get(id))) {
            return;
        }
        let cur = d.get("prog").and_then(|p| p.get(id)).and_then(|v| v.as_f64()).unwrap_or(0.0);
        if d.get("prog").map(|p| !p.is_object()).unwrap_or(true) {
            d["prog"] = json!({});
        }
        d["prog"][id] = json!(cur + n);
        self.set_ex("daily", d);
    }

    pub fn grant_title(&mut self, t: &str) {
        self.ensure170();
        let mut titles = self.ex("titles").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        if !titles.iter().any(|x| x.as_str() == Some(t)) {
            titles.push(json!(t));
            self.set_ex("titles", Value::Array(titles));
            if !self.ex_bool("title") {
                self.set_ex("title", json!(t));
            }
            self.log(format!("👑 Title earned: {t}"));
        }
    }

    pub fn grant_tier_reward(&mut self, d: i64, st: i64, _retro: bool) {
        let act = if st == 9 { 1 } else if st == 14 { 2 } else { 3 };
        self.s.chests += 1 + d;
        self.s.shards += (5 * (d + 1) * act) as f64;
        self.s.dust += (300 * (d + 1) * act) as f64;
        if d >= 2 {
            let pp = self.ex_i64("pp") + 2;
            self.set_ex_i64("pp", pp);
        }
        if d == 3 && st == 19 {
            self.grant_title("Torment Anchor");
            self.s.skin_voucher += 1;
        }
    }

    pub fn quest_day(&mut self) {
        // questDay(): reset counters on UTC day change (claimed kept in extras)
        let today = self.day_key();
        if self.s.quests.day != today {
            self.s.quests.day = today;
            self.s.quests.kills = 0;
            self.s.quests.chests = 0;
            self.s.quests.extras.insert("claimed".into(), json!({}));
        }
    }

    pub fn check_ach(&mut self) {
        // 3718 wrapper over 1763 base
        let conds: [(&str, bool); 9] = [
            ("first", self.s.kills >= 1),
            ("k100", self.s.kills >= 100),
            ("k1000", self.s.kills >= 1000),
            ("lv10", self.s.level >= 10),
            ("slot2", self.s.runes.slot2 != 0),
            ("rich", self.s.coins >= 5000.0),
            ("pet", self.s.pet != 0),
            ("map5", self.s.max_stage >= 4),
            ("cube5", self.s.cube_lv >= 5),
        ];
        for (id, met) in conds {
            if met && !truthy(self.s.ach.get(id)) {
                self.s.ach.insert(id.into(), json!(1));
                self.s.chests += 1;
                self.log(format!("Achievement unlocked: {id}"));
            }
        }
        self.ensure170();
        for (id, _name, prog, target) in self.ach_prog170() {
            if prog >= target
                && !self.ex_obj_bool("achUnlocked", id)
                && !self.ex_obj_bool("achClaimed", id)
            {
                self.ex_obj("achUnlocked").insert(id.into(), json!(1));
            }
        }
    }

    pub fn ach_prog170(&mut self) -> Vec<(&'static str, &'static str, f64, f64)> {
        let tier_boss = |c: &Core, d: i64| [9, 14, 19].iter().any(|st| c.ex_obj_bool("tierClear", &format!("{d}_{st}")));
        let cnt = |c: &Core, k: &str| c.ex_obj_get_i64("cnt", k) as f64;
        let codex = self.ex("codex").and_then(|v| v.as_object()).map(|o| o.len()).unwrap_or(0) as f64;
        let codex_total = crate::data::ITEMS.iter().filter(|i| i.power > 0.0).count() as f64;
        let collection = (0..6).filter(|i| self.hero_unlocked(*i)).count() as f64;
        let full_set = if self.active_sets().iter().any(|x| x.1 >= 3) { 1.0 } else { 0.0 };
        let pets = PETS170.iter().filter(|p| self.ex_obj_bool("pets", p.0)).count() as f64;
        let completion = self.completion_pct();
        vec![
            ("map15", "Map 15 reached", (self.s.max_stage + 1).min(15) as f64, 15.0),
            ("map20", "First Drift anchored", if self.ex_i64("driftDown") != 0 || self.ex_bool("driftEver") { 1.0 } else { 0.0 }, 1.0),
            ("prestige1", "Prestige I", self.s.prestige.min(1) as f64, 1.0),
            ("prestige3", "Prestige III", self.s.prestige.min(3) as f64, 3.0),
            ("endless25", "Endless depth 25", self.ex_i64("endlessBest").min(25) as f64, 25.0),
            ("endless50", "Endless depth 50", self.ex_i64("endlessBest").min(50) as f64, 50.0),
            ("collection6", "Full collection 6/6", collection, 6.0),
            ("fullset", "Full 3-piece set worn", full_set, 1.0),
            ("legendary1", "Legendary found", cnt(self, "legFound").min(1.0), 1.0),
            ("legendary5", "5 Legendaries found", cnt(self, "legFound").min(5.0), 5.0),
            ("forge10", "Forge 10 items", cnt(self, "forge").min(10.0), 10.0),
            ("reroll10", "Reroll 10 affixes", cnt(self, "reroll").min(10.0), 10.0),
            ("temper10", "Temper 10 times", cnt(self, "temper").min(10.0), 10.0),
            ("hardboss", "Hard act boss clear", if tier_boss(self, 1) { 1.0 } else { 0.0 }, 1.0),
            ("nmboss", "Nightmare act boss clear", if tier_boss(self, 2) { 1.0 } else { 0.0 }, 1.0),
            ("torboss", "Torment act boss clear", if tier_boss(self, 3) { 1.0 } else { 0.0 }, 1.0),
            ("tierall", "All 12 tier first-clears",
             (self.ex("tierClear").and_then(|v| v.as_object()).map(|o| o.len()).unwrap_or(0) as f64).min(12.0), 12.0),
            ("chal4", "4 challenge completions", cnt(self, "chalClears").min(4.0), 4.0),
            ("chal12", "All 12 challenge completions", cnt(self, "chalClears").min(12.0), 12.0),
            ("daily30", "30 dailies claimed", cnt(self, "dailyClaimed").min(30.0), 30.0),
            ("weekly5", "5 weekly bosses claimed", cnt(self, "weeklyClaimed").min(5.0), 5.0),
            ("dung1", "Drift Dungeon clear", cnt(self, "dungeonClears").min(1.0), 1.0),
            ("dung10", "10 Drift Dungeon clears", cnt(self, "dungeonClears").min(10.0), 10.0),
            ("pet1", "First companion", pets.min(1.0), 1.0),
            ("petall", "All 3 companions", pets, 3.0),
            ("codex15", "Codex 15 bases", codex.min(15.0), 15.0),
            ("codexall", "Codex complete", codex, codex_total),
            ("comp50", "Completion 50%", completion.min(50.0), 50.0),
            ("comp100", "Completion 100%", completion, 100.0),
            ("k10k", "10,000 kills", self.s.kills.min(10000) as f64, 10000.0),
            ("k50k", "50,000 kills", self.s.kills.min(50000) as f64, 50000.0),
            ("slot3", "Party of Three", if self.s.runes.slot3 != 0 { 1.0 } else { 0.0 }, 1.0),
        ]
    }

    pub fn completion_pct(&mut self) -> f64 {
        self.ensure170();
        let ach_done = self.s.ach.len()
            + self.ex("achClaimed").and_then(|v| v.as_object()).map(|o| o.len()).unwrap_or(0);
        let parts: [(f64, f64); 7] = [
            ((self.s.max_stage + 1).min(20) as f64, 20.0),
            (((self.s.entropy_down != 0) as i64 + (self.ex_i64("throneDown") != 0) as i64
                + (self.ex_i64("driftDown") != 0) as i64) as f64, 3.0),
            (self.ex("codex").and_then(|v| v.as_object()).map(|o| o.len()).unwrap_or(0) as f64,
             crate::data::ITEMS.iter().filter(|i| i.power > 0.0).count() as f64),
            ((0..6).filter(|i| self.hero_unlocked(*i)).count() as f64, 6.0),
            (self.skin_owned_count() as f64, 8.0),
            (ach_done as f64, 41.0), // ACH.length(9) + 32
            (self.ex_obj_get_i64("cnt", "chalClears").min(12) as f64, 12.0),
        ];
        let sum: f64 = parts.iter().map(|(a, b)| (a / b).min(1.0)).sum();
        (sum / parts.len() as f64 * 100.0).floor()
    }

    pub fn skin_owned_count(&mut self) -> i64 {
        let mut n = 0;
        for i in 0..6 {
            // skinOwned(i): skinOwned[i] ||= {}; skins[i] -> galactic
            let key = i.to_string();
            let mut owned = self.ex("skinOwned").and_then(|v| v.get(&key)).cloned().unwrap_or(json!({}));
            if truthy(self.s.skins.get(&key)) {
                owned["galactic"] = json!(1);
            }
            if truthy(owned.get("galactic")) {
                n += 1;
            }
            let egg = match i {
                2 => Some("dog"),
                4 => Some("monkey"),
                _ => None,
            };
            if let Some(e) = egg {
                if truthy(owned.get(e)) {
                    n += 1;
                }
            }
            self.ex_obj("skinOwned").insert(key, owned);
        }
        n
    }

    pub fn craft_prog170(&mut self) {
        self.daily_prog("craft", 1.0);
    }
    pub fn craft_count210(&mut self, kind: Option<&str>) {
        self.ensure170();
        if let Some(k) = kind {
            let v = self.ex_obj_get_i64("cnt", k) + 1;
            self.ex_obj("cnt").insert(k.into(), json!(v));
        }
        self.craft_prog170();
    }
}

pub const DAILY_POOL: &[(&str, &str, f64)] = &[
    ("kills", "Slay 100 enemies", 100.0),
    ("coins", "Earn 2,500 coins", 2500.0),
    ("chests", "Open 3 chests", 3.0),
    ("boss", "Attempt an act boss", 1.0),
    ("craft", "Craft once (equip/forge/reroll/temper/salvage)", 1.0),
    ("mapkill", "Slay 50 on your frontier maps", 50.0),
    ("tierkill", "Slay 30 on Hard or higher", 30.0),
    ("watch", "Watch 20 min (optional)", 20.0),
];

/// PETS170: (id, name, enemy, kills needed)
pub const PETS170: &[(&str, &str, &str, i64)] = &[
    ("gremlin", "Drift Gremlin Pup", "drift_gremlin", 2000),
    ("wisp", "Void Wisp", "void_wisp", 2000),
    ("golem", "Crystal Golem", "crystal_golem", 1500),
];

pub fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().map(|f| f != 0.0 && !f.is_nan()).unwrap_or(false),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}

/// hashSeed(): FNV-1a over UTF-16 code units.
pub fn hash_seed(s: &str) -> u32 {
    let mut h: u32 = 2166136261;
    for unit in s.encode_utf16() {
        h ^= unit as u32;
        h = h.wrapping_mul(16777619);
    }
    h
}

/// JSON.stringify preserving object insertion order (migrateLoot seed).
pub fn stringify_js(v: &Value) -> String {
    match v {
        Value::Null => "null".into(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.as_f64().map(js_number).unwrap_or_else(|| n.to_string()),
        Value::String(s) => serde_json::to_string(s).unwrap(),
        Value::Array(a) => format!("[{}]", a.iter().map(stringify_js).collect::<Vec<_>>().join(",")),
        Value::Object(o) => format!("{{{}}}", o.iter()
            .map(|(k, val)| format!("{}:{}", serde_json::to_string(k).unwrap(), stringify_js(val)))
            .collect::<Vec<_>>().join(",")),
    }
}

pub fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}
pub fn days_from_civil(y: i64, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = if m > 2 { m - 3 } else { m + 9 } as i64;
    let doy = (153 * mp + 2) / 5 + d as i64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn dates() {
        let c = Core::fresh(1, 1767225600000); // 2026-01-01T00:00:00Z
        assert_eq!(c.day_key(), "2026-01-01");
        // Jan 1 2026 is Thursday (getDay 4): ceil((0+4+1)/7)=1
        assert_eq!(c.week_key(), "2026-W1");
        let c = Core::fresh(1, 1767225600000 + 7 * 86_400_000);
        assert_eq!(c.day_key(), "2026-01-08");
        assert_eq!(c.week_key(), "2026-W2");
    }
    #[test]
    fn hash_seed_js() {
        // FNV-1a vectors computed from the JS function in node.
        assert_eq!(hash_seed(""), 2166136261);
        assert_eq!(hash_seed("daily2026-01-01"), 0x8d9b_62dc);
    }
}
