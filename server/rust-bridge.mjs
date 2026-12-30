import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { IS_WIN, PLUGIN_ROOT, SERVER_VERSION, logErr } from "./constants.mjs";
import { DEFAULT_CACHE_DIR, DEFAULT_MANIFEST_PATH, getTargetKey, loadChecksumsManifest, verifyBinaryAgainstManifest } from "../scripts/fetch-rust-core.mjs";

const CORE_BIN_NAME = IS_WIN ? "teammates-core.exe" : "teammates-core";
const CORE_BIN_CANDIDATES = [
  process.env.TEAMMATES_CORE_BIN ? { path: process.env.TEAMMATES_CORE_BIN, provenance: "env_override" } : null,
  { path: path.join(PLUGIN_ROOT, "bin", CORE_BIN_NAME), provenance: "local" },
  { path: path.join(PLUGIN_ROOT, "rust-core", "target", "release", CORE_BIN_NAME), provenance: "cargo" },
].filter(Boolean);

function findRustBinaryInfo() {
  if (process.env.TEAMMATES_FORCE_JS === "1") {
    return { path: null, provenance: "js_fallback", integrityStatus: "forced_js" };
  }
  const target = getTargetKey();
  // 1. Local / env / cargo candidates (reject if manifest pins a different SHA-256)
  for (const cand of CORE_BIN_CANDIDATES) {
    try {
      if (fs.existsSync(cand.path) && fs.statSync(cand.path).isFile()) {
        const chk = verifyBinaryAgainstManifest(cand.path, { manifestPath: DEFAULT_MANIFEST_PATH, target });
        if (chk.status === "mismatch" && cand.provenance === "local") {
          logErr(`Rust core SHA-256 mismatch on ${cand.path} — falling back.`);
          continue;
        }
        return { path: cand.path, provenance: cand.provenance, integrityStatus: chk.status };
      }
    } catch {
      // ignore
    }
  }
  // 2. Versioned verified release cache (strictly requires SHA-256 match against repo-pinned checksums.json)
  const manifestInfo = loadChecksumsManifest(DEFAULT_MANIFEST_PATH);
  if (manifestInfo.ok) {
    const asset = manifestInfo.manifest.targets?.[target]?.asset;
    if (asset) {
      const cached = path.join(DEFAULT_CACHE_DIR, manifestInfo.manifest.version, target, asset);
      if (fs.existsSync(cached)) {
        const chk = verifyBinaryAgainstManifest(cached, { manifestPath: DEFAULT_MANIFEST_PATH, target });
        if (chk.status === "verified") {
          return { path: cached, provenance: "cache", integrityStatus: "verified" };
        }
        logErr(`Cached Rust core failed integrity check (${chk.status}) — skipping.`);
      }
    }
  }
  return { path: null, provenance: "js_fallback", integrityStatus: "missing" };
}

function findRustBinary() {
  return findRustBinaryInfo().path;
}

// ---------- PURE-JS PARITY FALLBACKS ----------
export function jsEstimateTokens(text, calibration = 1.0) {
  const s = String(text || "");
  if (!s) return 0;
  const scale = Number.isFinite(calibration) && calibration >= 0.5 && calibration <= 2.0 ? calibration : 1.0;
  let units = 0;
  const words = s.match(/[A-Za-z]+/g) || [];
  for (const w of words) units += Math.max(1, Math.ceil(w.length / 4));
  const digits = s.match(/\d+/g) || [];
  for (const d of digits) units += Math.max(1, Math.ceil(d.length / 3));
  const punct = s.match(/[^\w\s\u00C0-\u024F]/g) || [];
  units += punct.length * 0.85;
  const newlines = (s.match(/\n/g) || []).length;
  units += newlines * 0.65;
  const accents = (s.match(/[\u00C0-\u024F]/g) || []).length;
  units += accents * 0.45;
  return Math.max(1, Math.ceil(units * scale));
}

