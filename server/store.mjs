import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  ALL_AGENTS,
  BUCKET_MS,
  CLAUDE_LITE_DEFAULTS,
  DEFAULT_ROLES,
  DEFAULT_SKILL_MATRIX,
  DOMAINS,
  ECO_DEFAULTS,
  FIVE_HOURS_MS,
  LOCAL_LLM_DEFAULTS,
  MAX_HISTORY,
  QUOTA_COOLDOWN_MS,
  SUBAGENTS,
  VALID_CLAUDE_TIERS,
  VALID_COMPRESSIONS,
  VALID_EFFORTS,
  VALID_EXEC_MODES,
  VALID_LOAD_STRATEGIES,
  VALID_MODES,
  VERIFICATION_DEFAULTS,
  logErr,
  resolveDataDir,
} from "./constants.mjs";

export const DATA_DIR = resolveDataDir();
export const CONFIG_FILE = path.join(DATA_DIR, "projects.json");
export const RUNS_DIR = path.join(DATA_DIR, "runs");
export const CACHE_DIR = path.join(DATA_DIR, "cache");
export const ACTIVE_SESSION_FILE = path.join(DATA_DIR, "active_session.json");

// In-memory atomic quota reservations before parallel CLI calls settle
const pendingReservations = { chatgpt: 0, claude: 0 };

export function reserveQuotaUnits(provider, units) {
  if (provider === "chatgpt" || provider === "claude") {
    pendingReservations[provider] = Math.max(0, (pendingReservations[provider] || 0) + units);
  }
}

export function releaseQuotaUnits(provider, units) {
  if (provider === "chatgpt" || provider === "claude") {
    pendingReservations[provider] = Math.max(0, (pendingReservations[provider] || 0) - units);
  }
}

export function getReservedQuotaUnits(provider) {
  return pendingReservations[provider] || 0;
}

export function normalizePathKey(p) {
  if (!p) return "";
  return path.resolve(p).replace(/\\/g, "/").toLowerCase().replace(/\/+$/, "");
}

export function cloneDefaultMatrix() {
  return JSON.parse(JSON.stringify(DEFAULT_SKILL_MATRIX));
}

export function sanitizeSkillMatrix(raw) {
  const out = cloneDefaultMatrix();
  if (!raw || typeof raw !== "object") return out;
  for (const agent of ALL_AGENTS) {
    if (!raw[agent] || typeof raw[agent] !== "object") continue;
    for (const d of DOMAINS) {
      const v = Number(raw[agent][d.id]);
      if (Number.isFinite(v)) out[agent][d.id] = Math.max(35, Math.min(99, Math.round(v)));
    }
  }
  return out;
}

export function sanitizeTierModels(rawTier, legacyModels) {
  const cleanVal = (v) => {
    const s = String(v ?? "").trim();
    return !s ? "auto" : s;
  };
  return {
    gemini: {
      master: cleanVal(rawTier?.gemini?.master ?? "auto"),
      worker: cleanVal(rawTier?.gemini?.worker ?? "auto"),
    },
    chatgpt: {
      master: cleanVal(rawTier?.chatgpt?.master ?? legacyModels?.chatgpt ?? "auto"),
      worker: cleanVal(rawTier?.chatgpt?.worker ?? "auto"),
    },
    claude: {
      master: cleanVal(rawTier?.claude?.master ?? legacyModels?.claude ?? "auto"),
      worker: cleanVal(rawTier?.claude?.worker ?? "auto"),
    },
  };
}

export function sanitizeClaudeLite(raw, fallback = CLAUDE_LITE_DEFAULTS) {
  const src = raw && typeof raw === "object" ? raw : {};
  const base = fallback || CLAUDE_LITE_DEFAULTS;
  const maxShareRaw = Number(src.maxSharePct ?? base.maxSharePct ?? 25);
  const maxCtxRaw = Number(src.maxContextTokens ?? base.maxContextTokens ?? 1800);
  return {
    enabled: typeof src.enabled === "boolean" ? src.enabled : (base.enabled ?? true),
    maxTier: VALID_CLAUDE_TIERS.includes(src.maxTier) ? src.maxTier : base.maxTier || "sonnet",
    workerTier: VALID_CLAUDE_TIERS.includes(src.workerTier) ? src.workerTier : base.workerTier || "haiku",
    maxSharePct: Number.isFinite(maxShareRaw) ? Math.max(0, Math.min(100, Math.round(maxShareRaw))) : 25,
    blockImplicitWake: typeof src.blockImplicitWake === "boolean" ? src.blockImplicitWake : (base.blockImplicitWake ?? true),
    maxContextTokens: Number.isFinite(maxCtxRaw) ? Math.max(600, Math.min(8000, Math.round(maxCtxRaw))) : 1800,
  };
}

