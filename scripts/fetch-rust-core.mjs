#!/usr/bin/env node
/**
 * Zero-Cargo Verified Rust Core Fetcher (v11.0.0).
 * - Resolves prebuilt `teammates-core` release binary for the current OS/arch.
 * - Verifies downloaded & cached bytes strictly against repo-pinned `rust-core/checksums.json`
 *   BEFORE atomic rename & execution (zero unverified execution).
 * - Falls back gracefully when offline, unpinned, or mismatched so JS engine stays 100% operational.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "..");
export const DEFAULT_MANIFEST_PATH = path.join(REPO_ROOT, "rust-core", "checksums.json");
export const DEFAULT_CACHE_DIR = path.join(os.homedir(), ".gemini", "cache", "teammates", "rust-core");

const SHA256_RE = /^[a-f0-9]{64}$/;
const SAFE_ASSET_RE = /^[a-zA-Z0-9._-]+$/;
const SAFE_VERSION_RE = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?$/;
const MAX_BINARY_BYTES = 25 * 1024 * 1024;

export function getTargetKey(platform = process.platform, arch = process.arch) {
  return `${platform}-${arch}`;
}

export function computeFileSha256(filePath) {
  const hash = crypto.createHash("sha256");
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return { sha256: hash.digest("hex"), size: data.length };
}

export function loadChecksumsManifest(manifestPath = DEFAULT_MANIFEST_PATH) {
  if (!fs.existsSync(manifestPath)) {
    return { ok: false, reason: "manifest_missing", manifest: null };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    if (!raw || raw.schemaVersion !== 1 || !SAFE_VERSION_RE.test(String(raw.version || "")) || typeof raw.targets !== "object") {
      return { ok: false, reason: "manifest_invalid", manifest: null };
    }
    return { ok: true, reason: "ok", manifest: raw };
  } catch (err) {
    return { ok: false, reason: `manifest_parse_error: ${err.message}`, manifest: null };
  }
}

export function verifyBinaryAgainstManifest(filePath, { manifestPath = DEFAULT_MANIFEST_PATH, target = getTargetKey() } = {}) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { status: "missing", target, expectedSha256: null, actualSha256: null };
  }
  const loaded = loadChecksumsManifest(manifestPath);
  const entry = loaded.ok ? loaded.manifest.targets?.[target] : null;
  const { sha256, size } = computeFileSha256(filePath);

  if (!entry || !entry.sha256) {
    // Local dev build or unpinned release target -> local_trust (never silently called "verified")
    return { status: "local_trust", target, expectedSha256: null, actualSha256: sha256, size };
  }
  if (!SHA256_RE.test(entry.sha256)) {
    return { status: "manifest_invalid", target, expectedSha256: entry.sha256, actualSha256: sha256, size };
  }
  if (sha256 !== entry.sha256 || (entry.size > 0 && size !== entry.size)) {
    return { status: "mismatch", target, expectedSha256: entry.sha256, actualSha256: sha256, size };
  }
  return { status: "verified", target, expectedSha256: entry.sha256, actualSha256: sha256, size };
}

export async function fetchRustCore({
  manifestPath = DEFAULT_MANIFEST_PATH,
  cacheDir = DEFAULT_CACHE_DIR,
  target = getTargetKey(),
  transport = null,
  timeoutMs = 20000,
} = {}) {
  const loaded = loadChecksumsManifest(manifestPath);
  if (!loaded.ok) {
    return { ok: false, status: "manifest_error", target, reason: loaded.reason, path: null };
  }
  const manifest = loaded.manifest;
  const entry = manifest.targets?.[target];
  if (!entry) {
    return { ok: false, status: "unsupported_target", target, reason: `Cible ${target} absente du manifeste.`, path: null };
  }
  if (!SAFE_ASSET_RE.test(String(entry.asset || "")) || !SHA256_RE.test(String(entry.sha256 || ""))) {
    return {
      ok: false,
      status: "unpinned",
      target,
      reason: `Checksum SHA-256 non épinglé dans checksums.json pour ${target} (fallback local/Cargo/JS).`,
      path: null,
    };
  }
  const maxBytes = entry.size > 0 ? Math.min(entry.size, MAX_BINARY_BYTES) : MAX_BINARY_BYTES;
  const destDir = path.join(cacheDir, manifest.version, target);
  const destPath = path.join(destDir, entry.asset);

  // 1. Check already-cached binary first
  if (fs.existsSync(destPath)) {
    const chk = verifyBinaryAgainstManifest(destPath, { manifestPath, target });
    if (chk.status === "verified") {
      return { ok: true, status: "cache_hit", target, sha256: chk.actualSha256, path: destPath };
    }
  }

  // 2. Download from pinned canonical GitHub Release URL (HTTPS only!)
  const repo = String(manifest.repo || "BebinTailan/teammates").replace(/[^a-zA-Z0-9._/-]/g, "");
  const url = `https://github.com/${repo}/releases/download/v${manifest.version}/${entry.asset}`;
  if (!url.startsWith("https://github.com/")) {
    return { ok: false, status: "invalid_url", target, reason: "URL de téléchargement non autorisée.", path: null };
  }

  let bytes;
  try {
    if (typeof transport === "function") {
      bytes = Buffer.from(await transport(url, { target, entry }));
    } else {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, { signal: controller.signal, redirect: "follow" });
        if (res.url && !res.url.startsWith("https://")) {
          return { ok: false, status: "insecure_redirect", target, reason: "Redirection non-HTTPS refusée.", path: null };
        }
        if (!res.ok) {
          return { ok: false, status: "http_error", target, reason: `HTTP ${res.status} sur ${url}`, path: null };
        }
        const ab = await res.arrayBuffer();
        bytes = Buffer.from(ab);
      } finally {
        clearTimeout(timer);
      }
    }
  } catch (err) {
    return { ok: false, status: "network_error", target, reason: err.message, path: null };
  }

  if (bytes.length === 0 || bytes.length > maxBytes || (entry.size > 0 && bytes.length !== entry.size)) {
    return {
      ok: false,
      status: "size_mismatch",
      target,
      reason: `Taille reçue (${bytes.length}) incompatible avec le manifeste (${entry.size}).`,
      path: null,
    };
  }

  const actualSha = crypto.createHash("sha256").update(bytes).digest("hex");
  if (actualSha !== entry.sha256) {
    return {
      ok: false,
      status: "sha256_mismatch",
      target,
      expectedSha256: entry.sha256,
      actualSha256: actualSha,
      reason: `Empreinte SHA-256 divergente (attendu ${entry.sha256.slice(0, 12)}…, reçu ${actualSha.slice(0, 12)}…).`,
      path: null,
    };
  }

  // 3. Atomic write to unique temp file + fsync + chmod + rename
  fs.mkdirSync(destDir, { recursive: true });
  const tmpPath = path.join(destDir, `.${entry.asset}.${process.pid}.${Date.now()}.tmp`);
  try {
    const fd = fs.openSync(tmpPath, "wx", 0o755);
    try {
      fs.writeSync(fd, bytes);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (process.platform !== "win32") {
      fs.chmodSync(tmpPath, 0o755);
    }
    fs.renameSync(tmpPath, destPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
    return { ok: false, status: "write_error", target, reason: err.message, path: null };
  }

  return { ok: true, status: "downloaded_verified", target, sha256: actualSha, path: destPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = await fetchRustCore();
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok || res.status === "unpinned" ? 0 : 1);
}
