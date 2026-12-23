//! Epoch-1 save state (JS `S` / freshState()), P1 batch 1.
//! Hybrid serde: typed core fields + `#[serde(flatten)]` extras so unknown /
//! lazy / future fields round-trip untouched (downgrade-safe). Lazy traps
//! stay Option+skip: absent `seenNNN` must stay absent (What's New gate),
//! absent `inst` must stay absent (loot migration), absent `epoch` must
//! stay absent (pre-epoch reset gate). Currencies/HP are f64 (JS numbers);
//! counts/timestamps are tolerant i64 (accept 12.0).

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

pub const SAVE_EPOCH: i64 = 1;

fn de_i64<'de, D: Deserializer<'de>>(d: D) -> Result<i64, D::Error> {
    let v = Value::deserialize(d)?;
    Ok(v.as_i64()
        .or_else(|| v.as_f64().map(|f| crate::canon::js_round(f) as i64))
        .unwrap_or(0))
}
fn de_f64<'de, D: Deserializer<'de>>(d: D) -> Result<f64, D::Error> {
    let v = Value::deserialize(d)?;
    Ok(v.as_f64().unwrap_or(0.0))
}
fn de_bool<'de, D: Deserializer<'de>>(d: D) -> Result<bool, D::Error> {
    let v = Value::deserialize(d)?;
    Ok(v.as_bool().unwrap_or_else(|| v.as_f64().map(|f| f != 0.0).unwrap_or(false)))
}
fn de_map_i64<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, i64>, D::Error> {
    let v = Value::deserialize(d)?;
    let mut out = BTreeMap::new();
    if let Value::Object(o) = v {
        for (k, val) in o {
            out.insert(k, val.as_i64()
                .or_else(|| val.as_f64().map(|f| crate::canon::js_round(f) as i64))
                .unwrap_or(0));
        }
    }
    Ok(out)
}

