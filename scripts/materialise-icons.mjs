// Icons are stored base64-encoded in the repo (icon.png.b64 / icon.ico.b64)
// because binary files cannot be pushed through the GitHub connector.
// Decode them before Tauri/Cargo runs: on Windows, tauri-build fails hard
// if src-tauri/icons/icon.ico is missing ("required for generating a
// Windows Resource file"). Wired as prebuild/predev in package.json so it
// runs even when Cargo reuses a cached build script.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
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
