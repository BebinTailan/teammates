#!/usr/bin/env node
/**
 * Teammates Doctor — Zero-token Diagnostic & Integrity Inspector (v11.0.0).
 * Inspects Node, Git, Worktrees, Cargo, Codex CLI, Claude CLI, Rust Eco-Core provenance/SHA-256,
 * and Playbooks health in read-only mode (`npm run doctor` or `npm run doctor -- --json`).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SERVER_VERSION } from "../server/constants.mjs";
import { resolveBinary } from "../server/discovery.mjs";
import { loadPlaybooks } from "../server/playbooks.mjs";
import { isGitRepo } from "../server/worktree.mjs";
import { DEFAULT_CACHE_DIR, DEFAULT_MANIFEST_PATH, getTargetKey, loadChecksumsManifest, verifyBinaryAgainstManifest } from "./fetch-rust-core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function probeCommandVersion(cmd, args = ["--version"]) {
  try {
    const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 4000, windowsHide: true });
    if (r.status === 0) {
      const line = String(r.stdout || r.stderr || "")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith("WARNING:"))
        .pop();
      return { ok: true, version: line || "installed" };
    }
    return { ok: false, version: null };
  } catch {
    return { ok: false, version: null };
  }
}

export function collectDoctorReport(cwd = process.cwd()) {
  const target = getTargetKey();
  const binName = process.platform === "win32" ? "teammates-core.exe" : "teammates-core";
  const localBin = path.join(REPO_ROOT, "bin", binName);
  const manifestInfo = loadChecksumsManifest(DEFAULT_MANIFEST_PATH);
  const cachedAsset = manifestInfo.ok ? manifestInfo.manifest.targets?.[target]?.asset : null;
  const cachedBin = cachedAsset ? path.join(DEFAULT_CACHE_DIR, manifestInfo.manifest.version, target, cachedAsset) : null;

  let rustEngine = "js";
  let rustProvenance = "js_fallback";
  let rustBinaryPath = null;
  let integrityStatus = "missing";
  let fallbackReason = null;

  if (fs.existsSync(localBin)) {
    const chk = verifyBinaryAgainstManifest(localBin, { target });
    if (chk.status === "mismatch") {
      integrityStatus = "mismatch";
      fallbackReason = "local_sha256_mismatch";
    } else {
      rustEngine = "rust";
      rustProvenance = "local";
      rustBinaryPath = localBin;
      integrityStatus = chk.status;
    }
  } else if (cachedBin && fs.existsSync(cachedBin)) {
    const chk = verifyBinaryAgainstManifest(cachedBin, { target });
    if (chk.status === "verified") {
      rustEngine = "rust";
      rustProvenance = "cache";
      rustBinaryPath = cachedBin;
      integrityStatus = "verified";
    } else {
      integrityStatus = chk.status;
      fallbackReason = `cache_${chk.status}`;
    }
  } else {
    fallbackReason = "binary_not_installed";
  }

  const git = probeCommandVersion("git", ["--version"]);
  const cargo = probeCommandVersion("cargo", ["--version"]);
  const codexPath = resolveBinary("codex");
  const claudePath = resolveBinary("claude");
  const gitWorktreeReady = git.ok && isGitRepo(cwd);
  const pb = loadPlaybooks(cwd);

  return {
    version: SERVER_VERSION,
    platform: target,
    nodeVersion: process.version,
    cwd,
    rustCore: {
      engine: rustEngine,
      provenance: rustProvenance,
      binaryPath: rustBinaryPath,
      integrityStatus,
      fallbackReason,
      manifestLoaded: manifestInfo.ok,
    },
    toolchain: {
      git: { installed: git.ok, version: git.version, worktreeRepoReady: gitWorktreeReady },
      cargo: { installed: cargo.ok, version: cargo.version },
      codex: { installed: Boolean(codexPath), path: codexPath },
      claude: { installed: Boolean(claudePath), path: claudePath },
    },
    playbooks: {
      total: pb.playbooks.length,
      repoCount: pb.playbooks.filter((p) => p.source === "repo").length,
      diagnostics: pb.diagnostics,
    },
    healthy: integrityStatus !== "mismatch" && Boolean(codexPath || claudePath),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const asJson = process.argv.includes("--json");
  const report = collectDoctorReport(process.cwd());
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Teammates Doctor v${report.version} (${report.platform}, Node ${report.nodeVersion})`);
    console.log(
      `  Rust Eco-Core : ${report.rustCore.engine.toUpperCase()} · provenance=${report.rustCore.provenance} · integrity=${report.rustCore.integrityStatus}${report.rustCore.binaryPath ? ` (${report.rustCore.binaryPath})` : ""}`
    );
    console.log(`  Git           : ${report.toolchain.git.installed ? report.toolchain.git.version : "MISSING"} · Worktree repo=${report.toolchain.git.worktreeRepoReady ? "YES" : "NO"}`);
    console.log(`  Cargo         : ${report.toolchain.cargo.installed ? report.toolchain.cargo.version : "not installed (optional)"}`);
    console.log(`  Codex CLI     : ${report.toolchain.codex.installed ? report.toolchain.codex.path : "NOT FOUND"}`);
    console.log(`  Claude CLI    : ${report.toolchain.claude.installed ? report.toolchain.claude.path : "NOT FOUND"}`);
    console.log(`  Playbooks     : ${report.playbooks.total} loaded (${report.playbooks.repoCount} repo, ${report.playbooks.diagnostics.length} warning(s))`);
    console.log(`  Status        : ${report.healthy ? "OK" : "ATTENTION REQUIRED"}`);
  }
  process.exit(report.rustCore.integrityStatus === "mismatch" ? 2 : 0);
}