export function sanitizeEcoConfig(raw, fallback = ECO_DEFAULTS) {
  const src = raw && typeof raw === "object" ? raw : {};
  const base = fallback || ECO_DEFAULTS;
  const ttlRaw = Number(src.cacheTtlSecs ?? base.cacheTtlSecs ?? 1800);
  const ctxRaw = Number(src.maxContextTokens ?? base.maxContextTokens ?? 2800);
  return {
    compression: VALID_COMPRESSIONS.includes(src.compression) ? src.compression : base.compression || "balanced",
    cacheEnabled: typeof src.cacheEnabled === "boolean" ? src.cacheEnabled : (base.cacheEnabled ?? true),
    cacheTtlSecs: Number.isFinite(ttlRaw) ? Math.max(60, Math.min(86400, Math.round(ttlRaw))) : 1800,
    maxContextTokens: Number.isFinite(ctxRaw) ? Math.max(800, Math.min(16000, Math.round(ctxRaw))) : 2800,
  };
}

export function sanitizeLocalLlmConfig(raw, fallback = LOCAL_LLM_DEFAULTS) {
  const src = raw && typeof raw === "object" ? raw : {};
  const base = fallback || LOCAL_LLM_DEFAULTS;
  const ep = String(src.endpoint ?? base.endpoint ?? "http://127.0.0.1:1234/v1").trim();
  const safeEp = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(ep) ? ep : "http://127.0.0.1:1234/v1";
  return {
    enabled: typeof src.enabled === "boolean" ? src.enabled : (base.enabled ?? false),
    endpoint: safeEp,
    model: String(src.model ?? base.model ?? "auto").trim().slice(0, 80) || "auto",
    useForSummaries: typeof src.useForSummaries === "boolean" ? src.useForSummaries : (base.useForSummaries ?? true),
    useForDebateRollup: typeof src.useForDebateRollup === "boolean" ? src.useForDebateRollup : (base.useForDebateRollup ?? true),
  };
}

export function sanitizeVerificationConfig(raw, fallback = VERIFICATION_DEFAULTS) {
  const src = raw && typeof raw === "object" ? raw : {};
  const base = fallback || VERIFICATION_DEFAULTS;
  const toRaw = Number(src.timeoutSec ?? base.timeoutSec ?? 90);
  return {
    enabled: typeof src.enabled === "boolean" ? src.enabled : (base.enabled ?? false),
    command: String(src.command ?? base.command ?? "").trim().slice(0, 180),
    timeoutSec: Number.isFinite(toRaw) ? Math.max(10, Math.min(300, Math.round(toRaw))) : 90,
  };
}

export function defaultProject(name = "Global", projectPath = "") {
  return {
    id: crypto.randomUUID(),
    name,
    path: projectPath,
    members: { gemini: true, chatgpt: true, claude: true },
    leader: "gemini",
    geminiZeroToken: false,
    execMode: "auto",
    mode: "multiswarm",
    autoAssign: true,
    autoJudge: true,
    autoAdapt: true,
    qualityThreshold: 8.0,
    includeWorkspaceContext: true,
    roles: { ...DEFAULT_ROLES },
    models: { chatgpt: "", claude: "" },
    tierModels: {
      gemini: { master: "auto", worker: "auto" },
      chatgpt: { master: "auto", worker: "auto" },
      claude: { master: "auto", worker: "auto" },
    },
    selectedTarget: {
      id: "team:auto",
      group: "team",
      provider: "team",
      model: "auto",
      label: "Teammates Auto",
      effort: "medium",
    },
    effort: "medium",
    loadStrategy: "claude_lite",
    approvalMode: "auto", // "auto" | "gate" (Human-in-the-Loop validation before CLI execution)
    worktreeMode: false, // Isolated parallel Git worktrees when allowWrite is ON
    autoRelayOnStop: false, // Strictly opt-in Stop hook continuation / quota relay
    claudeLite: { ...CLAUDE_LITE_DEFAULTS },
    eco: { ...ECO_DEFAULTS },
    localLlm: { ...LOCAL_LLM_DEFAULTS },
    verification: { ...VERIFICATION_DEFAULTS },
    failover: true,
    failoverOrder: ["chatgpt", "gemini", "claude"],
    crossReview: true,
    allowReadTools: false,
    allowWrite: false,
    instructions: "",
    memory: [
      {
        id: crypto.randomUUID(),
        title: "Standard Qualité & Économie",
        tag: "convention",
        content: "Code typé, modulaire, concis et vérifié. Protéger le quota Claude en priorisant ChatGPT/Gemini sur les tâches lourdes.",
        createdAt: new Date().toISOString(),
      },
    ],
    skillMatrix: cloneDefaultMatrix(),
    updatedAt: new Date().toISOString(),
  };
}

