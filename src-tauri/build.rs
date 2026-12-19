// Icons are stored base64-encoded in the repo (icon.png.b64 / icon.ico.b64)
// because binary files cannot be pushed through the GitHub connector.
// Materialise them before tauri-build runs: on Windows, tauri-build fails
// hard if icons/icon.ico is missing ("required for generating a Windows
// Resource file"), and the bundle step needs icons/icon.png.
use std::path::Path;

fn decode_base64(input: &str) -> Vec<u8> {
    fn value(byte: u8) -> Option<u32> {
        match byte {
            b'A'..=b'Z' => Some((byte - b'A') as u32),
            b'a'..=b'z' => Some((byte - b'a' + 26) as u32),
            b'0'..=b'9' => Some((byte - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }

    let mut out = Vec::with_capacity(input.len() / 4 * 3);
    let mut acc: u32 = 0;
    let mut bits: u32 = 0;
    for byte in input.bytes() {
        if byte == b'=' {
            break;
        }
        let Some(v) = value(byte) else { continue };
        acc = (acc << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
        }
    }
    out
}

fn materialise_icon(name: &str) {
    let target = Path::new("icons").join(name);
    let encoded = Path::new("icons").join(format!("{name}.b64"));
    println!("cargo:rerun-if-changed={}", encoded.display());
    if target.exists() || !encoded.exists() {
        return;
    }
    let text = std::fs::read_to_string(&encoded)
        .unwrap_or_else(|e| panic!("failed to read {}: {e}", encoded.display()));
    let bytes = decode_base64(&text);
    assert!(
        !bytes.is_empty(),
        "{} decoded to zero bytes",
        encoded.display()
    );
    std::fs::write(&target, bytes)
        .unwrap_or_else(|e| panic!("failed to write {}: {e}", target.display()));
}

fn main() {
    materialise_icon("icon.png");
    materialise_icon("icon.ico");
    tauri_build::build()
}
