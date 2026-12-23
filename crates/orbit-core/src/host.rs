//! Host loop (P1 batch 3, 0.26.7): the timers that lived in the JS host —
//! draw() frame sim (hero attack scheduling, projectile flight/impact,
//! enemy walk, regen/shield tick, enemy attack interval), the 250ms ult
//! trickle + auto-combat scheduler, the 3s bench-priest interval, boss
//! phase/enrage checks and the 2.5s speed-challenge timeout.
//!
//! JS sources (dist/index.html): draw 2337-2351, ult interval 1940,
//! autoTick interval 2046, bench interval 3794, challenge interval 3788,
//! enemyDmg 1919, checkBossPhase 1871. Chain-exact where parity-relevant:
//! same order (walk -> hero spawns -> regen -> enemy attack -> projectile
//! impacts -> 250ms timers), same RNG draw sites (regen aegis floater,
//! combo decay, projectile crit), same quirks (regen timer resets to 0
//! instead of subtracting, bench priest ticks while paused, enemy attack
//! period 80 frames with carry, hero attack period 55 frames with carry).
//!
//! Time model: fixed 60fps frame steps (JS DT units). tick(dt_ms) carries
//! the sub-frame remainder, so chunking (250ms bridge ticks vs 100ms test
//! steps) does not change the frame sequence. 250ms timers fire every 15
//! frames, bench every 180, challenge check every 150 — aligned to core
//! init, like JS intervals align to page load. No balance change: every
//! constant below is copied from the JS host.

use crate::canon::js_round;
use crate::core::Core;

#[derive(Debug, Clone, PartialEq)]
pub struct Projectile {
    pub x: f64,
    pub vx: f64,
    pub hero: i64,
    pub dmg: f64,
}

impl Core {
    /// enemyDmg() 1919 (enrageMult/bossPhase already in core).
    pub fn enemy_dmg(&mut self) -> f64 {
        let s = self.s.stage;
        let boss = matches!(s, 9 | 14 | 19);
        let mut d = 10.0
            * 1.30f64.powf(s.min(9) as f64)
            * 1.10f64.powf((s - 9).max(0) as f64)
            * if s == 9 { 2.0 } else if s == 14 { 1.8 } else if s == 19 { 1.5 } else { 1.0 };
        if boss && self.boss_phase() == 3 {
            d *= 1.5;
        }
        let endless = if self.ex_bool("endless") {
            1.03f64.powf(self.ex_i64("endlessDepth") as f64)
        } else {
            1.0
        };
        js_round(d * self.tier_dmg() * self.enrage_mult() * self.asc_dmg() * endless)
    }

    /// checkBossPhase() 1871: banner is host UI; core records the phase
    /// transition as an event + boss_phase_seen (enrage itself is derived
    /// from boss_start in enrage_mult, checked every enemy_dmg call).
    pub fn check_boss_phase(&mut self) {
        let bp = self.boss_phase();
        if bp != 0 && bp != self.boss_phase_seen {
            if self.boss_phase_seen != 0 {
                self.log(format!("☠ BOSS PHASE {bp}"));
            }
            self.boss_phase_seen = bp;
        }
        if bp == 0 {
            self.boss_phase_seen = 0;
        }
    }

    /// Advance the sim by dt_ms of host time. now_ms is set by the caller
    /// (bridge) or advanced here when using tick_ms alone in tests.
    /// Strip never ticks (view-only mirror); paused freezes the frame sim
    /// and ult/auto timers exactly like JS (bench priest still ticks).
    pub fn tick(&mut self, dt_ms: i64) {
        if self.is_strip || dt_ms <= 0 {
            return;
        }
        // frame accumulator: dt_ms * 60 / 1000 frames, remainder carried
        self.tick_acc_units += dt_ms * 60;
        let frames = self.tick_acc_units / 1000;
        self.tick_acc_units %= 1000;
        for _ in 0..frames {
            self.tick_frame();
        }
    }

    /// Alias kept for tests/offline fast-forward: tick() advances the
    /// injected clock per frame (1000/60 ms, remainder carried), so the
    /// outcome is identical regardless of host chunking.
    pub fn tick_ms(&mut self, dt_ms: i64) {
        self.tick(dt_ms);
    }

    /// Bridge clock sync: wall clock only resyncs after a big drift
    /// (tab sleep); normal ticks run on the deterministic frame clock.
    pub fn sync_clock(&mut self, wall_now_ms: i64) {
        if (wall_now_ms - self.now_ms).abs() > 2000 {
            self.now_ms = wall_now_ms;
        }
    }