export function sanitizeProject(proj, existing = null) {
  const base = existing || defaultProject(proj.name || "Nouveau projet", proj.path || "");
  const members = {
    gemini: proj.members?.gemini ?? base.members?.gemini ?? true,
    chatgpt: proj.members?.chatgpt ?? base.members?.chatgpt ?? true,
    claude: proj.members?.claude ?? base.members?.claude ?? true,
  };
  if (!members.gemini && !members.chatgpt && !members.claude) members.gemini = true;
  const activeMembers = ALL_AGENTS.filter((a) => members[a]);
  let leader = ALL_AGENTS.includes(proj.leader) ? proj.leader : base.leader;
  if (!members[leader]) leader = activeMembers[0];

  const rawOrder = Array.isArray(proj.failoverOrder)
    ? proj.failoverOrder
    : base.failoverOrder || ["chatgpt", "gemini", "claude"];
  const failoverOrder = [
    ...rawOrder.filter((a) => ALL_AGENTS.includes(a)),
    ...ALL_AGENTS.filter((a) => !rawOrder.includes(a)),
  ];

  const mode = VALID_MODES.includes(proj.mode) ? proj.mode : VALID_MODES.includes(base.mode) ? base.mode : "multiswarm";
  const effort = VALID_EFFORTS.includes(proj.effort) ? proj.effort : VALID_EFFORTS.includes(base.effort) ? base.effort : "medium";
  const thresholdRaw = Number(proj.qualityThreshold ?? base.qualityThreshold ?? 8.0);
  const qualityThreshold = Number.isFinite(thresholdRaw) ? Math.max(5.0, Math.min(9.8, Math.round(thresholdRaw * 10) / 10)) : 8.0;

  const memorySrc = Array.isArray(proj.memory) ? proj.memory : Array.isArray(base.memory) ? base.memory : [];
  const memory = memorySrc
    .filter((m) => m && (m.content || m.title))
    .slice(0, 40)
    .map((m) => ({
      id: m.id || crypto.randomUUID(),
      title: String(m.title || "Note").trim().slice(0, 80),
      tag: String(m.tag || "decision").trim().slice(0, 24),
      content: String(m.content || "").trim().slice(0, 1200),
      createdAt: m.createdAt || new Date().toISOString(),
    }));

  const execMode = VALID_EXEC_MODES.includes(proj.execMode) ? proj.execMode : VALID_EXEC_MODES.includes(base.execMode) ? base.execMode : "auto";

  let cleanName = String(proj.name ?? base.name ?? "Global").trim() || "Global";
  let cleanPath = String(proj.path ?? base.path ?? "").trim();

  const loadStrategy = VALID_LOAD_STRATEGIES.includes(proj.loadStrategy)
    ? proj.loadStrategy
    : VALID_LOAD_STRATEGIES.includes(base.loadStrategy)
      ? base.loadStrategy
      : "claude_lite";

  const claudeLite = sanitizeClaudeLite(proj.claudeLite, base.claudeLite);
  // Keep strategy and claudeLite.enabled synchronized when user explicitly toggles strategy
  if (proj.loadStrategy === "claude_lite" && proj.claudeLite === undefined) {
    claudeLite.enabled = true;
  }

  return {
    id: existing?.id || proj.id || crypto.randomUUID(),
    name: cleanName,
    path: cleanPath,
    members,
    leader,
    geminiZeroToken: typeof proj.geminiZeroToken === "boolean" ? proj.geminiZeroToken : (base.geminiZeroToken ?? false),
    execMode,
    mode,
    autoAssign: typeof proj.autoAssign === "boolean" ? proj.autoAssign : (base.autoAssign ?? true),
    autoJudge: typeof proj.autoJudge === "boolean" ? proj.autoJudge : (base.autoJudge ?? true),
    autoAdapt: typeof proj.autoAdapt === "boolean" ? proj.autoAdapt : (base.autoAdapt ?? true),
    qualityThreshold,
    includeWorkspaceContext: typeof proj.includeWorkspaceContext === "boolean" ? proj.includeWorkspaceContext : (base.includeWorkspaceContext ?? true),
    roles: {
      gemini: String(proj.roles?.gemini ?? base.roles?.gemini ?? DEFAULT_ROLES.gemini).trim(),
      chatgpt: String(proj.roles?.chatgpt ?? base.roles?.chatgpt ?? DEFAULT_ROLES.chatgpt).trim(),
      claude: String(proj.roles?.claude ?? base.roles?.claude ?? DEFAULT_ROLES.claude).trim(),
    },
    models: {
      chatgpt: typeof proj.models?.chatgpt === "string" ? proj.models.chatgpt.trim() : "",
      claude: typeof proj.models?.claude === "string" ? proj.models.claude.trim() : "",
    },
    tierModels: sanitizeTierModels(proj.tierModels ?? base.tierModels, proj.models ?? base.models),
    selectedTarget:
      proj.selectedTarget && typeof proj.selectedTarget === "object" && proj.selectedTarget.id
        ? {
            id: String(proj.selectedTarget.id).slice(0, 80),
            group: ["team", "chatgpt", "claude"].includes(proj.selectedTarget.group) ? proj.selectedTarget.group : "team",
            provider: ["team", "chatgpt", "claude"].includes(proj.selectedTarget.provider) ? proj.selectedTarget.provider : "team",
            model: String(proj.selectedTarget.model || "auto").trim().slice(0, 64),
            label: String(proj.selectedTarget.label || "Teammates Auto").trim().slice(0, 64),
            effort: VALID_EFFORTS.includes(proj.selectedTarget.effort) ? proj.selectedTarget.effort : effort,
          }
        : base.selectedTarget || { id: "team:auto", group: "team", provider: "team", model: "auto", label: "Teammates Auto", effort },
    effort,
    loadStrategy,
    approvalMode: ["auto", "gate"].includes(proj.approvalMode)
      ? proj.approvalMode
      : ["auto", "gate"].includes(base.approvalMode)
        ? base.approvalMode
        : "auto",
    worktreeMode: typeof proj.worktreeMode === "boolean" ? proj.worktreeMode : (base.worktreeMode ?? false),
    autoRelayOnStop: typeof proj.autoRelayOnStop === "boolean" ? proj.autoRelayOnStop : (base.autoRelayOnStop ?? false),
    claudeLite,
    eco: sanitizeEcoConfig(proj.eco, base.eco),
    localLlm: sanitizeLocalLlmConfig(proj.localLlm, base.localLlm),
    verification: sanitizeVerificationConfig(proj.verification, base.verification),
    failover: typeof proj.failover === "boolean" ? proj.failover : (base.failover ?? true),
    failoverOrder,
    crossReview: typeof proj.crossReview === "boolean" ? proj.crossReview : (base.crossReview ?? true),
    allowReadTools: typeof proj.allowReadTools === "boolean" ? proj.allowReadTools : (base.allowReadTools ?? false),
    allowWrite: typeof proj.allowWrite === "boolean" ? proj.allowWrite : (base.allowWrite ?? false),
    instructions: String(proj.instructions ?? base.instructions ?? "").trim(),
    memory,
    skillMatrix: sanitizeSkillMatrix(proj.skillMatrix ?? base.skillMatrix),
    updatedAt: new Date().toISOString(),
  };
}

