// Icons are stored base64-encoded in the repo (icon.png.b64 / icon.ico.b64)
// because binary files cannot be pushed through the GitHub connector.
// Decode them before Tauri/Cargo runs: on Windows, tauri-build fails hard
// if src-tauri/icons/icon.ico is missing ("required for generating a
// Windows Resource file"). Wired as prebuild/predev in package.json so it
// runs even when Cargo reuses a cached build script.
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const iconsDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "src-tauri",
  "icons",
);

for (const name of ["icon.png", "icon.ico"]) {
  const encodedPath = join(iconsDir, `${name}.b64`);
  const targetPath = join(iconsDir, name);
  if (!existsSync(encodedPath)) {
    console.error(`materialise-icons: missing ${encodedPath}`);
    process.exit(1);
  }
  const bytes = Buffer.from(readFileSync(encodedPath, "utf8").trim(), "base64");
  if (bytes.length === 0) {
    console.error(`materialise-icons: ${encodedPath} decoded to zero bytes`);
    process.exit(1);
  }
  writeFileSync(targetPath, bytes);
  console.log(`materialise-icons: wrote ${targetPath} (${bytes.length} bytes)`);
}

// 0.25.0 assets-as-files: game art source of truth stays in
// dist/assets-data-*.js (base64 text, pushable), but the app no longer
// loads those chunks — 22.7MB of base64 parsed in BOTH windows, 7.3MB of
// it dead duplicate entries. Materialise final (last-wins) art as real
// .webp files under dist/assets/ so Tauri bundles them and the webview
// loads/decodes only what it draws. Generated files are gitignored.
{
  const distDir = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
  const chunks = readdirSync(distDir)
    .filter((f) => /^assets-data-\d+\.js$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  if (chunks.length === 0) {
    console.error("materialise-assets: no dist/assets-data-*.js chunks found");
    process.exit(1);
  }
  const finalArt = new Map(); // key -> base64 (later chunks win)
  for (const chunk of chunks) {
    const text = readFileSync(join(distDir, chunk), "utf8");
    for (const m of text.matchAll(/"(assets\/[^"]+)":\s*"data:image\/\w+;base64,([A-Za-z0-9+/=]+)"/g)) {
      finalArt.set(m[1], m[2]);
    }
  }
  let total = 0;
  for (const [key, b64] of finalArt) {
    const rel = key.replace(/^assets\//, "").replace(/\.png$/, ".webp");
    const target = join(distDir, "assets", rel);
    mkdirSync(dirname(target), { recursive: true });
    const bytes = Buffer.from(b64, "base64");
    writeFileSync(target, bytes);
    total += bytes.length;
  }
  console.log(
    `materialise-assets: wrote ${finalArt.size} files (${(total / 1048576).toFixed(1)}MB) to dist/assets/`,
  );
  if (finalArt.size < 100) {
    console.error("materialise-assets: suspiciously few assets");
    process.exit(1);
  }
}

// In CI the chunks are source only: prune them after materialising so the
// installer does not ship 22.7MB of base64 alongside the .webp files.
if (process.env.CI) {
  const distDir = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
  for (const f of readdirSync(distDir).filter((f) => /^assets-data-\d+\.js$/.test(f))) {
    unlinkSync(join(distDir, f));
  }
  console.log("materialise-assets: pruned asset chunks from bundle (CI)");
}