export function jsPackContext({ prompt = "", sections = [], maxTokens = 3000, aggressiveness = "balanced", calibration = 1.0 }) {
  const cleanAnsi = (t) =>
    String(t || "")
      .replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

  const rawTokens = sections.reduce((sum, s) => sum + jsEstimateTokens(s.text, calibration), 0);
  if (!sections.length || rawTokens === 0) {
    return { packedText: "", packedHash: "", rawTokens: 0, packedTokens: 0, savedTokens: 0, compressionPct: 0, keptSections: 0, droppedSections: 0, dedupedChunks: 0 };
  }

  const budget = aggressiveness === "aggressive" ? Math.max(300, Math.floor(maxTokens * 0.65)) : aggressiveness === "off" ? Math.max(maxTokens, rawTokens) : Math.max(400, maxTokens);
  const queryTerms = new Set((String(prompt).toLowerCase().match(/[a-z0-9_]{2,}/g) || []));

  const seen = new Set();
  const chunks = [];
  let deduped = 0;
  let origIdx = 0;

  for (const sec of sections) {
    const cleaned = cleanAnsi(sec.text);
    if (!cleaned) continue;
    for (const para of cleaned.split(/\n\n+/)) {
      const p = para.trim();
      if (!p) continue;
      const hash = crypto.createHash("sha256").update(p.replace(/\s+/g, " ").toLowerCase()).digest("hex");
      if (seen.has(hash)) {
        deduped++;
        continue;
      }
      seen.add(hash);
      const tokens = jsEstimateTokens(p, calibration);
      const terms = p.toLowerCase().match(/[a-z0-9_]{2,}/g) || [];
      let hits = 0;
      for (const t of terms) if (queryTerms.has(t)) hits++;
      const score = (hits * 2.0 + (sec.priority === 2 ? 1000 : sec.priority === 1 ? 8 : 0) + 0.5) / (1 + Math.log(Math.max(2, tokens)));
      chunks.push({ origIdx: origIdx++, priority: sec.priority || 0, text: p, tokens, score });
    }
  }

  const ranked = [...chunks].sort((a, b) => b.score - a.score);
  const chosen = [];
  let used = 0;
  for (const c of ranked) {
    if (used + c.tokens <= budget || (c.priority >= 2 && chosen.length === 0)) {
      chosen.push(c);
      used += c.tokens;
    }
  }
  chosen.sort((a, b) => a.origIdx - b.origIdx);
  const packedText = chosen.map((c) => c.text).join("\n\n");
  const packedTokens = jsEstimateTokens(packedText, calibration);
  const savedTokens = Math.max(0, rawTokens - packedTokens);
  const packedHash = crypto.createHash("sha256").update(packedText).digest("hex").slice(0, 24);
  return {
    packedText,
    packedHash,
    rawTokens,
    packedTokens,
    savedTokens,
    compressionPct: rawTokens > 0 ? Math.round((savedTokens * 1000) / rawTokens) / 10 : 0,
    keptSections: chosen.length,
    droppedSections: Math.max(0, chunks.length - chosen.length),
    dedupedChunks: deduped,
  };
}