export function defaultHealth() {
  return {
    gemini: { status: "ok", until: null, reason: null, updatedAt: null },
    chatgpt: { status: "ok", until: null, reason: null, updatedAt: null },
    claude: { status: "ok", until: null, reason: null, updatedAt: null },
  };
}

export function defaultSavingsLedger() {
  return {
    tokensSavedByCompression: 0,
    tokensSavedByCache: 0,
    tokensSavedByClaudeLite: 0,
    tokensSavedByCliIsolation: 0,
    tokensSavedByPromptCache: 0,
    cacheHits: 0,
    cacheMisses: 0,
    claudeDowngrades: 0,
    claudeCallsOffloaded: 0,
    singleflightCoalesced: 0,
    tokenCalibration: 1.0,
    estimatedUsdSaved: 0,
  };
}

export function normalizeSavingsLedger(raw) {
  const base = defaultSavingsLedger();
  if (!raw || typeof raw !== "object") return base;
  const comp = Number(raw.tokensSavedByCompression) || 0;
  const cache = Number(raw.tokensSavedByCache) || 0;
  const lite = Number(raw.tokensSavedByClaudeLite) || 0;
  const iso = Number(raw.tokensSavedByCliIsolation) || 0;
  const pcache = Number(raw.tokensSavedByPromptCache) || 0;
  const totalSaved = comp + cache + lite + iso + Math.round(pcache * 0.9);
  // Conservative blended API equivalent (~$6 / 1M tokens across frontier models)
  const usd = Math.round((totalSaved / 1_000_000) * 6.0 * 1000) / 1000;
  const cal = Number(raw.tokenCalibration);
  return {
    tokensSavedByCompression: comp,
    tokensSavedByCache: cache,
    tokensSavedByClaudeLite: lite,
    tokensSavedByCliIsolation: iso,
    tokensSavedByPromptCache: pcache,
    cacheHits: Number(raw.cacheHits) || 0,
    cacheMisses: Number(raw.cacheMisses) || 0,
    claudeDowngrades: Number(raw.claudeDowngrades) || 0,
    claudeCallsOffloaded: Number(raw.claudeCallsOffloaded) || 0,
    singleflightCoalesced: Number(raw.singleflightCoalesced) || 0,
    tokenCalibration: Number.isFinite(cal) && cal >= 0.5 && cal <= 2.0 ? Math.round(cal * 1000) / 1000 : 1.0,
    estimatedUsdSaved: usd,
  };
}

export function defaultUsageStats() {
  return {
    chatgpt: { calls: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, lastModel: null, lastCallAt: null, buckets5h: {}, window5hUnits: 0, pressure5hPct: 0, reservedUnits: 0 },
    claude: { calls: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, lastModel: null, lastCallAt: null, buckets5h: {}, window5hUnits: 0, pressure5hPct: 0, reservedUnits: 0 },
  };
}

