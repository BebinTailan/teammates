#!/usr/bin/env node
/**
 * Installs or updates the Teammates plugin cleanly into ~/.gemini/config/plugins/teammates
 * (preserving existing plugin data and skipping build/VCS directories).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const targetDir = process.env.TEAMMATES_INSTALL_DIR || path.join(os.homedir(), ".gemini", "config", "plugins", "teammates");

const COPY_ITEMS = [
  "plugin.json",
  "mcp_config.json",
  "hooks.json",
  "LICENSE",
  "README.md",
  "PRIVACY.md",
  "BENCHMARKS.md",
  "SECURITY.md",
  "CONTRIBUTING.md",
  "CHANGELOG.md",
  "docs",
  ".teammates",
  "rust-core/checksums.json",
  "assets",
  "agents",
  "rules",
  "scripts",
  "server",
  "skills",
  "ui",
  "bin",
];

fs.mkdirSync(targetDir, { recursive: true });

// On Windows, rename an actively-running teammates-core.exe sidecar before overwriting
const activeBin = path.join(targetDir, "bin", process.platform === "win32" ? "teammates-core.exe" : "teammates-core");
if (fs.existsSync(activeBin)) {
  try {
    fs.renameSync(activeBin, `${activeBin}.old`);
  } catch {
    // ignore if already unlocked or unmovable
  }
}

for (const rel of COPY_ITEMS) {
  const src = path.join(root, rel);
  const dst = path.join(targetDir, rel);
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true, force: true });
}

console.log(`[teammates] Installed locally -> ${targetDir}`);
