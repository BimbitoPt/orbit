//! Canonical parity projection: sorted keys + JS number formatting +
//! Math.round semantics + SHA-256, matching scripts/parity-trace.mjs
//! (JSON.stringify(canon(state)) hashed in node).

use serde_json::Value;
use sha2::{Digest, Sha256};

/// JS Math.round: half toward +Infinity (Math.round(-1.5) == -1).
pub fn js_round(v: f64) -> f64 {
    (v + 0.5).floor()
}
/// Runner's r2: Math.round(v*100)/100.
pub fn r2(v: f64) -> f64 {
    js_round(v * 100.0) / 100.0
}

/// JS Number.prototype.toString for finite v (JSON.stringify number form).
pub fn js_number(v: f64) -> String {
    if v == 0.0 {
        return "0".into(); // also -0
    }
    if !v.is_finite() {
        return "null".into(); // JSON.stringify(Infinity/NaN)
    }
    let a = v.abs();
    if a >= 1e21 || a < 1e-6 {
        // exponential: shortest mantissa, e+21 / e-7 (no leading zeros)
        let s = format!("{:e}", v); // e.g. 1e21, 1.5e-7
        let (m, e) = s.split_once('e').unwrap();
        let e: i64 = e.parse().unwrap();
        return if e >= 0 { format!("{m}e+{e}") } else { format!("{m}e{e}") };
    }
    if v == v.trunc() {
        return format!("{v:.0}");
    }
    // Plain range: serde_json/ryu shortest, expanded if it used exponent.
    let s = serde_json::Number::from_f64(v).unwrap().to_string();
    if let Some((m, e)) = s.split_once(['e', 'E']) {
        let e: i32 = e.parse().unwrap();
        let (sign, m) = m.strip_prefix('-').map_or(("", m), |r| ("-", r));
        let digits: String = m.chars().filter(|c| *c != '.').collect();
        let int_len = m.split('.').next().unwrap().len() as i32 + e;
        if int_len <= 0 {
            return format!("{sign}0.{}{digits}", "0".repeat((-int_len) as usize));
        }
        let il = int_len as usize;
        if il >= digits.len() {
            return format!("{sign}{digits}{}", "0".repeat(il - digits.len()));
        }
        return format!("{sign}{}.{}", &digits[..il], &digits[il..]);
    }
    s
}

/// Canonical JSON: object keys sorted, arrays in order, JS numbers/strings.
pub fn canonical_json(v: &Value) -> String {
    match v {
        Value::Null => "null".into(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.as_f64().map(js_number).unwrap_or_else(|| n.to_string()),
        Value::String(s) => serde_json::to_string(s).unwrap(),
        Value::Array(a) => {
            format!("[{}]", a.iter().map(canonical_json).collect::<Vec<_>>().join(","))
        }
        Value::Object(o) => {
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort();
            let parts: Vec<String> = keys
                .iter()
                .map(|k| format!("{}:{}", serde_json::to_string(k).unwrap(), canonical_json(&o[*k])))
                .collect();
            format!("{{{}}}", parts.join(","))
        }
    }
}

pub fn sha256_hex(s: &str) -> String {
    let mut h = Sha256::new();
    h.update(s.as_bytes());
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// Hash of a parity state projection, as in tests/parity-traces.json.
pub fn parity_hash(state: &Value) -> String {
    sha256_hex(&canonical_json(state))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn js_numbers() {
        assert_eq!(js_number(0.0), "0");
        assert_eq!(js_number(-0.0), "0");
        assert_eq!(js_number(913.46), "913.46");
        assert_eq!(js_number(15943.5), "15943.5");
        assert_eq!(js_number(3587380971.0), "3587380971");
        assert_eq!(js_number(0.000001), "0.000001");
        assert_eq!(js_number(0.0000001), "1e-7");
        assert_eq!(js_number(1e21), "1e+21");
        assert_eq!(js_number(1.5e21), "1.5e+21");
        assert_eq!(js_number(-2.5), "-2.5");
    }
    #[test]
    fn math_round_semantics() {
        assert_eq!(js_round(2.5), 3.0);
        assert_eq!(js_round(-1.5), -1.0);
        assert_eq!(js_round(-1.6), -2.0);
        assert_eq!(r2(423.084), 423.08);
    }
    #[test]
    fn sorted_keys_and_hash() {
        let v = json!({"b":1,"a":[true,null,"x"],"c":{"z":2,"y":1}});
        assert_eq!(canonical_json(&v), r#"{"a":[true,null,"x"],"b":1,"c":{"y":1,"z":2}}"#);
        assert_eq!(sha256_hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    }
    #[test]
    fn fixture_hashes_replay() {
        // The committed JS fixtures must hash identically through Rust canon.
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/parity-traces.json");
        let fx: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        let traces = fx["traces"].as_object().unwrap();
        assert!(traces.len() >= 3);
        for (name, t) in traces {
            assert_eq!(parity_hash(&t["state"]), t["hash"].as_str().unwrap(), "scenario {name}");
        }
    }
}