export function estimateQuotaWeight(modelName, outputTokens = 0) {
  const m = String(modelName || "").toLowerCase();
  let base = 1.0;
  if (m.includes("opus") || m === "o3") base = 3.2;
  else if (m.includes("mini") || m.includes("haiku") || m.includes("reserve")) base = 0.3;
  else if (m.includes("codex") || m.includes("sol")) base = 0.7;
  // Blend with actual observed output volume so short replies weigh less than 4k-token essays
  const volFactor = outputTokens > 0 ? Math.max(0.5, Math.min(2.5, outputTokens / 800)) : 1.0;
  return Math.round(base * volFactor * 100) / 100;
}

/**
 * 300-minute rolling bucket tracker (replaces v9's 120-event truncated list).
 * Each key in `buckets5h` is `Math.floor(ts / 60000)`.
 */
export function normalizeUsageStats(raw) {
  const base = defaultUsageStats();
  if (!raw || typeof raw !== "object") return base;
  const minMinuteKey = Math.floor((Date.now() - FIVE_HOURS_MS) / BUCKET_MS);

  for (const k of ["chatgpt", "claude"]) {
    const s = raw[k];
    if (!s || typeof s !== "object") continue;

    const cleanBuckets = {};
    // Migrate legacy v9 events5h seamlessly if present
    if (Array.isArray(s.events5h)) {
      for (const e of s.events5h) {
        if (!e || !Number(e.ts)) continue;
        const mk = Math.floor(Number(e.ts) / BUCKET_MS);
        if (mk >= minMinuteKey) {
          cleanBuckets[mk] = Math.round(((cleanBuckets[mk] || 0) + (Number(e.units) || 1)) * 100) / 100;
        }
      }
    }
    if (s.buckets5h && typeof s.buckets5h === "object") {
      for (const [mkStr, val] of Object.entries(s.buckets5h)) {
        const mk = Number(mkStr);
        if (Number.isFinite(mk) && mk >= minMinuteKey && Number(val) > 0) {
          cleanBuckets[mk] = Math.round(Number(val) * 100) / 100;
        }
      }
    }

    const reserved = getReservedQuotaUnits(k);
    const units = Math.round((Object.values(cleanBuckets).reduce((a, b) => a + b, 0) + reserved) * 10) / 10;
    base[k] = {
      calls: Number(s.calls) || 0,
      inputTokens: Number(s.inputTokens) || 0,
      outputTokens: Number(s.outputTokens) || 0,
      cachedTokens: Number(s.cachedTokens) || 0,
      totalTokens: Number(s.totalTokens) || 0,
      lastModel: s.lastModel || null,
      lastCallAt: s.lastCallAt || null,
      buckets5h: cleanBuckets,
      window5hUnits: units,
      reservedUnits: Math.round(reserved * 10) / 10,
      pressure5hPct: Math.min(100, Math.round(units * 4.5)),
    };
  }
  return base;
}

export function normalizeHealth(raw) {
  const h = defaultHealth();
  const now = Date.now();
  for (const agent of ALL_AGENTS) {
    const entry = raw?.[agent];
    if (entry && entry.status === "quota_limited") {
      const untilMs = entry.until ? Date.parse(entry.until) : 0;
      if (untilMs && untilMs > now) {
        h[agent] = {
          status: "quota_limited",
          until: entry.until,
          reason: entry.reason || "Limite de tokens atteinte",
          updatedAt: entry.updatedAt || null,
        };
      }
    }
  }
  return h;
}

export function atomicWriteJson(filePath, dataObj) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const payload = JSON.stringify(dataObj, null, 2);
  const tmpFile = `${filePath}.${process.pid}.${crypto.randomUUID().slice(0, 6)}.tmp`;
  try {
    fs.writeFileSync(tmpFile, payload, "utf8");
    try {
      fs.renameSync(tmpFile, filePath);
      return;
    } catch {
      fs.writeFileSync(filePath, payload, "utf8");
    }
  } finally {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore
    }
  }
}

export function loadStore() {
  const exists = fs.existsSync(CONFIG_FILE);
  if (exists) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
        if (parsed && Array.isArray(parsed.projects) && parsed.projects.length > 0) {
          const projects = parsed.projects.map((p) => sanitizeProject(p, p));
          const activeId = projects.some((p) => p.id === parsed.activeProjectId) ? parsed.activeProjectId : projects[0].id;
          return {
            activeProjectId: activeId,
            projects,
            health: normalizeHealth(parsed.health),
            usageStats: normalizeUsageStats(parsed.usageStats),
            savings: normalizeSavingsLedger(parsed.savings),
            history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY) : [],
          };
        }
      } catch (err) {
        if (attempt === 1) logErr("Transient read error on projects.json:", err.message);
      }
    }
    const memFallback = defaultProject();
    return {
      activeProjectId: memFallback.id,
      projects: [memFallback],
      health: defaultHealth(),
      usageStats: defaultUsageStats(),
      savings: defaultSavingsLedger(),
      history: [],
    };
  }
  const initial = defaultProject();
  const store = {
    activeProjectId: initial.id,
    projects: [initial],
    health: defaultHealth(),
    usageStats: defaultUsageStats(),
    savings: defaultSavingsLedger(),
    history: [],
  };
  saveStore(store);
  return store;
}