export function jsSolveRoute(req) {
  const prompt = String(req.prompt || "");
  const t = prompt.toLowerCase();
  const scores = { architecture: 1, implementation: 2, security: 1, algorithms: 1, frontend_ux: 1, debugging: 1 };
  if (/architect|structure|design|schema|system|plugin|module|plan|api/i.test(t)) scores.architecture += 4;
  if (/code|implement|create|build|write|refactor|feature|script|rust|node|typescript/i.test(t)) scores.implementation += 4;
  if (/secur|sécur|auth|token|vuln|permission|xss|csrf|inject|audit|safe/i.test(t)) scores.security += 5;
  if (/algo|optim|perf|latenc|fast|scale|cache|concurren|parallel|bm25|quota/i.test(t)) scores.algorithms += 4;
  if (/ui|ux|interface|css|style|layout|theme|thème|visuel|frontend|html|svg/i.test(t)) scores.frontend_ux += 5;
  if (/bug|fix|erreur|error|crash|test|verif|vérif|debug|fail/i.test(t)) scores.debugging += 5;

  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const primaryDomain = sorted[0][0];
  const secondaryDomain = sorted[1][0];
  const isHighRisk = primaryDomain === "security" || secondaryDomain === "security" || /migration|production|audit|swarm|architect|refactor|critique/i.test(t);
  const complexity = prompt.length > 320 || isHighRisk ? "high" : prompt.length > 110 ? "medium" : "low";
  const resolvedExecMode = req.execMode === "swarm" || req.execMode === "normal" ? req.execMode : complexity === "high" ? "swarm" : "normal";

  const claudeLite = Boolean(req.claudeLiteEnabled) || req.strategy === "claude_lite";
  const ecoMode = claudeLite || req.strategy === "eco_upstream";
  const claudeTierCap = claudeLite
    ? req.claudeMaxTier === "sonnet" || req.claudeMaxTier === "opus"
      ? "sonnet"
      : "haiku"
    : req.strategy === "eco_upstream" || (req.claudePressurePct || 0) >= 50
      ? "sonnet"
      : "opus";

  const claudeHealthy = Boolean(req.claudeEnabled) && !req.claudeCooldown;
  const chatgptHealthy = Boolean(req.chatgptEnabled) && !req.chatgptCooldown;

  let claudeAllowed = false;
  let claudeMaxWorkers = 0;
  if (claudeHealthy) {
    if (claudeLite) {
      if ((req.claudeMaxSharePct ?? 20) > 0 && !(complexity === "low" && chatgptHealthy) && !((req.claudePressurePct || 0) >= 70 && chatgptHealthy)) {
        claudeAllowed = true;
        claudeMaxWorkers = 1;
      }
    } else {
      claudeAllowed = true;
      claudeMaxWorkers = resolvedExecMode === "swarm" ? ((req.claudePressurePct || 0) >= 60 ? 1 : 2) : 1;
    }
  }

  const recommendedContextBudgetTokens = claudeLite ? 1800 : ecoMode ? 2400 : complexity === "high" ? 5200 : 3400;
  const juryMode = resolvedExecMode !== "swarm" ? "off" : claudeLite || ecoMode ? (chatgptHealthy ? "lite_chatgpt" : "off") : "cross_swarm";
  const estimatedSavingsPct = claudeLite ? (claudeAllowed ? 72 : 85) : req.strategy === "eco_upstream" ? 62 : req.strategy === "smart_balance" ? 38 : 15;

  return {
    resolvedExecMode,
    primaryDomain,
    secondaryDomain,
    complexity,
    claudeAllowed,
    claudeMaxWorkers,
    claudeTierCap,
    claudeBlockImplicitWake: claudeLite,
    chatgptWorkers: chatgptHealthy ? (resolvedExecMode === "swarm" ? 2 : 1) : 0,
    recommendedContextBudgetTokens,
    juryMode,
    estimatedSavingsPct,
    rationale: claudeLite
      ? `Claude-Lite Guardian actif (plafond ${claudeTierCap}, max ${claudeMaxWorkers} agent Claude, contexte ≤ ${recommendedContextBudgetTokens} tok, jury=${juryMode}).`
      : `Stratégie ${req.strategy} · complexité ${complexity} · budget contexte ${recommendedContextBudgetTokens} tok.`,
  };
}

function jsCacheKey(p) {
  const normPrompt = String(p.prompt || "").replace(/\s+/g, " ").trim();
  const h = (s) => crypto.createHash("sha256").update(String(s || "")).digest("hex");
  const material = [
    "v10-cache-1",
    String(p.provider || "").trim().toLowerCase(),
    String(p.model || "").trim().toLowerCase(),
    String(p.effort || "").trim().toLowerCase(),
    h(String(p.roleHeader || "").trim()),
    h(normPrompt),
    `${String(p.contextHash || "").trim()}::${String(p.workspaceFp || "").trim()}`,
  ].join("|");
  return { key: h(material) };
}

function jsScanWorkspace({ cwd = "", maxFiles = 120 }) {
  if (!cwd || !fs.existsSync(cwd)) {
    return { fingerprint: "missing", fileCount: 0, symbolsExtracted: 0, languages: {}, compactMap: "" };
  }
  try {
    const entries = fs
      .readdirSync(cwd, { withFileTypes: true })
      .filter((e) => !e.name.startsWith(".") && !["node_modules", "target", "dist", "data"].includes(e.name))
      .slice(0, Math.min(35, maxFiles));
    const names = entries.map((e) => (e.isDirectory() ? `${e.name}/` : e.name));
    const fp = crypto.createHash("sha256").update(names.join("|")).digest("hex").slice(0, 24);
    return {
      fingerprint: fp,
      fileCount: entries.length,
      symbolsExtracted: 0,
      languages: {},
      compactMap: `Repo Map (${entries.length} top entries):\n- ${names.join("\n- ")}`,
    };
  } catch {
    return { fingerprint: "err", fileCount: 0, symbolsExtracted: 0, languages: {}, compactMap: "" };
  }
}

