#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const rustDir = path.join(root, "rust-core");
const isWin = process.platform === "win32";
const binName = isWin ? "teammates-core.exe" : "teammates-core";

const res = spawnSync("cargo", ["build", "--release"], {
  cwd: rustDir,
  stdio: "inherit",
});

if (res.status !== 0) {
  process.stderr.write("[teammates] Cargo build failed (JS fallback remains available).\n");
  process.exit(res.status ?? 1);
}

const src = path.join(rustDir, "target", "release", binName);
const destDir = path.join(root, "bin");
const dest = path.join(destDir, binName);
fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(src, dest);
if (!isWin) {
  try {
    fs.chmodSync(dest, 0o755);
  } catch {
    // ignore
  }
}
console.log(`[teammates] Built Rust core binary -> ${dest} (${fs.statSync(dest).size} bytes)`);