export function saveStore(store) {
  try {
    atomicWriteJson(CONFIG_FILE, store);
  } catch (err) {
    logErr("Failed to save projects.json:", err.message);
  }
}

export function recordCliUsage(provider, usage, estimatedInputTokens = 0) {
  if (!["chatgpt", "claude"].includes(provider) || !usage) return;
  const store = loadStore();
  store.usageStats = normalizeUsageStats(store.usageStats);
  const entry = store.usageStats[provider];
  entry.calls += 1;
  entry.inputTokens += Number(usage.inputTokens) || 0;
  entry.outputTokens += Number(usage.outputTokens) || 0;
  entry.cachedTokens += Number(usage.cachedTokens) || 0;
  entry.totalTokens += Number(usage.totalTokens) || 0;
  if (usage.actualModel) entry.lastModel = usage.actualModel;
  entry.lastCallAt = new Date().toISOString();

  const mk = Math.floor(Date.now() / BUCKET_MS);
  const weight = estimateQuotaWeight(usage.actualModel, Number(usage.outputTokens) || 0);
  entry.buckets5h[mk] = Math.round(((entry.buckets5h[mk] || 0) + weight) * 100) / 100;

  // Calibrate token estimator gently via EMA when real input tokens are observed
  const observedIn = (Number(usage.inputTokens) || 0) + (Number(usage.cachedTokens) || 0);
  if (estimatedInputTokens >= 50 && observedIn >= 50) {
    const ratio = Math.max(0.6, Math.min(1.6, observedIn / estimatedInputTokens));
    store.savings.tokenCalibration = Math.round((store.savings.tokenCalibration * 0.85 + ratio * 0.15) * 1000) / 1000;
  }

  store.usageStats = normalizeUsageStats(store.usageStats);
  saveStore(store);
}

export function recordSavings(delta = {}) {
  const store = loadStore();
  const s = normalizeSavingsLedger(store.savings);
  s.tokensSavedByCompression += Number(delta.compressionTokens) || 0;
  s.tokensSavedByCache += Number(delta.cacheTokens) || 0;
  s.tokensSavedByClaudeLite += Number(delta.claudeLiteTokens) || 0;
  s.tokensSavedByCliIsolation += Number(delta.cliIsolationTokens) || 0;
  s.tokensSavedByPromptCache += Number(delta.promptCacheTokens) || 0;
  s.cacheHits += Number(delta.cacheHits) || 0;
  s.cacheMisses += Number(delta.cacheMisses) || 0;
  s.claudeDowngrades += Number(delta.claudeDowngrades) || 0;
  s.claudeCallsOffloaded += Number(delta.claudeCallsOffloaded) || 0;
  s.singleflightCoalesced += Number(delta.singleflightCoalesced) || 0;
  store.savings = normalizeSavingsLedger(s);
  saveStore(store);
}

export function markAgentQuotaLimited(agent, reason) {
  if (!ALL_AGENTS.includes(agent) || agent === "gemini") return;
  const store = loadStore();
  store.health[agent] = {
    status: "quota_limited",
    until: new Date(Date.now() + QUOTA_COOLDOWN_MS).toISOString(),
    reason: String(reason || "Limite de tokens/quota atteinte").slice(0, 220),
    updatedAt: new Date().toISOString(),
  };
  saveStore(store);
}

export function markAgentHealthy(agent) {
  if (!ALL_AGENTS.includes(agent)) return;
  const store = loadStore();
  if (store.health[agent]?.status !== "ok") {
    store.health[agent] = { status: "ok", until: null, reason: null, updatedAt: new Date().toISOString() };
    saveStore(store);
  }
}

export function isAgentInCooldown(store, agent) {
  const entry = store.health?.[agent];
  if (!entry || entry.status !== "quota_limited") return false;
  const untilMs = entry.until ? Date.parse(entry.until) : 0;
  return untilMs > Date.now();
}

export function updateSkillRating(projectId, agent, domainId, scoreOut10) {
  if (!ALL_AGENTS.includes(agent) || !Number.isFinite(scoreOut10)) return;
  const store = loadStore();
  const proj = store.projects.find((p) => p.id === projectId);
  if (!proj) return;
  const dId = DOMAINS.some((d) => d.id === domainId) ? domainId : "implementation";
  const current = proj.skillMatrix?.[agent]?.[dId] ?? DEFAULT_SKILL_MATRIX[agent][dId];
  const target = Math.max(40, Math.min(99, scoreOut10 * 10));
  proj.skillMatrix[agent][dId] = Math.max(40, Math.min(99, Math.round(current * 0.82 + target * 0.18)));
  saveStore(store);
}