macro_rules! substruct {
    ($name:ident { $($field:ident : $ty:ty = $default:expr),* $(,)? }) => {
        #[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
        #[serde(rename_all = "camelCase")]
        pub struct $name {
            $(#[serde(default = $default)] pub $field: $ty,)*
            #[serde(flatten)]
            pub extras: BTreeMap<String, Value>,
        }
        impl Default for $name {
            fn default() -> Self {
                // defaults mirror freshState(); filled via serde on {}
                serde_json::from_value(Value::Object(Default::default())).unwrap()
            }
        }
    };
}
fn d0() -> i64 { 0 }
fn d0f() -> f64 { 0.0 }
fn d1() -> i64 { 1 }
fn d100f() -> f64 { 100.0 }
fn dempty() -> String { String::new() }

substruct!(Build { atk: i64 = "d0", crit: i64 = "d0", haste: i64 = "d0", armor: i64 = "d0" });
substruct!(Paths { crit: i64 = "d0", speed: i64 = "d0", pierce: i64 = "d0", heal: i64 = "d0",
    buff: i64 = "d0", tank: i64 = "d0", void: i64 = "d0" });
substruct!(Runes { dmg: i64 = "d0", gold: i64 = "d0", xp: i64 = "d0", crit: i64 = "d0",
    haste: i64 = "d0", slot2: i64 = "d0", slot3: i64 = "d0" });
substruct!(Passives { lifesteal: i64 = "d0", critdmg: i64 = "d0", regen: i64 = "d0",
    thorns: i64 = "d0", greed: i64 = "d0", focus: i64 = "d0" });
substruct!(Settings { sound: i64 = "d0", dmg_nums: i64 = "d1", opacity: f64 = "d100f" });
substruct!(Quests { day: String = "dempty", kills: i64 = "d0", chests: i64 = "d0" });
substruct!(Watch { points: f64 = "d0f", total: f64 = "d0f", day: String = "dempty",
    today: f64 = "d0f", sec: f64 = "d0f", code: String = "dempty", code_bonus: f64 = "d0f",
    channel: String = "dempty", redeemed: i64 = "d0" });

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Inst {
    #[serde(default, deserialize_with = "de_i64")]
    pub uid: i64,
    #[serde(default)]
    pub base: String,
    #[serde(default)]
    pub rar: String,
    #[serde(default)]
    pub pre: Option<(String, i64)>,
    #[serde(default)]
    pub suf: Option<(String, i64)>,
    #[serde(default, deserialize_with = "de_i64")]
    pub temp: i64,
    #[serde(default, deserialize_with = "de_i64")]
    pub lock: i64,
    #[serde(default, rename = "isNew", deserialize_with = "de_i64")]
    pub is_new: i64,
    #[serde(default, deserialize_with = "de_i64")]
    pub rr: i64,
    #[serde(default)]
    pub eq: Option<i64>,
    #[serde(flatten)]
    pub extras: BTreeMap<String, Value>, // e.g. dbId
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct InstState {
    #[serde(default)]
    pub list: Vec<Inst>,
    #[serde(default = "d1", deserialize_with = "de_i64")]
    pub next: i64,
    #[serde(flatten)]
    pub extras: BTreeMap<String, Value>,
}

macro_rules! seen_fields {
    ($($name:ident),*) => { $(pub $name: Option<i64>,)* };
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct State {
    /// Absent in pre-epoch saves; must NOT default to 1 (reset gate).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub epoch: Option<i64>,
    #[serde(default, deserialize_with = "de_i64")] pub stage: i64,
    #[serde(default = "d90", deserialize_with = "de_f64")] pub enemy_hp: f64,
    #[serde(default = "d90", deserialize_with = "de_f64")] pub enemy_max: f64,
    #[serde(default = "d1000", deserialize_with = "de_f64")] pub party_hp: f64,
    #[serde(default = "d1000", deserialize_with = "de_f64")] pub party_max: f64,
    #[serde(default = "d240", deserialize_with = "de_f64")] pub dust: f64,
    #[serde(default = "d1", deserialize_with = "de_i64")] pub level: i64,
    #[serde(default = "d1", deserialize_with = "de_i64")] pub combo: i64,
    #[serde(default = "d2", deserialize_with = "de_i64")] pub chests: i64,
    #[serde(default = "d35", deserialize_with = "de_f64")] pub ult: f64,
    #[serde(default, deserialize_with = "de_i64")] pub ult_cd_until: i64,
    #[serde(default, deserialize_with = "de_i64")] pub kills: i64,
    #[serde(default, deserialize_with = "de_i64")] pub max_stage: i64,
    #[serde(default, deserialize_with = "de_i64")] pub map_kills: i64,
    #[serde(default = "d18", deserialize_with = "de_f64")] pub equip_power: f64,
    #[serde(default, deserialize_with = "de_f64")] pub xp: f64,
    #[serde(default = "d60", deserialize_with = "de_f64")] pub xp_next: f64,
    #[serde(default, deserialize_with = "de_i64")] pub mastery: i64,
    #[serde(default, deserialize_with = "de_f64")] pub play: f64,
    #[serde(default, deserialize_with = "de_f64")] pub scroll: f64,
    #[serde(default = "d1120", deserialize_with = "de_f64")] pub enemy_x: f64,
    #[serde(default = "d10", deserialize_with = "de_f64")] pub crit: f64,
    #[serde(default, deserialize_with = "de_f64")] pub haste: f64,
    #[serde(default, deserialize_with = "de_f64")] pub armor: f64,
    #[serde(default)] pub build: Build,
    #[serde(default = "d120", deserialize_with = "de_f64")] pub coins: f64,
    #[serde(default, deserialize_with = "de_f64")] pub shards: f64,
    #[serde(default)] pub custom_props: Vec<Value>,
    #[serde(default, deserialize_with = "de_bool")] pub rig: bool,
    #[serde(default)] pub paths: Paths,
    #[serde(default, deserialize_with = "de_bool")] pub auto_chest: bool,
    #[serde(default = "dtrue", deserialize_with = "de_bool")] pub auto_combat: bool,
    #[serde(default)] pub auto_skills: BTreeMap<String, Value>,
    #[serde(default)] pub runes: Runes,
    #[serde(default)] pub passives: Passives,
    #[serde(default = "d1", deserialize_with = "de_i64")] pub cube_lv: i64,
    #[serde(default)] pub consumed: Vec<Value>,
    #[serde(default = "dformation")] pub formation: Vec<i64>,
    #[serde(default, deserialize_with = "de_i64")] pub difficulty: i64,
    #[serde(default)] pub ach: BTreeMap<String, Value>,
    #[serde(default)] pub quests: Quests,
    #[serde(default)] pub watch: Watch,
    #[serde(default, deserialize_with = "de_i64")] pub skin_voucher: i64,
    #[serde(default, deserialize_with = "de_f64")] pub ult_fx: f64,
    #[serde(default, deserialize_with = "de_f64")] pub shake: f64,
    #[serde(default, deserialize_with = "de_i64")] pub temper: i64,
    #[serde(default, deserialize_with = "de_i64")] pub alchemy: i64,
    #[serde(default, deserialize_with = "de_i64")] pub pet: i64,
    #[serde(default, deserialize_with = "de_i64")] pub entropy_down: i64,
    #[serde(default, deserialize_with = "de_i64")] pub prestige: i64,
    #[serde(default, deserialize_with = "de_f64")] pub shield: f64,
    #[serde(default)] pub settings: Settings,
    #[serde(default, deserialize_with = "de_i64")] pub tutorial: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen070: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen080: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen100: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen150: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen160: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen170: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen180: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen190: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen200: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen201: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen210: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen220: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen230: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen240: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen250: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen260: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen261: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen262: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen263: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen264: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen265: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen266: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub seen267: Option<i64>,
    #[serde(default, deserialize_with = "de_map_i64")] pub owned: BTreeMap<String, i64>,
    #[serde(default, deserialize_with = "de_map_i64")] pub hero_lv: BTreeMap<String, i64>,
    #[serde(default, deserialize_with = "de_map_i64")] pub hero_xp: BTreeMap<String, i64>,
    #[serde(default)] pub hero_gear: BTreeMap<String, String>,
    #[serde(default = "d2", deserialize_with = "de_i64")] pub sel_hero: i64,
    #[serde(default)] pub hero_pass: BTreeMap<String, Value>,
    #[serde(default)] pub skins: BTreeMap<String, Value>,
    #[serde(default, deserialize_with = "de_map_i64")] pub loot: BTreeMap<String, i64>,
    #[serde(default, deserialize_with = "de_map_i64")] pub new_loot: BTreeMap<String, i64>,
    /// Lazy: absent until loot migration runs; keep absent when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub inst: Option<InstState>,
    /// Everything else (~60 lazy fields + future fields), preserved verbatim.
    #[serde(flatten)]
    pub extras: BTreeMap<String, Value>,
}
fn d2() -> i64 { 2 }
fn d10() -> f64 { 10.0 }
fn d18() -> f64 { 18.0 }
fn d35() -> f64 { 35.0 }
fn d60() -> f64 { 60.0 }
fn d90() -> f64 { 90.0 }
fn d120() -> f64 { 120.0 }
fn d240() -> f64 { 240.0 }
fn d1000() -> f64 { 1000.0 }
fn d1120() -> f64 { 1120.0 }
fn dtrue() -> bool { true }
fn dformation() -> Vec<i64> { vec![0, 1, 2] }

impl State {
    /// freshState() exactly: epoch 1, all seenNNN marked (fresh saves never
    /// see What's New), Ranger starter bow equipped + owned.
    pub fn fresh() -> Self {
        let mut s: State = serde_json::from_value(Value::Object(Default::default())).unwrap();
        s.epoch = Some(SAVE_EPOCH);
        s.seen070 = Some(1); s.seen080 = Some(1); s.seen100 = Some(1);
        s.seen150 = Some(1); s.seen160 = Some(1); s.seen170 = Some(1);
        s.seen180 = Some(1); s.seen190 = Some(1); s.seen200 = Some(1);
        s.seen201 = Some(1); s.seen210 = Some(1); s.seen220 = Some(1);
        s.seen230 = Some(1); s.seen240 = Some(1); s.seen250 = Some(1);
        s.seen260 = Some(1); s.seen261 = Some(1); s.seen262 = Some(1);
        s.seen263 = Some(1); s.seen264 = Some(1); s.seen265 = Some(1); s.seen266 = Some(1); s.seen267 = Some(1);
        s.hero_gear.insert("2".into(), "nebula_bow".into());
        s.loot.insert("nebula_bow".into(), 1);
        s
    }
    pub fn epoch(&self) -> i64 { self.epoch.unwrap_or(0) }
}
impl Default for State {
    fn default() -> Self { Self::fresh() }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn roundtrip(v: Value) -> Value {
        let s: State = serde_json::from_value(v).unwrap();
        serde_json::to_value(&s).unwrap()
    }
    #[test]
    fn fresh_defaults_match_js() {
        let s = State::fresh();
        assert_eq!(s.epoch(), 1);
        assert_eq!((s.coins, s.dust, s.chests, s.ult), (120.0, 240.0, 2, 35.0));
        assert_eq!(s.formation, vec![0, 1, 2]);
        assert_eq!(s.sel_hero, 2);
        assert_eq!(s.hero_gear["2"], "nebula_bow");
        assert_eq!(s.seen265, Some(1));
        assert_eq!(s.seen266, Some(1));
        assert_eq!(s.seen267, Some(1));
        assert!(s.inst.is_none() && s.extras.is_empty());
        let v = roundtrip(serde_json::to_value(&s).unwrap());
        assert_eq!(v["coins"], json!(120.0));
        assert_eq!(v["watch"]["channel"], json!(""));
        assert_eq!(v["settings"]["dmgNums"], json!(1));
    }
    #[test]
    fn pre261_absent_fields_stay_absent() {
        // Save from before 0.26.1: no seen261/265, no inst, fractional coins,
        // a future field, nested lazy settings.
        let v = roundtrip(json!({
            "epoch": 1, "coins": 123.45, "kills": 9000, "level": 32,
            "heroLv": {"0": 18, "2": 20}, "seen260": 1,
            "settings": {"sound": 1, "stripCfg": {"preset": "focus"}},
            "futureField266": {"x": [1, 2.5, "y"]}, "forgeBonus": 42
        }));
        assert!(v.get("seen261").is_none() && v.get("seen265").is_none() && v.get("seen266").is_none() && v.get("seen267").is_none());
        assert!(v.get("inst").is_none());
        assert_eq!(v["coins"], json!(123.45));
        assert_eq!(v["heroLv"]["2"], json!(20));
        assert_eq!(v["settings"]["stripCfg"]["preset"], json!("focus"));
        assert_eq!(v["futureField266"]["x"][1], json!(2.5));
        assert_eq!(v["forgeBonus"], json!(42));
    }
    #[test]
    fn pre_epoch_absent_epoch_stays_absent() {
        let v = roundtrip(json!({"coins": 5, "kills": 10}));
        assert!(v.get("epoch").is_none());
    }
    #[test]
    fn inst_roundtrip_with_extras() {
        let v = roundtrip(json!({
            "epoch": 1,
            "inst": {"next": 3, "list": [
                {"uid": 1, "base": "nebula_bow", "rar": "Rare",
                 "pre": ["sharp", 1], "suf": ["guarding", 1], "temp": 2,
                 "lock": 0, "isNew": 0, "rr": 0, "eq": 2, "dbId": "abc"},
                {"uid": 2, "base": "ring", "rar": "Common", "pre": null,
                 "suf": null, "temp": 2, "lock": 1, "isNew": 1, "rr": 0, "eq": null}
            ]}
        }));
        assert_eq!(v["inst"]["list"][0]["pre"], json!(["sharp", 1]));
        assert_eq!(v["inst"]["list"][0]["dbId"], json!("abc"));
        assert_eq!(v["inst"]["list"][1]["eq"], Value::Null);
        assert_eq!(v["inst"]["next"], json!(3));
    }
    #[test]
    fn tolerant_counts() {
        let s: State = serde_json::from_value(json!({
            "kills": 12.0, "chests": 3.0, "heroLv": {"2": 4.0}, "autoCombat": 1
        })).unwrap();
        assert_eq!((s.kills, s.chests, s.hero_lv["2"]), (12, 3, 4));
        assert!(s.auto_combat);
    }
}