// ---------- PERSISTENT RUST SIDECAR CLIENT ----------
class RustCoreBridge {
  constructor() {
    this.binPath = findRustBinary();
    this.proc = null;
    this.buffer = "";
    this.nextId = 1;
    this.pending = new Map();
    this.crashes = 0;
    this.ready = false;
    this.telemetry = {
      engine: this.binPath ? "rust-pending" : "js-fallback",
      binaryPath: this.binPath,
      version: SERVER_VERSION,
      calls: 0,
      totalLatencyUs: 0,
      avgLatencyMs: 0,
      lastLatencyUs: 0,
    };
  }

  ensureStarted() {
    if (!this.binPath || this.crashes >= 3) return false;
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) return true;

    try {
      const child = spawn(this.binPath, ["serve"], {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
      this.proc = child;
      this.buffer = "";

      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk) => {
        this.buffer += chunk;
        let idx;
        while ((idx = this.buffer.indexOf("\n")) !== -1) {
          const line = this.buffer.slice(0, idx).trim();
          this.buffer = this.buffer.slice(idx + 1);
          if (!line) continue;
          try {
            const msg = JSON.parse(line);
            const entry = this.pending.get(msg.id);
            if (entry) {
              clearTimeout(entry.timer);
              this.pending.delete(msg.id);
              if (msg.ok) entry.resolve(msg.result);
              else entry.reject(new Error(msg.error || "Rust core error"));
            }
          } catch {
            // ignore malformed line
          }
        }
      });

      child.on("exit", () => {
        this.ready = false;
        this.proc = null;
        this.crashes++;
        for (const [, entry] of this.pending) {
          clearTimeout(entry.timer);
          entry.reject(new Error("teammates-core exited"));
        }
        this.pending.clear();
      });

      child.on("error", (err) => {
        logErr("Rust core spawn error:", err.message);
        this.ready = false;
        this.proc = null;
        this.crashes++;
      });

      if (typeof child.unref === "function") child.unref();
      this.telemetry.engine = "rust";
      this.ready = true;
      return true;
    } catch (err) {
      logErr("Failed to start Rust core:", err.message);
      this.crashes++;
      return false;
    }
  }

  async call(cmd, params = {}, timeoutMs = 4500) {
    if (this.ensureStarted()) {
      const id = this.nextId++;
      try {
        const res = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            this.pending.delete(id);
            reject(new Error(`Rust core timeout on ${cmd}`));
          }, timeoutMs);
          this.pending.set(id, { resolve, reject, timer });
          this.proc.stdin.write(`${JSON.stringify({ id, cmd, params })}\n`);
        });
        const us = Number(res?.elapsedUs) || 0;
        this.telemetry.engine = "rust";
        this.telemetry.calls += 1;
        this.telemetry.lastLatencyUs = us;
        this.telemetry.totalLatencyUs += us;
        this.telemetry.avgLatencyMs = Math.round((this.telemetry.totalLatencyUs / this.telemetry.calls / 1000) * 100) / 100;
        return res;
      } catch (err) {
        logErr(`Rust core fallback for ${cmd}:`, err.message);
      }
    }

    this.telemetry.engine = "js-fallback";
    return this.fallback(cmd, params);
  }

  fallback(cmd, params) {
    switch (cmd) {
      case "ping":
        return { engine: "js-fallback", version: SERVER_VERSION, ok: true, elapsedUs: 50 };
      case "estimate_tokens":
        return { tokens: jsEstimateTokens(params.text, params.calibration), chars: String(params.text || "").length };
      case "pack_context":
        return jsPackContext(params);
      case "scan_workspace":
        return jsScanWorkspace(params);
      case "route":
        return jsSolveRoute(params);
      case "cache_key":
        return jsCacheKey(params);
      case "cache_get":
        return { hit: false };
      case "cache_put":
        return { stored: false };
      case "cache_clear":
        return { removed: 0 };
      case "cache_stats":
        return { entries: 0, hits: 0, bytes: 0 };
      case "cache_find_similar":
        return { found: false };
      case "simhash":
        return { simhash: "0000000000000000", hamming: 64, jaccard: 0, polaritySafe: false };
      default:
        return {};
    }
  }

  getTelemetry() {
    const binInfo = findRustBinaryInfo();
    return {
      ...this.telemetry,
      provenance: this.telemetry.engine === "rust" ? binInfo.provenance : "js_fallback",
      integrityStatus: binInfo.integrityStatus,
      binaryPath: binInfo.path,
    };
  }

  shutdown() {
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.stdin.end();
        this.proc.kill();
      } catch {
        // ignore
      }
    }
  }
}

export const rustCore = new RustCoreBridge();