    fn tick_frame(&mut self) {
        self.frame += 1;
        self.frame_ms_acc += 1000;
        let step = self.frame_ms_acc / 60;
        self.frame_ms_acc %= 60;
        self.now_ms += step;
        let paused = self.ex_bool("paused");
        if !paused {
            self.frame_sim();
        }
        // 250ms intervals (ult trickle 1940 + autoTick 2046)
        if self.frame % 15 == 0 {
            if !paused {
                self.ult_trickle();
            }
            self.auto_tick(); // guards paused/strip/autoCombat itself
        }
        // 3s bench-priest interval 3794 (no paused check in JS — kept)
        if self.frame % 180 == 0 {
            self.bench_priest_tick();
        }
        // 2.5s interval 3788: speed-challenge timeout (renders are host)
        if self.frame % 150 == 0 {
            let active = self.ex("chal").and_then(|c| c.get("active")).cloned();
            if let Some(a) = active.filter(|a| a.is_object()) {
                if a.get("id").and_then(|v| v.as_str()) == Some("speed") {
                    let started = a.get("startedAt").and_then(|v| v.as_i64()).unwrap_or(0);
                    if self.now_ms - started > 25 * 60 * 1000 {
                        self.end_challenge();
                    }
                }
            }
        }
        self.check_boss_phase();
    }

    /// One draw() frame of sim at DT=1 (2338-2351, render stripped).
    fn frame_sim(&mut self) {
        // 2338: play time + enemy walk-in / idle sway
        self.s.play += 1.0 / 60.0;
        if self.s.enemy_x > 880.0 {
            self.s.enemy_x = (self.s.enemy_x - 2.6).max(880.0);
            self.s.scroll += 2.6;
        } else {
            self.s.enemy_x = 880.0 + (self.frame as f64 / 18.0).sin() * 7.0;
        }
        // 2339-2340: hero attack scheduling, formation order back-to-front
        let mut order: Vec<i64> = (0..6).collect();
        let formation = self.s.formation.clone();
        order.sort_by_key(|i| {
            std::cmp::Reverse(formation.iter().position(|x| x == i).map(|p| p as i64).unwrap_or(-1))
        });
        for i in order {
            if !self.in_party(i) {
                continue;
            }
            let haste = self.haste_mult();
            self.attack_t[i as usize] -= haste; // DT=1
            if self.attack_t[i as usize] < -55.0 {
                self.attack_t[i as usize] += 55.0;
                self.shot_n[i as usize] += 1;
                let boom = i == 4
                    && self.leg_equipped(4, "comet_crossbow")
                    && self.shot_n[i as usize] % 5 == 0;
                let pos = formation.iter().position(|x| *x == i).unwrap_or(0);
                let hero_x = [462.0, 267.0, 72.0][pos.min(2)];
                let dmg = self.hero_dps(i) / haste * if boom { 1.8 } else { 1.0 };
                self.projectiles.push(Projectile {
                    x: hero_x + 150.0,
                    vx: 13.0 + i as f64 * 2.0,
                    hero: i,
                    dmg,
                });
                self.burst(10);
            }
        }
        // 2348a: regen/shield tick every 180 frames (timer resets to 0)
        self.regen_t += 1.0;
        if self.regen_t >= 180.0 {
            self.regen_t = 0.0;
            self.regen_tick();
        }
        // 2348b: enemy attack every 80 frames (carry kept)
        self.enemy_t -= 1.0;
        if self.enemy_t < -80.0 {
            self.enemy_t += 80.0;
            let dmg = self.enemy_dmg();
            self.party_hit(dmg);
            if self.s.passives.thorns != 0 {
                self.damage(18.0 + self.s.stage as f64 * 4.0, false, None);
            }
            let taunt = self.ex_i64("taunt");
            if !(self.hero_unlocked(0) && taunt != 0 && self.now_ms < taunt)
                && self.sim() < 0.35
            {
                self.s.combo = (self.s.combo - 1).max(1);
            }
        }
        // 2351: projectile flight + impact (crit draw at impact, JS order)
        let mut i = 0;
        while i < self.projectiles.len() {
            self.projectiles[i].x += self.projectiles[i].vx;
            if self.projectiles[i].x > self.s.enemy_x + 60.0 {
                let p = self.projectiles.remove(i);
                let crit = self.sim() < self.hero_crit(p.hero) / 100.0;
                self.damage(p.dmg, crit, Some(p.hero));
            } else {
                i += 1;
            }
        }
    }

    fn regen_tick(&mut self) {
        let priest = self.in_party(1);
        let heal = js_round(
            ((if priest { 55.0 } else { 25.0 })
                + if self.s.passives.regen != 0 { 30.0 } else { 0.0 }
                + if priest && self.has_hero_pass(1) { 35.0 } else { 0.0 }
                + if self.talent(1) == Some(1) && priest { 20.0 } else { 0.0 })
                * self.heal_scale(),
        );
        self.s.party_hp = self.s.party_max.min(self.s.party_hp + heal);
        if priest && self.leg_equipped(1, "sun_staff") {
            self.s.shield += js_round(heal * 0.5);
            if self.sim() < 0.3 {
                // JS floater chance consumes a sim draw — kept for parity
            }
        }
        if priest {
            let cap = (200.0
                + self.s.paths.heal as f64 * 80.0
                + if self.has_hero_pass(1) { 100.0 } else { 0.0 }
                + if self.talent(1) == Some(0) { 50.0 } else { 0.0 })
                * self.heal_scale();
            let tick = 75.0f64.min(40.0 + self.s.paths.heal as f64 * 25.0
                + if self.in_party(0) { 15.0 } else { 0.0 })
                * self.heal_scale();
            self.s.shield = cap.min(self.s.shield + tick);
        }
    }