export function recordHistory(entry) {
  const store = loadStore();
  store.history.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...entry,
  });
  store.history = store.history.slice(0, MAX_HISTORY);
  saveStore(store);
}

export function resolveProjectForCwd(store, cwd) {
  if (cwd) {
    const key = normalizePathKey(cwd);
    const matched = store.projects.find((p) => p.path && normalizePathKey(p.path) === key);
    if (matched) return matched;
  }
  return store.projects.find((p) => p.id === store.activeProjectId) || store.projects[0];
}

// ---------- SESSION RUNS & LEASES ----------
export function sanitizeSessionId(rawId) {
  const clean = String(rawId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 72);
  return clean || null;
}

export function saveActiveSessionPointer(sessionId, cwd = "") {
  const sid = sanitizeSessionId(sessionId);
  if (!sid || sid.startsWith("disc-")) return;
  try {
    atomicWriteJson(ACTIVE_SESSION_FILE, {
      sessionId: sid,
      cwd: String(cwd || ""),
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // ignore
  }
}

export function getRunFilePath(sessionId) {
  const sid = sanitizeSessionId(sessionId) || "default";
  return path.join(RUNS_DIR, `${sid}.json`);
}

export function getLockFilePath(sessionId) {
  const sid = sanitizeSessionId(sessionId) || "default";
  return path.join(RUNS_DIR, `${sid}.lock`);
}

export function isSessionLeaseAlive(sessionId, maxAgeMs = 40000) {
  try {
    const lp = getLockFilePath(sessionId);
    if (!fs.existsSync(lp)) return false;
    const st = fs.statSync(lp);
    return Date.now() - st.mtimeMs < maxAgeMs;
  } catch {
    return false;
  }
}

export function acquireSessionLease(sessionId, ownerId) {
  const lp = getLockFilePath(sessionId);
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  if (isSessionLeaseAlive(sessionId, 40000)) return null;
  try {
    fs.writeFileSync(lp, JSON.stringify({ pid: process.pid, ownerId, ts: Date.now() }), "utf8");
  } catch {
    return null;
  }
  const hb = setInterval(() => {
    try {
      const now = new Date();
      fs.utimesSync(lp, now, now);
    } catch {
      // ignore
    }
  }, 8000);
  if (typeof hb.unref === "function") hb.unref();
  return () => {
    clearInterval(hb);
    try {
      if (fs.existsSync(lp)) fs.unlinkSync(lp);
    } catch {
      // ignore
    }
  };
}

/**
 * Pure read-only load of a session run! Never mutates quota or spawns background tasks.
 * Marks expired-lease runs with `stale: true` so the user can choose to resume explicitly.
 */
export function loadLiveRun(sessionId, realCodexDefault = "gpt-5.4") {
  if (!sessionId) return null;
  try {
    const fp = getRunFilePath(sessionId);
    if (fs.existsSync(fp)) {
      const parsed = JSON.parse(fs.readFileSync(fp, "utf8"));
      if (Array.isArray(parsed?.messages)) {
        for (const msg of parsed.messages) {
          if (msg && msg.actualModel === "codex-auto") msg.actualModel = realCodexDefault;
        }
      }
      if (parsed.status === "running") {
        const lastTs = Date.parse(parsed.updatedAt || parsed.startedAt || "");
        const leaseAlive = isSessionLeaseAlive(sessionId, 40000);
        parsed.stale = Boolean(!leaseAlive && lastTs && Date.now() - lastTs >= 45000);
      } else {
        parsed.stale = false;
      }
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveLiveRun(run) {
  if (!run) return;
  try {
    const sid = sanitizeSessionId(run.sessionId || run.runId) || "default";
    run.sessionId = sid;
    run.updatedAt = new Date().toISOString();
    atomicWriteJson(getRunFilePath(sid), run);
  } catch (err) {
    logErr("Failed to save session run:", err.message);
  }
}

export function deleteLiveRun(sessionId) {
  if (!sessionId) return;
  for (const fp of [getRunFilePath(sessionId), getLockFilePath(sessionId)]) {
    try {
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    } catch {
      // ignore
    }
  }
}

export function listRunSessions() {
  try {
    if (!fs.existsSync(RUNS_DIR)) return [];
    return fs
      .readdirSync(RUNS_DIR)
      .filter((f) => f.endsWith(".json"))
      .map((f) => {
        try {
          const data = JSON.parse(fs.readFileSync(path.join(RUNS_DIR, f), "utf8"));
          return {
            sessionId: data.sessionId || f.replace(/\.json$/, ""),
            title: data.plan?.goal?.title || data.prompt?.slice(0, 50) || "Session Swarm",
            status: data.status || "completed",
            messageCount: Array.isArray(data.messages) ? data.messages.length : 0,
            updatedAt: data.updatedAt || data.startedAt || "",
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .slice(0, 15);
  } catch {
    return [];
  }
}

export function resolveEffectiveSessionId(explicitSessionId) {
  const clean = sanitizeSessionId(explicitSessionId);
  if (clean) {
    saveActiveSessionPointer(clean);
    return clean;
  }
  try {
    if (fs.existsSync(ACTIVE_SESSION_FILE)) {
      const ptr = JSON.parse(fs.readFileSync(ACTIVE_SESSION_FILE, "utf8"));
      const ptrSid = sanitizeSessionId(ptr?.sessionId);
      if (ptrSid) return ptrSid;
    }
  } catch {
    // ignore
  }
  const recent = listRunSessions();
  if (recent.length > 0 && recent[0].sessionId) return recent[0].sessionId;
  return `disc-${crypto.randomUUID().slice(0, 8)}`;
}

export function getHandle(nodeId, run = null) {
  const fromRun = run?.roster?.find((s) => s.id === nodeId);
  if (fromRun) return fromRun.handle;
  const fromStatic = SUBAGENTS.find((s) => s.id === nodeId);
  if (fromStatic) return fromStatic.handle;
  const slug = String(nodeId || "coord").includes(":") ? String(nodeId).split(":")[1] : String(nodeId || "coord");
  return slug.startsWith("@") ? slug : `@${slug}`;
}

export function redactSecrets(text) {
  return String(text || "")
    .replace(/\b(sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,})\b/g, "[REDACTED_KEY]")
    .replace(/\b(gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, "[REDACTED_GH_TOKEN]")
    .replace(/\b(AIza[0-9A-Za-z\-_]{25,})\b/g, "[REDACTED_GOOGLE_KEY]")
    .replace(/\b(AKIA[0-9A-Z]{16})\b/g, "[REDACTED_AWS_KEY]")
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, "$1[REDACTED_TOKEN]")
    .replace(/((?:API_KEY|SECRET|PASSWORD|TOKEN)\s*[=:]\s*["']?)[^\s"'\r\n]{10,}/gi, "$1[REDACTED]");
}

/**
 * Computes a 30-point (10-min step) 5h recovery forecast sparkline from the 300 1-minute rolling buckets,
 * plus exact next bucket expiration countdown ("Next local quota drop: +X.X u in Y min").
 */
export function computeQuotaRecoveryTimeline(usageStats) {
  const norm = normalizeUsageStats(usageStats);
  const nowMin = Math.floor(Date.now() / BUCKET_MS);
  const out = {};

  for (const provider of ["chatgpt", "claude"]) {
    const buckets = norm[provider]?.buckets5h || {};
    const entries = Object.entries(buckets)
      .map(([mk, units]) => ({ mk: Number(mk), units: Number(units) || 0 }))
      .filter((e) => Number.isFinite(e.mk) && e.units > 0)
      .sort((a, b) => a.mk - b.mk);

    const totalCurrent = Math.round(entries.reduce((s, e) => s + e.units, 0) * 10) / 10;
    const points = [];
    for (let step = 0; step <= 30; step++) {
      const futureMin = nowMin + step * 10;
      const cutoff = futureMin - 300;
      const remaining = entries.filter((e) => e.mk > cutoff).reduce((s, e) => s + e.units, 0);
      points.push(Math.round(remaining * 10) / 10);
    }

    let nextDropInMin = null;
    let nextDropUnits = 0;
    if (entries.length > 0) {
      const oldest = entries[0];
      const expireAt = oldest.mk + 300;
      nextDropInMin = Math.max(1, expireAt - nowMin);
      // Group any buckets expiring within the same 5-minute window
      nextDropUnits = Math.round(
        entries
          .filter((e) => e.mk <= oldest.mk + 5)
          .reduce((s, e) => s + e.units, 0) * 10
      ) / 10;
    }

    out[provider] = {
      totalCurrent,
      nextDropInMin,
      nextDropUnits,
      points, // 31 points from t=0 to t=+300min (every 10 min)
    };
  }
  return out;
}

export function exportRunAsMarkdown(run) {
  if (!run) return "# Teammates Session\n\n(Vide)";
  const lines = [
    `# Teammates Session — ${run.plan?.goal?.title || run.sessionId}`,
    `- **Session ID**: \`${run.sessionId}\``,
    `- **Status**: \`${run.status}\` · **Mode**: \`${run.execMode || "auto"}\``,
    `- **Updated**: ${run.updatedAt || run.startedAt || ""}`,
    "",
  ];
  for (const m of run.messages || []) {
    const meta = [
      m.actualModel ? `model: \`${m.actualModel}\`` : "",
      m.tokens ? `${m.tokens} tok` : "",
      m.cached ? "⚡ CACHED" : "",
      typeof m.score === "number" ? `score: **${m.score}/10**` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    lines.push(`## #${m.seq} ${m.fromHandle}${m.toHandle ? ` → ${m.toHandle}` : ""}${meta ? ` (${meta})` : ""}`);
    if (m.title) lines.push(`*${m.title}*`);
    lines.push("", redactSecrets(m.content || ""), "---", "");
  }
  return lines.join("\n");
}