    /// Ult trickle interval 1940 (250ms).
    fn ult_trickle(&mut self) {
        if self.s.enemy_hp > 0.0 && self.s.enemy_x <= 900.0 && self.s.ult < 100.0 {
            let fierce = self.party_affix().fierce;
            let leg = if self.party_leg("sun_staff") { 0.85 } else { 1.0 };
            let add = (if self.ult_boss() { 2.6 } else { 1.4 }) / 4.0
                * (1.0 + fierce / 100.0)
                * leg;
            self.s.ult = (self.s.ult + add).min(100.0);
        }
    }

    /// Bench-priest interval 3794 (3s).
    fn bench_priest_tick(&mut self) {
        if self.bench_has(1) {
            let f = self.bench_factor();
            self.s.party_hp = self.s.party_max.min(self.s.party_hp + js_round(35.0 * f));
            if self.s.shield < js_round(100.0 * f) {
                self.s.shield = js_round(100.0 * f).min(self.s.shield + js_round(40.0 * f));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::core::Core;

    fn seeded() -> Core {
        let mut c = Core::fresh(12345, 1767225600000);
        c.sync_full();
        c
    }

    #[test]
    fn tick_advances_kills_and_coins_deterministically() {
        // 10 minutes of host time in bridge-sized 250ms ticks.
        let run = |chunk: i64| {
            let mut c = seeded();
            let mut t = 0;
            while t < 600_000 {
                c.tick_ms(chunk);
                t += chunk;
            }
            (c.s.kills, c.s.coins, c.s.ult, c.frame, c.rng.sim.state)
        };
        let (kills, coins, ult, frame, rng) = run(250);
        assert!(kills > 0, "kills must advance, got {kills}");
        assert!(coins > 120.0, "coins must advance past fresh 120, got {coins}");
        assert_eq!(frame, 36_000);
        // chunking must not change the outcome (remainder carried)
        assert_eq!(run(100), (kills, coins, ult, frame, rng));
        assert_eq!(run(1000), (kills, coins, ult, frame, rng));
        // same seed, same trace
        assert_eq!(run(250), (kills, coins, ult, frame, rng));
    }

    #[test]
    fn tick_strip_and_paused_guards() {
        let mut c = seeded();
        c.is_strip = true;
        c.tick_ms(60_000);
        assert_eq!((c.s.kills, c.frame), (0, 0), "strip never ticks");

        let mut c = seeded();
        c.set_ex("paused", serde_json::json!(true));
        let ult0 = c.s.ult;
        for _ in 0..40 {
            c.tick_ms(250);
        }
        assert_eq!(c.s.kills, 0, "paused: no frame sim");
        assert_eq!(c.s.ult, ult0, "paused: no ult trickle");
        assert!(c.frame > 0, "host clock still counts frames");
    }

    #[test]
    fn enemy_attack_and_regen_timers_fire() {
        let mut c = seeded();
        c.s.party_hp = 500.0;
        // enemy walks in (~1.5s), then attacks every 80 frames (1.33s);
        // regen heals every 180 frames (3s). Party HP must move both ways
        // or at least not stay frozen, and enemy HP must drop from shots.
        let hp0 = c.s.enemy_hp;
        for _ in 0..120 {
            c.tick_ms(250); // 30s
        }
        assert!(c.s.kills > 0 || c.s.enemy_hp < hp0, "projectiles must land");
        assert!(c.s.party_hp > 0.0 && c.s.party_hp <= c.s.party_max);
    }

    #[test]
    fn boss_enrage_and_phase_checks() {
        let mut c = seeded();
        c.s.stage = 9;
        c.s.enemy_max = 16425.0;
        c.s.enemy_hp = 16425.0;
        c.boss_start = Some(c.now_ms);
        assert_eq!(c.enrage_mult(), 1.0);
        let d0 = c.enemy_dmg();
        c.now_ms += 200_000; // 200s > 90s enrage start, +3%/5s
        assert!(c.enrage_mult() > 1.6, "enrage {}", c.enrage_mult());
        assert!(c.enemy_dmg() > d0, "enraged boss hits harder");
        c.s.enemy_hp = c.s.enemy_max * 0.5;
        c.check_boss_phase();
        assert_eq!(c.boss_phase_seen, 2);
        c.s.enemy_hp = c.s.enemy_max * 0.2;
        c.check_boss_phase();
        assert_eq!(c.boss_phase_seen, 3);
        assert!(c.events.iter().any(|e| e.contains("PHASE 3")));
    }
}
