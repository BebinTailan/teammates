/* global __BRAND_ASSETS__ */
import { App, applyDocumentTheme, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";

const BRANDS = __BRAND_ASSETS__;

const FALLBACK_CATALOG = [
  { id: "gemini:auto", group: "gemini", provider: "gemini", model: "auto", label: "Auto → Modèle actif Antigravity", efforts: ["low", "medium", "high", "xhigh"] },
  { id: "gemini:gemini-neon", group: "gemini", provider: "gemini", model: "gemini-neon", label: "Gemini Neon", badge: "Flagship", efforts: ["low", "medium", "high", "xhigh"] },
  { id: "gemini:gemini-carbon", group: "gemini", provider: "gemini", model: "gemini-carbon", label: "Gemini Carbon", efforts: ["low", "medium", "high"] },
  { id: "gemini:gemini-helium", group: "gemini", provider: "gemini", model: "gemini-helium", label: "Gemini Helium", badge: "Agile", efforts: ["low", "medium", "high", "xhigh"] },
  { id: "gemini:gemini-hydrogen", group: "gemini", provider: "gemini", model: "gemini-hydrogen", label: "Gemini Hydrogen", badge: "Éco", efforts: ["low", "medium", "high", "xhigh"] },
  { id: "chatgpt:auto", group: "chatgpt", provider: "chatgpt", model: "auto", label: "Auto → GPT-6.3-Astra / GPT-6.2-Sol", efforts: ["low", "medium", "high"] },
  { id: "chatgpt:gpt-6.3-astra", group: "chatgpt", provider: "chatgpt", model: "gpt-6.3-astra", label: "GPT-6.3-Astra", badge: "Défaut", efforts: ["low", "medium", "high"] },
  { id: "chatgpt:gpt-6.2-sol", group: "chatgpt", provider: "chatgpt", model: "gpt-6.2-sol", label: "GPT-6.2-Sol", badge: "Agile", efforts: ["low", "medium", "high"] },
  { id: "chatgpt:gpt-reserve", group: "chatgpt", provider: "chatgpt", model: "gpt-reserve", label: "GPT-Reserve", badge: "Éco", efforts: ["low", "medium"] },
  { id: "claude:auto", group: "claude", provider: "claude", model: "auto", label: "Auto → Sonnet 5.6 / Haiku 4.5 (Lite)", efforts: ["low", "medium", "high"] },
  { id: "claude:haiku", group: "claude", provider: "claude", model: "haiku", label: "Claude Haiku 4.5", badge: "Éco Lite", efforts: ["low", "medium"] },
  { id: "claude:claude-sonnet-5-6", group: "claude", provider: "claude", model: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", badge: "Équilibré", efforts: ["low", "medium", "high"] },
  { id: "claude:claude-opus-5-6", group: "claude", provider: "claude", model: "claude-opus-5-6", label: "Claude Opus 5.6", badge: "Flagship", efforts: ["low", "medium", "high"] },
];

const EFFORT_LABELS = { low: "Faible", medium: "Moyen", high: "Élevé", xhigh: "Extra" };

const LOAD_STRATEGIES = [
  {
    id: "claude_lite",
    title: "🛡 Claude Lite Guardian",
    tag: "−80 % Claude",
    isLite: true,
    desc: "Protège ton forfait Claude : déporte le gros du travail vers ChatGPT/Gemini, plafonne Claude (Haiku/Sonnet) et bloque tout réveil implicite.",
  },
  {
    id: "eco_upstream",
    title: "Économie Amont",
    tag: "−65 % Quota",
    desc: "Compression BM25 agressive, modèles rapides (Sol / Sonnet / Haiku) et cache SHA-256 pour maximiser tes fenêtres 5h.",
  },
  {
    id: "smart_balance",
    title: "Équilibrage Intelligent",
    tag: "Auto 50/50",
    desc: "Répartit dynamiquement la charge 5h entre ChatGPT et Claude selon la pression temps réel sur 300 tranches d'une minute.",
  },
  {
    id: "handoff_preserve",
    title: "Puissance Max + Relais",
    tag: "Flagship",
    desc: "Maintient les modèles frontier (Astra + Opus) et bascule automatiquement via passage de main dès qu'une limite bloque.",
  },
];

const MISSION_PRESETS = [
  { id: "eco_audit", label: "🛡 Audit Éco (Claude-Lite)", execMode: "swarm", promptPrefix: "Audit technique concis (architecture, bugs, risques sécurité) avec priorité aux correctifs à fort impact : " },
  { id: "fast_codex", label: "⚡ Fast Codex (0 Claude)", execMode: "direct", directProvider: "chatgpt", promptPrefix: "Analyse rapide et plan d'implémentation concret : " },
  { id: "arch_3ai", label: "🧭 Architecture 3-IA", execMode: "swarm", promptPrefix: "Conception d'architecture modulaire, contrats d'API et compromis performance/maintenabilité : " },
  { id: "redteam", label: "🔒 Red-Team Sécurité", execMode: "swarm", promptPrefix: "Revue Red-Team sécurité (injection, auth, concurrence, gestion d'erreurs et invariants) : " },
];

const DOMAIN_LABELS = {
  architecture: "Architecture",
  implementation: "Code",
  security: "Sécurité",
  algorithms: "Algo & Perf",
  frontend_ux: "UI / UX",
  debugging: "Debug & QA",
};

const CARD_W = 228;
const CARD_H = 74;
const GAP_X = 28;
const GAP_Y = 22;
const MARGIN_X = 44;
const MARGIN_TOP = 58;
const MARGIN_BOTTOM = 44;
const CENTER_CORRIDOR = 190;
const MID_ARENA_H = 144;

function formatTok(n) {
  const v = Number(n) || 0;
  if (v <= 0) return "";
  if (v >= 1000000) return `${(v / 1000000).toFixed(1)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(v);
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function truncateText(s, maxLen) {
  const str = String(s ?? "");
  return str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str;
}

/**
 * Safe, zero-XSS lightweight Markdown renderer for Traces and Inspector responses.
 */
function renderSafeMarkdown(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return "";
  const codeBlocks = [];
  let work = text.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, _lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`<pre><code>${escapeHtml(code.trimEnd())}</code></pre>`);
    return `\u0000CB${idx}\u0000`;
  });

  work = escapeHtml(work);
  // Make repo relative file paths inside backticks clickable to open directly in Antigravity!
  work = work.replace(/`([a-zA-Z0-9_./-]+\.(?:mjs|js|ts|tsx|jsx|rs|py|go|json|md|yml|yaml|toml|html|css))(?::(\d+))?`/g, (_, fp, ln) => {
    const label = ln ? `${fp}:${ln}` : fp;
    if (fp.includes("..") || fp.startsWith("/")) return `<code>${label}</code>`;
    return `<code class="file-chip-link" data-open-file="${fp}" title="Ouvrir ${fp} dans Antigravity">${label}</code>`;
  });
  work = work.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  work = work.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");

  const lines = work.split(/\r?\n/);
  const out = [];
  let inList = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^\u0000CB\d+\u0000$/.test(trimmed)) {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      out.push(trimmed);
    } else if (/^[-*]\s+/.test(trimmed)) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${trimmed.replace(/^[-*]\s+/, "")}</li>`);
    } else if (/^#{1,3}\s+/.test(trimmed)) {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      out.push(`<p><strong>${trimmed.replace(/^#{1,3}\s+/, "")}</strong></p>`);
    } else if (!trimmed) {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
    } else {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      out.push(`<p>${trimmed}</p>`);
    }
  }
  if (inList) out.push("</ul>");

  let html = out.join("");
  html = html.replace(/\u0000CB(\d+)\u0000/g, (_, i) => codeBlocks[Number(i)] || "");
  return `<div class="md-body">${html}</div>`;
}

/**
 * Mathematically Zero-Overlap 3-Zone Spatial Layout Engine.
 */
export function computeAppleSpatialLayout(rosterList) {
  const groups = { gemini: [], chatgpt: [], claude: [] };
  for (const m of rosterList) {
    const cl = groups[m.cluster] ? m.cluster : "gemini";
    groups[cl].push(m);
  }
  for (const cl of ["gemini", "chatgpt", "claude"]) {
    groups[cl].sort((a, b) => Number(Boolean(b.isMaster)) - Number(Boolean(a.isMaster)));
  }

  const nG = groups.gemini.length;
  const nC = groups.chatgpt.length;
  const nA = groups.claude.length;

  const gCols = nG === 0 ? 0 : nG <= 2 ? 1 : 2;
  const gRows = gCols ? Math.ceil(nG / gCols) : 0;
  const gW = gCols ? gCols * CARD_W + (gCols - 1) * GAP_X : 0;

  const cCols = nC === 0 ? 0 : nC <= 2 ? 1 : 2;
  const cRows = cCols ? Math.ceil(nC / cCols) : 0;
  const cW = cCols ? cCols * CARD_W + (cCols - 1) * GAP_X : 0;

  const aCols = nA === 0 ? 0 : Math.min(3, nA);
  const aRows = aCols ? Math.ceil(nA / aCols) : 0;
  const aW = aCols ? aCols * CARD_W + (aCols - 1) * GAP_X : 0;

  const hasBothTop = gW > 0 && cW > 0;
  const topSpanW = hasBothTop ? gW + CENTER_CORRIDOR + cW : Math.max(gW, cW);
  const innerW = Math.max(720, topSpanW, aW);
  const svgW = innerW + MARGIN_X * 2;

  const coords = {};
  const headers = [];

  const placeGrid = (items, cols, blockLeftX, blockTopY) => {
    const rows = Math.ceil(items.length / cols);
    const fullBlockW = cols * CARD_W + (cols - 1) * GAP_X;
    items.forEach((m, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const itemsInThisRow = r === rows - 1 ? items.length - r * cols : cols;
      const rowW = itemsInThisRow * CARD_W + (itemsInThisRow - 1) * GAP_X;
      const rowOffsetX = (fullBlockW - rowW) / 2;
      const cx = blockLeftX + rowOffsetX + c * (CARD_W + GAP_X) + CARD_W / 2;
      const cy = blockTopY + r * (CARD_H + GAP_Y) + CARD_H / 2;
      coords[m.id] = { x: cx, y: cy };
    });
  };

  const topY = MARGIN_TOP;
  if (nG > 0 && nC > 0) {
    const gLeft = MARGIN_X;
    const cLeft = svgW - MARGIN_X - cW;
    placeGrid(groups.gemini, gCols, gLeft, topY);
    placeGrid(groups.chatgpt, cCols, cLeft, topY);
    headers.push({ label: `GEMINI · ${nG}`, x: gLeft + gW / 2, y: topY - 20 });
    headers.push({ label: `CHATGPT · ${nC}`, x: cLeft + cW / 2, y: topY - 20 });
  } else if (nG > 0) {
    const gLeft = (svgW - gW) / 2;
    placeGrid(groups.gemini, gCols, gLeft, topY);
    headers.push({ label: `GEMINI · ${nG}`, x: svgW / 2, y: topY - 20 });
  } else if (nC > 0) {
    const cLeft = (svgW - cW) / 2;
    placeGrid(groups.chatgpt, cCols, cLeft, topY);
    headers.push({ label: `CHATGPT · ${nC}`, x: svgW / 2, y: topY - 20 });
  }

  const topRows = Math.max(gRows, cRows);
  const topBottomY = topRows > 0 ? topY + topRows * CARD_H + (topRows - 1) * GAP_Y : MARGIN_TOP - 20;
  const arenaCy = topRows > 0 && nA > 0 ? topBottomY + MID_ARENA_H / 2 : topBottomY + 40;
  const arenaCx = svgW / 2;

  let bottomEnd = topBottomY;
  if (nA > 0) {
    const aTopY = topRows > 0 ? topBottomY + MID_ARENA_H : MARGIN_TOP;
    const aLeft = (svgW - aW) / 2;
    placeGrid(groups.claude, aCols, aLeft, aTopY);
    headers.push({ label: `CLAUDE · ${nA}`, x: svgW / 2, y: aTopY - 28 });
    bottomEnd = aTopY + aRows * CARD_H + (aRows - 1) * GAP_Y;
  }

  const svgH = Math.max(380, bottomEnd + MARGIN_BOTTOM);
  return { coords, headers, svgW, svgH, arenaCx, arenaCy };
}

function decollideBadges(badges, coords, headers = []) {
  const minDx = 58;
  const minDy = 24;
  const cardPadX = CARD_W / 2 + 20;
  const cardPadY = CARD_H / 2 + 14;
  const obstacles = [
    ...Object.values(coords).map((c) => ({ x: c.x, y: c.y, rx: cardPadX, ry: cardPadY })),
    ...headers.map((h) => ({ x: h.x, y: h.y - 3, rx: 64, ry: 18 })),
  ];

  for (let iter = 0; iter < 10; iter++) {
    for (const b of badges) {
      for (const ob of obstacles) {
        const dx = b.x - ob.x;
        const dy = b.y - ob.y;
        if (Math.abs(dx) < ob.rx && Math.abs(dy) < ob.ry) {
          if (ob.ry - Math.abs(dy) < ob.rx - Math.abs(dx)) {
            b.y += dy >= 0 ? ob.ry - Math.abs(dy) + 3 : -(ob.ry - Math.abs(dy) + 3);
          } else {
            b.x += dx >= 0 ? ob.rx - Math.abs(dx) + 3 : -(ob.rx - Math.abs(dx) + 3);
          }
        }
      }
    }
    for (let i = 0; i < badges.length; i++) {
      for (let j = i + 1; j < badges.length; j++) {
        const a = badges[i];
        const b = badges[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
          const pushY = (minDy - Math.abs(dy)) / 2 + 1.5;
          if (dy >= 0) {
            a.y -= pushY;
            b.y += pushY;
          } else {
            a.y += pushY;
            b.y -= pushY;
          }
        }
      }
    }
  }
  return badges;
}

function generateHexSpiralSlots(count) {
  if (count <= 0) return [];
  const slots = [{ q: 0, r: 0, ring: 0 }];
  const dirs = [[0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1], [1, 0]];
  let ring = 1;
  while (slots.length < count) {
    let q = ring;
    let r = -ring;
    for (const [dq, dr] of dirs) {
      for (let step = 0; step < ring; step++) {
        slots.push({ q, r, ring });
        if (slots.length >= count) return slots;
        q += dq;
        r += dr;
      }
    }
    ring++;
  }
  return slots;
}

const app = new App({ name: "Teammates", version: "10.4.0" }, {});

const QUICK_PRESETS = [
  { id: "analyze", label: "Analyser", execMode: null, prefix: "Analyse concise et risques clés : " },
  { id: "diff", label: "Diff Review", execMode: null, prefix: "Revue ciblée du git diff courant (bugs, sécurité, perf) : " },
  { id: "debate", label: "⚖️ Débat Éco", execMode: "debate", prefix: "" },
  { id: "audit", label: "🛡 Audit Lite", execMode: null, prefix: "Audit chirurgical sécurité & invariants : " },
];

const state = {
  tab: "swarm", // "swarm" | "eco" | "config" | "traces"
  graphMode: "constellation",
  zoom: 1,
  sessionId: null,
  recentSessions: [],
  modelCatalog: FALLBACK_CATALOG,
  resolvedDefaults: {
    chatgpt: { master: "gpt-6.3-astra", masterLabel: "GPT-6.3-Astra", worker: "gpt-6.2-sol", workerLabel: "GPT-6.2-Sol" },
    claude: { master: "claude-opus-5-6", masterLabel: "Claude Opus 5.6", masterEcoLabel: "Claude Sonnet 5.6", workerLabel: "Claude Sonnet 5.6", judgeLabel: "Claude Haiku 4.5" },
    gemini: { masterLabel: "Gemini Actif", workerLabel: "Gemini Helium" },
  },
  roster: [],
  activeProjectId: null,
  projects: [],
  health: {},
  usageStats: null,
  quotaTimeline: null,
  savings: {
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
  },
  showLiveNotes: true,
  cacheStats: { entries: 0, hits: 0, bytes: 0 },
  rustEngine: { engine: "rust", version: "11.1.1", calls: 0, avgLatencyMs: 0 },
  localLlmStatus: null,
  playbooks: [],
  playbookDiagnostics: [],
  worktreeOverlaps: { hasOverlaps: false, overlapCount: 0, files: [] },
  journalSummary: null,
  doctor: null,
  gateSteeringDraft: "",
  quickExecModeOverride: null,
  expandedWtId: null,
  wtSelectedFiles: {}, // worktreeId -> { [filePath]: boolean }
  history: [],
  liveRun: null,
  status: null,
  pingResults: null,
  replaySeq: null,
  replayPlaying: false,
  watchUntil: 0,
  inspectedAgentId: null,
  agentDirectDraft: "",
  agentSenderId: "user",
  agentCustomModelDraft: "",
  showAddAgentForm: false,
  showCmdPalette: false,
  cmdPromptDraft: "",
  cmdSelectedPreset: "eco_audit",
  quickDraft: "",
  quickAcOpen: false,
  quickAcIndex: 0,
  quickSending: false,
  preflightEstimate: null,
  newAgentCluster: "chatgpt",
  newAgentRole: "",
  newAgentModel: "auto",
  newMemTitle: "",
  newMemTag: "decision",
  newMemContent: "",
  traceFilter: "all",
  traceSearch: "",
  tracesScrollTop: 0,
  canMessage: false,
  canUpdateContext: false,
  contextPinned: false,
  busy: false,
  pinging: false,
};

let pollTimeout = null;
let pollBackoffMs = 420;
let replayInterval = null;
let toastTimeout = null;
let preflightTimer = null;
let preflightReqSeq = 0;

function showToast(text) {
  const el = document.getElementById("tm-toast");
  if (!el) return;
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.remove("show"), 2600);
}

function getActiveProject() {
  return state.projects.find((p) => p.id === state.activeProjectId) || state.projects[0] || null;
}

function getMember(idOrHandle) {
  const found = state.roster.find((m) => m.id === idOrHandle || m.handle === idOrHandle);
  if (found) return found;
  const raw = String(idOrHandle || "gemini:master");
  const isHandle = raw.startsWith("@");
  const cluster = raw.includes(":")
    ? raw.split(":")[0]
    : raw.includes("claude")
      ? "claude"
      : raw.includes("gpt") || raw.includes("chatgpt")
        ? "chatgpt"
        : "gemini";
  const slug = isHandle ? raw.slice(1) : raw.includes(":") ? raw.split(":")[1] : raw;
  return {
    id: isHandle ? `${cluster}:${slug}` : raw,
    handle: isHandle ? raw : `@${slug}`,
    cluster: ["gemini", "chatgpt", "claude"].includes(cluster) ? cluster : "gemini",
    name: slug,
    role: "Agent",
  };
}

function resolveExactAgentModelInfo(project, w) {
  const defs = state.resolvedDefaults || {};
  const prettySlug = (slug) => {
    if (!slug || slug === "codex-auto") return defs.chatgpt?.masterLabel || "GPT-6.3-Astra";
    const found = state.modelCatalog.find((m) => m.model === slug);
    return found && !found.label.startsWith("Auto") ? found.label : slug;
  };

  if (w.lastActualModel && w.lastActualModel !== "codex-auto" && w.lastActualModel !== "claude-auto") {
    return { label: prettySlug(w.lastActualModel), isAuto: !w.assignedModel || w.assignedModel === "auto" };
  }

  const tier = w.isMaster ? "master" : "worker";
  const claudeLiteOn = Boolean(project?.claudeLite?.enabled) || project?.loadStrategy === "claude_lite";
  const explicit = w.assignedModel && w.assignedModel !== "auto" ? w.assignedModel : project?.tierModels?.[w.cluster]?.[tier];

  if (w.cluster === "claude" && claudeLiteOn) {
    const useHaiku = !w.isMaster || w.isJudge || project?.claudeLite?.maxTier === "haiku";
    return {
      label: useHaiku ? defs.claude?.judgeLabel || "Claude Haiku 4.5" : defs.claude?.masterEcoLabel || "Claude Sonnet 5.6",
      isAuto: true,
      isLite: true,
    };
  }

  if (explicit && explicit !== "auto") return { label: prettySlug(explicit), isAuto: false };

  const strat = project?.loadStrategy || "claude_lite";
  const pressure = state.usageStats?.[w.cluster]?.pressure5hPct || 0;

  if (w.cluster === "chatgpt") {
    if (!w.isMaster || strat === "eco_upstream" || pressure >= 45) return { label: defs.chatgpt?.workerLabel || "GPT-6.2-Sol", isAuto: true };
    return { label: defs.chatgpt?.masterLabel || "GPT-6.3-Astra", isAuto: true };
  }
  if (w.cluster === "claude") {
    if (w.isJudge || (!w.isMaster && (strat === "eco_upstream" || pressure >= 35))) return { label: defs.claude?.judgeLabel || "Claude Haiku 4.5", isAuto: true };
    if (!w.isMaster || strat === "eco_upstream" || pressure >= 35) return { label: defs.claude?.workerLabel || "Claude Sonnet 5.6", isAuto: true };
    return { label: defs.claude?.masterLabel || "Claude Opus 5.6", isAuto: true };
  }
  return { label: w.isMaster ? defs.gemini?.masterLabel || "Gemini Actif" : defs.gemini?.workerLabel || "Gemini Helium", isAuto: true };
}

function normalizeMessages(run) {
  if (!run || !Array.isArray(run.messages)) return [];
  const realCodex = state.resolvedDefaults?.chatgpt?.master || "gpt-6.3-astra";
  return run.messages.map((m, idx) => {
    const seq = typeof m.seq === "number" ? m.seq : idx + 1;
    const fromMember = getMember(m.from || "gemini:master");
    const toMember = m.to ? getMember(m.to) : null;
    const actualModel = m.actualModel === "codex-auto" ? realCodex : m.actualModel;
    return {
      ...m,
      seq,
      actualModel,
      from: fromMember.id,
      fromHandle: m.fromHandle || fromMember.handle,
      to: toMember ? toMember.id : null,
      toHandle: toMember ? m.toHandle || toMember.handle : null,
    };
  });
}

function deriveSnapshot(run, project, cursorSeq) {
  const allPosts = normalizeMessages(run);
  const maxSeq = allPosts.length;
  const isLive = cursorSeq === null || cursorSeq >= maxSeq;
  const effectiveSeq = isLive ? maxSeq : Math.max(0, cursorSeq);
  const posts = isLive ? allPosts : allPosts.filter((p) => p.seq <= effectiveSeq);

  const workers = {};
  for (const m of state.roster) {
    const enabled = Boolean(project?.members?.[m.cluster]);
    workers[m.id] = {
      ...m,
      enabled,
      status: !enabled ? "stopped" : "waiting",
      relayed: state.health?.[m.cluster]?.status === "quota_limited",
      postsCount: 0,
      lastSeq: null,
      score: null,
      adapted: false,
      cached: false,
      lastTokens: null,
      lastActualModel: null,
    };
  }

  const rosterIds = new Set(state.roster.map((m) => m.id));
  const edgeMap = new Map();

  for (const p of posts) {
    const w = workers[p.from];
    if (w) {
      w.postsCount += 1;
      w.lastSeq = p.seq;
      if (p.billedTokens || p.tokens) w.lastTokens = p.billedTokens || p.tokens;
      if (p.cachedTokens) w.lastCachedTokens = p.cachedTokens;
      if (p.actualModel) w.lastActualModel = p.actualModel;
      if (p.cached) w.cached = true;
      const snippet = (p.note || p.content || p.title || "").replace(/^(?:@[a-z0-9_-]+\s+)+/i, "").replace(/[#*`>\n]+/g, " ").replace(/\s+/g, " ").trim();
      if (snippet) w.lastNote = snippet;
    }
    if (p.kind === "relay" && w) {
      w.relayed = true;
      w.status = "relayed";
    }
    if (p.kind === "verdict" && p.to && workers[p.to] && typeof p.score === "number") {
      workers[p.to].score = p.score;
    }
    if (p.kind === "adapted" && w) w.adapted = true;

    const targets = [];
    if (p.to && p.to !== p.from && rosterIds.has(p.to)) targets.push(p.to);
    if (Array.isArray(p.mentions)) {
      for (const h of p.mentions) {
        const tm = getMember(h);
        if (tm && rosterIds.has(tm.id) && tm.id !== p.from && !targets.includes(tm.id)) targets.push(tm.id);
      }
    }
    if (!rosterIds.has(p.from)) continue;

    for (const targetId of targets) {
      const key = `${p.from}->${targetId}`;
      const prev = edgeMap.get(key) || { id: key, from: p.from, to: targetId, count: 0, score: null, kind: p.kind, label: "", lastSeq: p.seq, active: false };
      prev.count += 1;
      if (p.kind === "relay" || p.kind === "verdict" || p.kind === "adapted" || p.kind === "deliverable" || !prev.kind) prev.kind = p.kind;
      if (p.title) prev.label = p.title;
      prev.lastSeq = p.seq;
      if (typeof p.score === "number") prev.score = p.score;
      edgeMap.set(key, prev);
    }
  }

  if (isLive && run?.status === "running") {
    for (const [id, ns] of Object.entries(run.nodeStates || {})) {
      if (workers[id]) {
        if (ns.liveActivity) workers[id].liveActivity = ns.liveActivity;
        if (ns.liveThought) workers[id].liveThought = ns.liveThought;
        if (ns.livePreview) workers[id].livePreview = ns.livePreview;
        if (ns.startedAt) workers[id].startedAt = ns.startedAt;
        if (ns.status === "working" || ns.status === "thinking" || ns.status === "adapting") workers[id].status = "working";
        else if (ns.status === "relayed") workers[id].status = "relayed";
      }
    }
    for (const ae of run.activeEdges || []) {
      if (ae.active && ae.from !== ae.to && rosterIds.has(ae.from) && rosterIds.has(ae.to)) {
        const key = `${ae.from}->${ae.to}`;
        const cur = edgeMap.get(key) || { id: key, from: ae.from, to: ae.to, count: 1, score: null, kind: ae.kind, label: ae.label || "", lastSeq: maxSeq };
        cur.active = true;
        cur.kind = ae.kind || cur.kind;
        if (ae.label) cur.label = ae.label;
        edgeMap.set(key, cur);
      }
    }
  } else if (!isLive && posts.length > 0) {
    const focusPost = posts[posts.length - 1];
    if (workers[focusPost.from]) workers[focusPost.from].status = "working";
    for (const e of edgeMap.values()) {
      if (e.lastSeq === focusPost.seq) e.active = true;
    }
  } else if (run?.status === "completed") {
    for (const p of posts) {
      if ((p.kind === "deliverable" || p.kind === "adapted" || p.kind === "verdict") && workers[p.from] && workers[p.from].status !== "relayed") {
        workers[p.from].status = "done";
      }
    }
  }

  return { posts, maxSeq, effectiveSeq, isLive, phase: run?.phase || "idle", isRunning: run?.status === "running", workers, edges: Array.from(edgeMap.values()) };
}

function clipToRect(cx, cy, tx, ty, halfW, halfH) {
  const dx = tx - cx;
  const dy = ty - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const scaleX = dx !== 0 ? halfW / Math.abs(dx) : Infinity;
  const scaleY = dy !== 0 ? halfH / Math.abs(dy) : Infinity;
  const s = Math.min(scaleX, scaleY);
  return { x: cx + dx * s, y: cy + dy * s };
}

function schedulePoll() {
  clearTimeout(pollTimeout);
  const isRunning = (state.liveRun && state.liveRun.status === "running") || Date.now() < state.watchUntil;
  const delayMs = isRunning ? pollBackoffMs : 5500;

  pollTimeout = setTimeout(async () => {
    try {
      const res = await app.callServerTool({
        name: "teammates_swarm_state",
        arguments: { session_id: state.sessionId || undefined },
      });
      if (res?.structuredContent) {
        pollBackoffMs = 420;
        const prevMsgLen = state.liveRun?.messages?.length || 0;
        const nextMsgLen = res.structuredContent.liveRun?.messages?.length || 0;
        const prevSt = state.liveRun?.status;
        const nextSt = res.structuredContent.liveRun?.status;
        const prevUpd = state.liveRun?.updatedAt;
        const nextUpd = res.structuredContent.liveRun?.updatedAt;
        if (isRunning || nextMsgLen !== prevMsgLen || nextSt !== prevSt || nextUpd !== prevUpd) {
          ingestPayload(res.structuredContent, true);
        }
      }
    } catch {
      pollBackoffMs = Math.min(4500, Math.round(pollBackoffMs * 1.5));
    } finally {
      schedulePoll();
    }
  }, delayMs);
}

export function ingestPayload(sc, fromPoll = false) {
  if (!sc) return;
  if (sc.sessionId) state.sessionId = sc.sessionId;
  if (Array.isArray(sc.recentSessions)) state.recentSessions = sc.recentSessions;
  if (Array.isArray(sc.modelCatalog) && sc.modelCatalog.length) state.modelCatalog = sc.modelCatalog;
  if (sc.resolvedDefaults) state.resolvedDefaults = sc.resolvedDefaults;
  if ("liveRun" in sc) state.liveRun = sc.liveRun;
  if (Array.isArray(sc.subagents)) {
    state.roster = sc.subagents.map((s) => ({ ...s, handle: s.handle || `@${String(s.id || "agent").replace(":", "-")}` }));
  } else if ("liveRun" in sc && !sc.liveRun) {
    state.roster = [];
  }
  if (state.inspectedAgentId && !state.roster.some((m) => m.id === state.inspectedAgentId)) state.inspectedAgentId = null;
  if (Array.isArray(sc.projects) && sc.projects.length) {
    state.projects = sc.projects;
    state.activeProjectId = sc.activeProjectId || sc.projects[0].id;
  }
  if (sc.health) state.health = sc.health;
  if (sc.usageStats) state.usageStats = sc.usageStats;
  if (sc.quotaTimeline) state.quotaTimeline = sc.quotaTimeline;
  if (sc.savings) state.savings = sc.savings;
  if (sc.cacheStats) state.cacheStats = sc.cacheStats;
  if (sc.rustEngine) state.rustEngine = sc.rustEngine;
  if (sc.localLlmStatus) state.localLlmStatus = sc.localLlmStatus;
  if (Array.isArray(sc.playbooks)) state.playbooks = sc.playbooks;
  if (Array.isArray(sc.playbookDiagnostics)) state.playbookDiagnostics = sc.playbookDiagnostics;
  if (sc.worktreeOverlaps) state.worktreeOverlaps = sc.worktreeOverlaps;
  if (sc.journalSummary) state.journalSummary = sc.journalSummary;
  if (sc.doctor) state.doctor = sc.doctor;
  if (Array.isArray(sc.history)) state.history = sc.history;
  if (sc.status) state.status = sc.status;
  if (sc.pingResults) state.pingResults = sc.pingResults;
  if (sc.setupMessage) showToast(sc.setupMessage);
  if (!fromPoll && sc.requestedTab && state.tab !== "traces") {
    state.tab = ["swarm", "eco", "config", "traces"].includes(sc.requestedTab)
      ? sc.requestedTab
      : sc.requestedTab === "settings"
        ? "config"
        : "swarm";
  }
  if (!fromPoll && sc.watchForRun) state.watchUntil = Date.now() + 35000;
  if (state.liveRun?.status === "running") state.watchUntil = 0;

  schedulePoll();

  if (state.tab === "traces") {
    const tracesListEl = document.getElementById("traces-list-body");
    if (tracesListEl) {
      const project = getActiveProject();
      const snap = deriveSnapshot(state.liveRun, project, state.replaySeq);
      const renderedSeqs = new Set(Array.from(tracesListEl.querySelectorAll("[data-trace-seq]")).map((n) => Number(n.getAttribute("data-trace-seq"))));
      const q = state.traceSearch.trim().toLowerCase();
      const filtered = snap.posts.filter((p) => {
        if (state.traceFilter !== "all" && getMember(p.from).cluster !== state.traceFilter) return false;
        if (q && !`${p.fromHandle} ${p.title} ${p.content}`.toLowerCase().includes(q)) return false;
        return true;
      });
      const newPosts = filtered.filter((p) => !renderedSeqs.has(p.seq));
      if (newPosts.length > 0) {
        tracesListEl.querySelector("[data-traces-empty]")?.remove();
        tracesListEl.insertAdjacentHTML("beforeend", newPosts.map(renderSingleTraceHtml).join(""));
        bindTraceItemButtons(tracesListEl);
      }
      const tabCnt = document.querySelector('[data-switch-tab="traces"] .ap-cnt');
      if (tabCnt) tabCnt.textContent = String(snap.posts.length);
      return;
    }
  }

  const activeTag = document.activeElement?.tagName;
  if (fromPoll && (state.tab === "config" || state.tab === "eco" || state.showCmdPalette || state.inspectedAgentId || activeTag === "TEXTAREA" || activeTag === "INPUT" || activeTag === "SELECT")) {
    const slot = document.getElementById("live-swarm-canvas");
    if (slot && state.tab === "swarm") {
      const project = getActiveProject();
      const snap = deriveSnapshot(state.liveRun, project, state.replaySeq);
      slot.innerHTML = state.graphMode === "hive" ? renderHiveSvg(snap, project) : renderSpatialConstellationSvg(snap, project);
      bindCanvasNodeEvents();
      const feedSlot = document.getElementById("live-feed-list");
      if (feedSlot) {
        feedSlot.innerHTML = renderLiveFeedItemsHtml(snap);
        bindLiveFeedClicks(feedSlot);
      }
      const sessSlot = document.getElementById("live-session-bar");
      if (sessSlot) sessSlot.innerHTML = renderSessionBarInnerHtml(snap);
      // Patch live streaming box inside Inspector in-place (auto-scroll only if already at bottom!)
      if (state.inspectedAgentId) {
        const w = snap.workers[state.inspectedAgentId];
        const streamBox = document.getElementById("ins-live-stream");
        if (streamBox && (w?.livePreview || w?.liveThought)) {
          const atBottom = streamBox.scrollHeight - streamBox.scrollTop - streamBox.clientHeight < 28;
          streamBox.textContent = w.livePreview || w.liveThought;
          if (atBottom) streamBox.scrollTop = streamBox.scrollHeight;
        }
      }
    }
    return;
  }
  render();
}

async function callTool(name, args = {}, silent = false) {
  if (!silent) state.busy = true;
  try {
    const res = await app.callServerTool({ name, arguments: args });
    if (res?.structuredContent) ingestPayload(res.structuredContent, silent);
    return res;
  } catch (err) {
    showToast(`Erreur : ${err?.message || err}`);
    return null;
  } finally {
    state.busy = false;
    if (!silent) render();
  }
}

async function saveProject(patch, toastMsg = "") {
  const proj = getActiveProject();
  if (!proj) return;
  const res = await callTool("teammates_project_config", {
    action: "save",
    session_id: state.sessionId || undefined,
    project: { ...proj, ...patch },
  });
  if (res && toastMsg) showToast(toastMsg);
  if (res && state.contextPinned && state.canUpdateContext) await syncAntigravityContext(true);
}

async function syncAntigravityContext(enable) {
  if (!state.canUpdateContext) return;
  const project = getActiveProject();
  if (!project) return;
  try {
    if (!enable) {
      await app.updateModelContext({ content: [] });
      state.contextPinned = false;
      showToast("Synchronisation désactivée");
      render();
      return;
    }
    const activeAIs = ["gemini", "chatgpt", "claude"].filter((a) => project.members?.[a] && !(a === "gemini" && project.geminiZeroToken));
    const liteTag = project.claudeLite?.enabled ? "Claude-Lite" : project.loadStrategy || "smart_balance";
    const ctxText = [
      `[Teammates v10 Active Configuration]`,
      `Mode: ${project.execMode || "auto"} | Strategy: ${project.loadStrategy} | Claude-Lite: ${project.claudeLite?.enabled ? "ON" : "OFF"} | Leader: ${project.leader}`,
      `Call teammates_open({ session_id: "<Conversation ID>", tab: "swarm", watch: true }) and teammates_swarm_run({ session_id: "<Conversation ID>", ... }).`,
    ].join("\n");
    await app.updateModelContext({
      content: [{ type: "text", text: ctxText, _meta: { "com.google.antigravity/ui": { label: `Teammates · ${activeAIs.join("+")} (${liteTag})` } } }],
    });
    state.contextPinned = true;
    showToast("Relié à la discussion Antigravity");
    render();
  } catch (err) {
    showToast(`Erreur : ${err?.message || err}`);
  }
}

// ---------- AGENT INSPECTOR DOCK ----------
function renderAgentInspectorSheet(project, snap) {
  if (!state.inspectedAgentId) return "";
  const w = snap.workers[state.inspectedAgentId] || state.roster.find((m) => m.id === state.inspectedAgentId);
  if (!w) return "";

  const clusterModels = state.modelCatalog.filter((m) => m.group === w.cluster);
  const currentModel = w.assignedModel || project?.tierModels?.[w.cluster]?.[w.isMaster ? "master" : "worker"] || "auto";
  const inCatalog = clusterModels.some((m) => m.model === currentModel);
  const currentEffort = w.assignedEffort || project?.effort || "medium";
  const otherAgents = state.roster.filter((m) => m.id !== w.id);
  const resolved = resolveExactAgentModelInfo(project, w);

  const agentPosts = snap.posts.filter((p) => p.from === w.id && p.content && p.kind !== "relay");
  const latestPost = agentPosts[agentPosts.length - 1] || null;
  const cleanExcerpt = latestPost ? latestPost.content.replace(/^(?:@[a-z0-9_-]+\s+)+/i, "").trim() : "";

  return `
    <aside class="ap-inspector" role="dialog" aria-label="Inspecteur ${escapeHtml(w.handle)}">
      <div class="ins-head">
        <div style="display:flex;align-items:center;gap:10px;min-width:0">
          <div style="width:30px;height:30px;border-radius:9px;background:var(--surface-2);border:0.5px solid var(--hairline-strong);display:grid;place-items:center;flex-shrink:0">
            ${BRANDS[w.cluster] || ""}
          </div>
          <div style="min-width:0">
            <div style="display:flex;align-items:center;gap:6px">
              <strong style="font-size:13px">${escapeHtml(w.handle)}</strong>
              <span class="st-dot ${w.status}"></span>
              ${w.score !== null ? `<span style="font-size:11px;font-weight:600;color:var(--green)">${w.score}/10</span>` : ""}
              ${w.cached ? `<span style="font-size:10px;color:var(--amber);font-weight:600">⚡ Cache</span>` : ""}
            </div>
            <div style="font-size:11px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(w.role)}</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          ${w.status === "working" ? `<button class="ap-pill is-amber" id="ap-cancel-worker" style="height:24px;padding:0 8px;font-size:10.8px" title="Arrêter uniquement cet agent">⏹ Stop</button>` : ""}
          ${w.cluster !== "gemini" && w.status !== "working" ? `<button class="ap-pill" id="ap-retry-worker" style="height:24px;padding:0 8px;font-size:10.8px" title="Relancer uniquement cet agent (sans cache)">↻ Retry</button>` : ""}
          <button class="ap-icon-x" id="ap-remove-agent" title="Retirer du graphe">🗑</button>
          <button class="ap-icon-x" id="ap-close" title="Fermer (Esc)">✕</button>
        </div>
      </div>

      <div class="ins-body">
        <div style="display:flex;flex-direction:column;gap:6px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
            <span class="ins-label">Modèle actif</span>
            <span class="ins-resolved-hint">${resolved.isLite ? "🛡 Lite · " : ""}<strong>${escapeHtml(resolved.label)}</strong></span>
          </div>

          <select id="ap-model-select" class="ap-select">
            ${clusterModels
              .map((m) => `<option value="${escapeHtml(m.model)}" ${inCatalog && currentModel === m.model ? "selected" : ""}>${escapeHtml(m.label)}${m.badge && !m.label.startsWith("Auto") ? ` · ${m.badge}` : ""}</option>`)
              .join("")}
            <option value="__custom__" ${!inCatalog ? "selected" : ""}>ID personnalisé…</option>
          </select>

          ${
            !inCatalog || state.agentCustomModelDraft
              ? `<div style="display:flex;gap:6px">
                   <input id="ap-custom-model" class="ap-input" style="height:29px;font-size:12px" value="${escapeHtml(!inCatalog ? currentModel : state.agentCustomModelDraft)}" placeholder="ex: gpt-6.3-astra ou haiku" />
                   <button class="ap-pill is-blue" id="ap-save-custom-model">OK</button>
                 </div>`
              : ""
          }

          <div style="display:flex;align-items:center;justify-content:space-between;margin-top:2px">
            <span class="ins-label">Réflexion</span>
            <div class="ap-seg">
              ${["low", "medium", "high", ...(w.cluster === "gemini" ? ["xhigh"] : [])]
                .map((ef) => `<button class="ap-seg-btn ${currentEffort === ef ? "active" : ""}" style="height:22px;padding:0 8px;font-size:11px" data-ap-effort="${ef}">${EFFORT_LABELS[ef]}</button>`)
                .join("")}
            </div>
          </div>
        </div>

        ${
          w.status === "working" && (w.livePreview || w.liveActivity)
            ? `<div style="display:flex;flex-direction:column;gap:4px">
                 <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;color:var(--blue);font-weight:600">
                   <span>⚡ ${escapeHtml(w.liveActivity || "Streaming en direct…")}</span>
                 </div>
                 <div id="ins-live-stream" class="live-stream-box">${escapeHtml(w.livePreview || "En attente du premier jeton…")}</div>
               </div>`
            : ""
        }

        ${
          latestPost
            ? `<div style="display:flex;flex-direction:column;gap:5px">
                 <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;color:var(--muted)">
                   <span>${escapeHtml(latestPost.actualModel || resolved.label)}${latestPost.cached ? " · ⚡ Cache" : latestPost.tokens ? ` · ${formatTok(latestPost.tokens)} tok` : ""}</span>
                   <div style="display:flex;gap:6px">
                     <button class="ap-pill is-ghost" style="height:20px;padding:0 6px;font-size:10.5px" data-copy-seq="${latestPost.seq}">Copier</button>
                     ${state.canMessage ? `<button class="ap-pill is-ghost" style="height:20px;padding:0 6px;font-size:10.5px" data-inject-seq="${latestPost.seq}">↗ Antigravity</button>` : ""}
                   </div>
                 </div>
                 <div class="ins-msg-box">${renderSafeMarkdown(cleanExcerpt)}</div>
               </div>`
            : ""
        }

        <div class="ins-composer">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
            <span style="font-size:11px;color:var(--muted)">Écrire depuis</span>
            <select id="ap-sender-select" class="ap-select" style="width:auto;max-width:170px;height:24px;padding:0 8px;font-size:11px;border-radius:999px">
              <option value="user" ${state.agentSenderId === "user" ? "selected" : ""}>Vous (Direct)</option>
              ${otherAgents.map((oa) => `<option value="${escapeHtml(oa.id)}" ${state.agentSenderId === oa.id ? "selected" : ""}>${escapeHtml(oa.handle)}</option>`).join("")}
            </select>
          </div>
          <div style="display:flex;align-items:flex-end;gap:8px">
            <textarea id="ap-direct-input" class="ins-ta" rows="1" placeholder="Message direct pour ${escapeHtml(w.handle)}…">${escapeHtml(state.agentDirectDraft)}</textarea>
            <button class="ap-send-btn" id="ap-direct-send" ${snap.isRunning ? "disabled" : ""} title="Envoyer">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>
            </button>
          </div>
        </div>
      </div>
    </aside>
  `;
}

function cleanLiveSummary(raw, maxLen = 95) {
  const cleaned = String(raw || "")
    .replace(/^(?:@[a-z0-9_-]+\s+)+/i, "")
    .replace(/```[\s\S]*?```/g, " [code] ")
    .replace(/^\s*#{1,6}\s*/gm, "")
    .replace(/\*\*|__/g, "")
    .trim();
  if (!cleaned) return "";
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•>\d.)\s]+/, "").trim())
    .filter((l) => l.length >= 10 && !/^(my top|teammates v\d|voici|audit lite|ci-dessous)/i.test(l));
  const best = (lines[0] || cleaned).replace(/\s+/g, " ").trim();
  return truncateText(best, maxLen);
}

// ---------- 1. SPATIAL CONSTELLATION & HIVE ----------
// Pure Apple color-coded arrows (NO "Livrable"/"Mission" text clutter — colors speak clearly!)
function edgeVisuals(e) {
  const sameCluster = getMember(e.from).cluster === getMember(e.to).cluster;
  if (e.kind === "relay") return { color: "#ff9f0a", marker: "url(#mk-amber)", badge: sameCluster ? "" : "⚡ Relais" };
  if (e.score !== null) return { color: "#30d158", marker: "url(#mk-green)", badge: `★ ${e.score}` };
  if (e.kind === "adapted" || e.kind === "adapt") return { color: "#bf5af2", marker: "url(#mk-purple)", badge: "" };
  if (e.kind === "final" || e.kind === "converge" || e.kind === "deliverable") return { color: "#30d158", marker: "url(#mk-green)", badge: "" };
  if (e.kind === "assign" || e.kind === "dispatch" || e.kind === "proposal" || e.active) return { color: "#0a84ff", marker: "url(#mk-blue)", badge: "" };
  return { color: "rgba(148, 148, 162, 0.42)", marker: "url(#mk-subtle)", badge: "" };
}

function renderSpatialConstellationSvg(snap, project) {
  if (state.roster.length === 0) {
    return `
      <div style="margin:auto;padding:34px 24px;text-align:center;max-width:460px">
        <div style="display:inline-flex;gap:14px;align-items:center;justify-content:center;padding:12px 20px;border-radius:999px;background:var(--surface);border:1px solid var(--hairline);margin-bottom:15px">
          ${BRANDS.gemini} ${BRANDS.chatgpt} ${BRANDS.claude}
        </div>
        <div style="font-weight:600;font-size:15px;letter-spacing:-0.02em;margin-bottom:6px">Teammates v10 · Eco-Swarm prêt</div>
        <div style="font-size:12.4px;color:var(--muted);line-height:1.55;margin-bottom:18px">
          Moteur <strong>${state.rustEngine?.engine === "rust" ? "⚡ Rust Core natif" : "JS"}</strong> actif · <strong>${project.claudeLite?.enabled ? "🛡 Claude-Lite Guardian ON" : "Mode Équilibré"}</strong>.
          Pilote ton Swarm depuis le chat Antigravity, lance une mission rapide (<code>⌘K</code>), ou initialise les 3 Maîtres.
        </div>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
          <button class="ap-pill is-blue" id="btn-open-cmd">🚀 Lancer une mission (⌘K)</button>
          <button class="ap-pill" id="btn-spawn-standby">＋ 3 Maîtres</button>
          <button class="ap-pill is-green" data-switch-tab="eco">🛡 Économie & Quotas</button>
        </div>
      </div>
    `;
  }

  const { coords, headers, svgW, svgH, arenaCx, arenaCy } = computeAppleSpatialLayout(state.roster);
  const halfW = CARD_W / 2;
  const halfH = CARD_H / 2;
  const pairSet = new Set(snap.edges.map((e) => `${e.from}->${e.to}`));

  const preparedEdges = [];
  const badgesToPlace = [];

  snap.edges.forEach((e, idx) => {
    const a = coords[e.from];
    const b = coords[e.to];
    if (!a || !b || e.from === e.to) return;

    const hasReverse = pairSet.has(`${e.to}->${e.from}`);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const sep = hasReverse ? 10 : 0;

    const startPt = clipToRect(a.x + nx * sep, a.y + ny * sep, b.x + nx * sep, b.y + ny * sep, halfW + 2, halfH + 2);
    const endPt = clipToRect(b.x + nx * sep, b.y + ny * sep, a.x + nx * sep, a.y + ny * sep, halfW + 6, halfH + 6);

    const sameCluster = getMember(e.from).cluster === getMember(e.to).cluster;
    const rawMidX = (startPt.x + endPt.x) / 2;
    const rawMidY = (startPt.y + endPt.y) / 2;
    const pull = sameCluster ? 0.05 : 0.22;
    const ctrlX = rawMidX + (arenaCx - rawMidX) * pull + nx * (hasReverse ? 22 : 6);
    const ctrlY = rawMidY + (arenaCy - rawMidY) * pull + ny * (hasReverse ? 22 : 6);

    const t = hasReverse ? (e.from < e.to ? 0.38 : 0.62) : 0.5;
    const mt = 1 - t;
    const bx = mt * mt * startPt.x + 2 * mt * t * ctrlX + t * t * endPt.x;
    const by = mt * mt * startPt.y + 2 * mt * t * ctrlY + t * t * endPt.y;

    const vis = edgeVisuals(e);
    const pathId = `silk-${idx}`;
    const pathD = `M ${startPt.x.toFixed(1)} ${startPt.y.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${endPt.x.toFixed(1)} ${endPt.y.toFixed(1)}`;
    const edgeRec = { e, pathId, pathD, vis };
    if (vis.badge) badgesToPlace.push({ x: bx, y: by, text: vis.badge, color: vis.color, seq: e.lastSeq });
    preparedEdges.push(edgeRec);
  });

  decollideBadges(badgesToPlace, coords, headers);

  const edgesSvg = preparedEdges
    .map(({ e, pathId, pathD, vis }) => `
      <g data-edge-seq="${e.lastSeq}">
        <path id="${pathId}" d="${pathD}" class="silk-edge ${e.active ? "edge-live" : ""}" stroke="${vis.color}" stroke-width="${e.active ? "2" : "1.35"}" stroke-opacity="${e.active ? "0.95" : "0.65"}" marker-end="${vis.marker}">
          <title>${escapeHtml(getMember(e.from).handle)} → ${escapeHtml(getMember(e.to).handle)} (#${e.lastSeq})</title>
        </path>
        ${e.active ? `<circle r="3" fill="${vis.color}"><animateMotion dur="1.1s" repeatCount="indefinite"><mpath href="#${pathId}"/></animateMotion></circle>` : ""}
      </g>
    `)
    .join("");

  const badgesSvg = badgesToPlace
    .map((b) => {
      const pw = b.text.length * 6.1 + 14;
      return `
        <g transform="translate(${b.x.toFixed(1)}, ${b.y.toFixed(1)})" data-edge-seq="${b.seq}" style="cursor:pointer">
          <rect x="${(-pw / 2).toFixed(1)}" y="-9" width="${pw.toFixed(1)}" height="18" rx="9" class="edge-badge-bg" stroke="${b.color}" />
          <text y="3.3" text-anchor="middle" class="edge-badge-txt">${escapeHtml(b.text)}</text>
        </g>
      `;
    })
    .join("");

  const nodesSvg = Object.entries(coords)
    .map(([id, pos]) => {
      const w = snap.workers[id] || getMember(id);
      const x0 = pos.x - halfW;
      const y0 = pos.y - halfH;
      const dotFill =
        w.status === "working" ? "var(--blue)" : w.status === "done" ? "var(--green)" : w.status === "relayed" ? "var(--amber)" : "var(--subtle)";
      const resolved = resolveExactAgentModelInfo(project, w);
      const modelSub =
        w.status === "working" && w.liveActivity
          ? `⚡ ${w.liveActivity}`
          : w.status === "relayed"
            ? "Pause 5h · Relais"
            : resolved.isLite
              ? `🛡 ${resolved.label}`
              : resolved.isAuto
                ? `Auto · ${resolved.label}`
                : resolved.label;
      const tokStr = w.cached ? "⚡ Cache" : formatTok(w.lastTokens);
      const elapsedSec = w.status === "working" && w.startedAt ? Math.max(1, Math.round((Date.now() - w.startedAt) / 1000)) : null;
      const miniNote =
        w.status === "working"
          ? cleanLiveSummary(w.liveThought || w.livePreview || w.liveActivity || "Réflexion en cours…", 34)
          : cleanLiveSummary(w.lastNote || w.role || "", 34);

      return `
        <g class="node-g st-${w.status} ${state.inspectedAgentId === id ? "is-selected" : ""}" data-graph-node="${escapeHtml(id)}" tabindex="0" transform="translate(${x0.toFixed(1)}, ${y0.toFixed(1)})">
          ${w.status === "working" ? `<rect x="-2" y="-2" width="${CARD_W + 4}" height="${CARD_H + 4}" rx="17" class="node-pulse-ring" />` : ""}
          <rect width="${CARD_W}" height="${CARD_H}" rx="15" class="node-card" filter="url(#card-shadow)" />
          <rect x="10" y="10" width="24" height="24" rx="7" class="node-tile" />
          <use href="#brand-${w.cluster}" x="14.5" y="14.5" width="15" height="15" />
          <text x="41" y="26" class="node-handle">${escapeHtml(truncateText(w.handle, 20))}</text>
          ${
            elapsedSec !== null
              ? `<rect x="${CARD_W - 52}" y="12" width="38" height="17" rx="8.5" class="node-timer-bg" /><text x="${CARD_W - 33}" y="23.5" text-anchor="middle" class="node-timer-txt">${elapsedSec}s</text>`
              : w.score !== null
                ? `<rect x="${CARD_W - 54}" y="13" width="30" height="16" rx="8" class="node-score-bg" /><text x="${CARD_W - 39}" y="24" text-anchor="middle" class="node-score-txt">${w.score}</text><circle cx="${CARD_W - 14}" cy="21" r="3.5" fill="${dotFill}" />`
                : `<circle cx="${CARD_W - 14}" cy="21" r="3.5" fill="${dotFill}" />`
          }
          <text x="12" y="47" class="node-model" fill="${w.status === "working" ? "var(--blue)" : w.status === "relayed" ? "var(--amber)" : "var(--muted)"}">${escapeHtml(truncateText(modelSub, tokStr ? 24 : 32))}</text>
          ${tokStr ? `<text x="${CARD_W - 12}" y="47" text-anchor="end" class="node-tok">${escapeHtml(tokStr)}</text>` : ""}
          ${miniNote ? `<text x="12" y="63" class="node-note">${escapeHtml(miniNote)}</text>` : ""}
        </g>
      `;
    })
    .join("");

  return `
    <svg viewBox="0 0 ${svgW} ${svgH}" class="spatial-svg" style="max-width:${svgW}px;transform:scale(${state.zoom})" role="img" aria-label="Espace Multi-Swarm">
      <defs>
        ${BRANDS.svgSymbols}
        <filter id="card-shadow" x="-12%" y="-16%" width="124%" height="140%">
          <feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#000000" flood-opacity="0.32" />
        </filter>
        <marker id="mk-subtle" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="rgba(148,148,162,0.55)" /></marker>
        <marker id="mk-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#0a84ff" /></marker>
        <marker id="mk-green" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#30d158" /></marker>
        <marker id="mk-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#ff9f0a" /></marker>
        <marker id="mk-purple" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#bf5af2" /></marker>
      </defs>
      ${headers.map((h) => `<text x="${h.x.toFixed(1)}" y="${h.y.toFixed(1)}" text-anchor="middle" class="zone-hdr">${escapeHtml(h.label)}</text>`).join("")}
      ${edgesSvg}
      ${nodesSvg}
      ${badgesSvg}
    </svg>
  `;
}

function hexPoints(r) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(r * Math.cos(angle)).toFixed(1)},${(r * Math.sin(angle)).toFixed(1)}`);
  }
  return pts.join(" ");
}

function renderHiveSvg(snap, project) {
  if (state.roster.length === 0) return renderSpatialConstellationSvg(snap, project);
  const R = 58;
  const ordered = [...state.roster.filter((m) => m.isMaster), ...state.roster.filter((m) => !m.isMaster)];
  const slots = generateHexSpiralSlots(ordered.length);
  const maxRing = slots.reduce((mx, s) => Math.max(mx, s.ring), 1);
  const svgH = Math.max(360, 180 + maxRing * 190);
  const svgW = Math.max(760, 220 + maxRing * 220);
  const cx = svgW / 2;
  const cy = svgH / 2;
  const polyPts = hexPoints(R - 4);
  const coords = {};
  ordered.forEach((m, idx) => {
    const ax = slots[idx];
    coords[m.id] = { x: cx + R * Math.sqrt(3) * (ax.q + ax.r / 2), y: cy + 1.5 * R * ax.r };
  });

  const edgesSvg = snap.edges
    .map((e) => {
      const a = coords[e.from];
      const b = coords[e.to];
      if (!a || !b || e.from === e.to) return "";
      return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${edgeVisuals(e).color}" stroke-width="1.5" stroke-opacity="0.55" />`;
    })
    .join("");

  const cellsSvg = Object.entries(coords)
    .map(([id, p]) => {
      const w = snap.workers[id] || getMember(id);
      const dotFill = w.status === "working" ? "var(--blue)" : w.status === "done" ? "var(--green)" : "var(--subtle)";
      return `
        <g class="node-g" data-graph-node="${escapeHtml(id)}" transform="translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)})">
          <polygon points="${polyPts}" class="node-card" />
          <use href="#brand-${w.cluster}" x="-8" y="-28" width="16" height="16" />
          <text y="3" text-anchor="middle" class="node-handle" style="font-size:10px">${escapeHtml(truncateText(w.handle.replace("@", ""), 12))}</text>
          <circle cx="0" cy="20" r="3.2" fill="${dotFill}" />
        </g>
      `;
    })
    .join("");

  return `<svg viewBox="0 0 ${svgW} ${svgH}" class="spatial-svg" style="max-width:${svgW}px;transform:scale(${state.zoom})"><defs>${BRANDS.svgSymbols}</defs>${edgesSvg}${cellsSvg}</svg>`;
}

function renderPhaseTrack(snap) {
  const order = ["triage", "execute", "jury", "adapt", "done"];
  const curIdx = order.indexOf(snap.phase);
  const steps = [
    { id: "triage", lbl: "Triage" },
    { id: "execute", lbl: "Exécution" },
    { id: "jury", lbl: "Jury" },
    { id: "done", lbl: "Synthèse" },
  ];
  return `
    <div class="phase-track">
      ${steps
        .map((st, i) => {
          const idx = order.indexOf(st.id);
          const cls = snap.maxSeq === 0 ? "" : snap.phase === "done" || (curIdx > idx && curIdx >= 0) ? "done" : snap.phase === st.id || (st.id === "jury" && snap.phase === "adapt") ? "active" : "";
          return `${i > 0 ? `<span style="color:var(--subtle);font-size:10px">›</span>` : ""}<span class="phase-step ${cls}">${st.lbl}</span>`;
        })
        .join("")}
    </div>
  `;
}

function getAtSuggestions() {
  const base = [
    { handle: "@all", desc: "Toute l'équipe" },
    { handle: "@gpt-master", desc: "ChatGPT Master" },
    { handle: "@claude-master", desc: "Claude (Mode Lite)" },
  ];
  const seen = new Set(base.map((x) => x.handle));
  for (const m of state.roster) {
    if (!seen.has(m.handle)) {
      seen.add(m.handle);
      base.push({ handle: m.handle, desc: m.role || m.name });
    }
  }
  const m = state.quickDraft.match(/(?:^|\s)(@[a-z0-9_-]*)$/i);
  if (!m) return [];
  const q = m[1].toLowerCase();
  return base.filter((b) => b.handle.toLowerCase().startsWith(q)).slice(0, 6);
}

function renderQuickComposer(project, snap) {
  const est = state.preflightEstimate;
  const suggestions = state.quickAcOpen ? getAtSuggestions() : [];
  const estChip = est && est.inputTokens > 0
    ? `≈ ${formatTok(est.inputTokens + est.outputTokensEstimate)} tok${est.compressionPct ? ` · 🗜 −${est.compressionPct}%` : ""}${est.diffHunksIncluded ? ` · ${est.diffHunksIncluded} diff` : ""} · ${est.claudeCallsExpected === 0 ? "🛡 Claude 0" : `Claude ${est.claudeCallsExpected}`}`
    : project.claudeLite?.enabled
      ? "🛡 Claude-Lite actif · tape @ pour cibler un agent"
      : "Tape @ pour cibler un agent · Entrée pour envoyer";

  return `
    <div class="qc-dock">
      ${
        suggestions.length > 0
          ? `<div class="qc-ac-menu" role="listbox">
               ${suggestions
                 .map(
                   (s, i) => `
                 <button class="qc-ac-item ${i === state.quickAcIndex ? "active" : ""}" data-qc-pick="${escapeHtml(s.handle)}">
                   <strong>${escapeHtml(s.handle)}</strong>
                   <span style="font-size:10.5px;color:var(--muted)">${escapeHtml(truncateText(s.desc, 22))}</span>
                 </button>
               `
                 )
                 .join("")}
             </div>`
          : ""
      }
      <div class="qc-presets">
        ${QUICK_PRESETS.map((pr) => `<button class="qc-chip ${pr.execMode && state.quickExecModeOverride === pr.execMode ? "is-blue" : ""}" style="${pr.execMode && state.quickExecModeOverride === pr.execMode ? "border-color:var(--blue);color:var(--blue);background:var(--blue-tint)" : ""}" data-qc-preset="${pr.id}">${escapeHtml(pr.label)}</button>`).join("")}
        ${state.quickExecModeOverride === "debate" ? `<span style="font-size:10.3px;color:var(--blue);font-weight:600">⚖️ Mode Débat Éco actif (≤100 mots/IA)</span>` : ""}
        ${
          est?.similarHit?.found
            ? `<span class="ap-pill is-amber" style="height:20px;font-size:10.2px;margin-left:auto" title="SimHash L2 consultatif (aucune réutilisation aveugle)">⚡ Similaire ${est.similarHit.similarityPct}% en cache</span>`
            : ""
        }
      </div>
      <div class="qc-box">
        <textarea id="qc-input" class="qc-input" rows="1" placeholder="Piloter le Swarm en direct (ex: @gpt-master analyse ce diff…) · ⌘K">${escapeHtml(state.quickDraft)}</textarea>
        <button class="ap-send-btn" id="qc-send" ${snap.isRunning || state.quickSending ? "disabled" : ""} title="Envoyer au Swarm">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>
        </button>
      </div>
      <div class="qc-meta">
        <span id="qc-est-chip">${escapeHtml(estChip)}</span>
        <span style="font-size:10.3px;color:var(--subtle)">Préflight local · 0 token</span>
      </div>
    </div>
  `;
}

function computeSessionTokenMetrics(run) {
  const uGpt = run?.usageStats?.chatgpt || { inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0 };
  const uClaude = run?.usageStats?.claude || { inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0 };
  const gptNew = (Number(uGpt.inputTokens) || 0) + (Number(uGpt.outputTokens) || 0);
  const claudeNew = (Number(uClaude.inputTokens) || 0) + (Number(uClaude.outputTokens) || 0);
  const cachedAll = (Number(uGpt.cachedTokens) || 0) + (Number(uClaude.cachedTokens) || 0);
  const usedNew = gptNew + claudeNew;
  const savedSess = (Number(run?.ecoReport?.savedTokens) || 0) + (Number(run?.ecoReport?.sessionSavedTokens) || 0) + Math.round(cachedAll * 0.9);
  return { gptNew, claudeNew, usedNew, cachedAll, savedSess };
}

function renderSessionBarInnerHtml(snap) {
  const m = computeSessionTokenMetrics(state.liveRun);
  const workingList = Object.values(snap.workers).filter((w) => w.status === "working");
  const liveLabel = workingList.length > 0
    ? `<span class="st-dot working dot-pulse"></span> <strong style="color:var(--blue)">${workingList.length} en réflexion</strong> (${workingList.map((w) => escapeHtml(w.handle)).join(", ")})`
    : snap.maxSeq > 0
      ? `<span class="st-dot done"></span> <strong>${state.roster.length} agents</strong> · ${snap.maxSeq} notes`
      : `<span class="st-dot waiting"></span> <span>Session prête</span>`;

  const pctSaved = m.usedNew + m.savedSess > 0 ? Math.round((m.savedSess * 100) / (m.usedNew + m.savedSess)) : 0;

  return `
    <div class="session-stat">${liveLabel}</div>
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      <span class="session-stat" title="Nouveaux tokens (hors prompt-cache) : ChatGPT ${m.gptNew.toLocaleString()} · Claude ${m.claudeNew.toLocaleString()} · Prompt-cached ${m.cachedAll.toLocaleString()}">
        Session : <strong>${formatTok(m.usedNew) || "0"} new</strong>
        ${m.cachedAll > 0 ? `<span style="color:var(--subtle)">(⚡ ${formatTok(m.cachedAll)} cached)</span>` : ""}
      </span>
      <span class="session-stat" style="color:var(--green)">
        💚 Économisés : <strong style="color:var(--green)">${formatTok(m.savedSess) || "0"} tok</strong>${pctSaved > 0 ? ` (−${pctSaved}%)` : ""}
      </span>
    </div>
  `;
}

function kindMetaForNote(kind, score, cached) {
  if (cached) return { label: "⚡ Cache", cls: "is-amber" };
  if (kind === "assign" || kind === "dispatch") return { label: "📋 Demande", cls: "is-blue" };
  if (kind === "proposal") return { label: "💡 Plan", cls: "is-blue" };
  if (kind === "deliverable") return { label: "✅ Livrable", cls: "is-green" };
  if (kind === "verdict") return { label: `★ ${score ?? ""}/10`, cls: "is-green" };
  if (kind === "adapted") return { label: "🔄 V2", cls: "is-blue" };
  if (kind === "relay") return { label: "⚡ Relais", cls: "is-amber" };
  if (kind === "final") return { label: "🏁 Synthèse", cls: "is-green" };
  return { label: "💬 Note", cls: "" };
}

function renderLiveFeedItemsHtml(snap) {
  const cards = [];
  const workingWorkers = Object.values(snap.workers).filter((w) => w.status === "working");
  for (const w of workingWorkers) {
    const sec = w.startedAt ? Math.max(1, Math.round((Date.now() - w.startedAt) / 1000)) : 1;
    const text = w.liveThought || w.livePreview || w.liveActivity || "En cours de réflexion…";
    cards.push(`
      <div class="note-card is-live" data-feed-inspect="${escapeHtml(w.id)}">
        <div class="note-head">
          <span class="st-dot working dot-pulse"></span>
          ${BRANDS[w.cluster] || ""}
          <strong>${escapeHtml(w.handle)}</strong>
          <span class="note-badge is-blue">${escapeHtml(w.liveActivity || "🧠 Réflexion…")}</span>
          <span style="margin-left:auto;font:600 10.5px ui-monospace,monospace;color:var(--blue)">${sec}s</span>
        </div>
        <div class="note-body" style="color:var(--fg)">${escapeHtml(truncateText(text, 160))}</div>
      </div>
    `);
  }

  const recentPosts = [...snap.posts].reverse().slice(0, 12);
  for (const p of recentPosts) {
    const m = getMember(p.from);
    const snippet = cleanLiveSummary(p.note || p.content || p.title || "", 145);
    const tokChip = p.cached ? "⚡ 0 tok" : (p.billedTokens || p.tokens) ? `${formatTok(p.billedTokens || p.tokens)} tok` : "";
    const accentDot = p.kind === "assign" || p.kind === "dispatch" || p.kind === "proposal" ? "var(--blue)" : p.kind === "relay" ? "var(--amber)" : "var(--green)";
    cards.push(`
      <div class="note-card" data-feed-seq="${p.seq}" data-feed-agent="${escapeHtml(m.id)}">
        <div class="note-head">
          <span class="st-dot" style="background:${accentDot}"></span>
          ${BRANDS[m.cluster] || ""}
          <strong>${escapeHtml(p.fromHandle)}</strong>
          ${p.toHandle && p.toHandle !== p.fromHandle ? `<span style="color:var(--muted)">→ <strong>${escapeHtml(p.toHandle)}</strong></span>` : ""}
          ${typeof p.score === "number" ? `<span class="note-badge is-green">★ ${p.score}/10</span>` : ""}
          ${tokChip ? `<span style="font-size:10.2px;color:var(--subtle)">${escapeHtml(tokChip)}</span>` : ""}
          <span style="margin-left:auto;font:500 10px ui-monospace,monospace;color:var(--subtle)">#${p.seq}</span>
        </div>
        <div class="note-body">${escapeHtml(snippet)}</div>
      </div>
    `);
  }

  if (cards.length === 0) {
    return `<div style="padding:18px;text-align:center;color:var(--subtle);font-size:11.5px">Les résumés en direct de ce que fait chaque IA apparaîtront ici dès le lancement.</div>`;
  }
  return cards.join("");
}

function renderApprovalGateBanner() {
  const gate = state.liveRun?.pendingGate;
  if (!gate || state.liveRun?.status !== "awaiting_approval") return "";
  return `
    <div class="gate-banner">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12px">
        <span><strong>✋ Validation avant exécution</strong> · ${gate.chatgptWorkers} ChatGPT · ${gate.claudeWorkers} Claude · ≈ ${formatTok(gate.estimatedTokens) || 0} tok${gate.worktreeActive ? " · 🌿 Git Worktrees isolés" : ""}</span>
        <span style="font-size:11px;color:var(--muted)">0 token consommé tant que tu n'approuves pas</span>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <input id="inp-gate-steer" class="ap-input" style="flex:1;min-width:170px;height:28px;font-size:11.5px" placeholder="Consigne de réorientation optionnelle…" value="${escapeHtml(state.gateSteeringDraft)}" />
        <button class="ap-pill is-blue" id="btn-gate-approve">▶ Approuver & Lancer</button>
        <button class="ap-pill is-green" id="btn-gate-auto">⚡ Approuver + Auto</button>
        <button class="ap-pill is-ghost" id="btn-gate-reject">✕ Annuler</button>
      </div>
    </div>
  `;
}

function renderDebateBoardPanel() {
  const db = state.liveRun?.debateBoard;
  if (!db || !Array.isArray(db.ballots) || db.ballots.length === 0) return "";
  return `
    <section class="panel-strip" aria-label="Débat et Consensus Éco">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px">
        <strong>⚖️ Débat Éco · Consensus ${db.consensusPct}% (<span class="vote-pill ${db.majorityVote}">${db.majorityVote}</span>)</strong>
        <span style="color:var(--muted);font-size:10.8px">${db.counts?.PRO || 0} PRO · ${db.counts?.HYBRID || 0} HYBRID · ${db.counts?.CON || 0} CON</span>
      </div>
      ${db.localSummary ? `<div style="font-size:11.4px;color:var(--fg);padding:5px 8px;border-radius:8px;background:var(--blue-tint)">💡 ${escapeHtml(db.localSummary)}</div>` : ""}
      <div class="debate-grid">
        ${db.ballots
          .map(
            (b) => `
          <div class="debate-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
              <span style="display:inline-flex;align-items:center;gap:5px;font-weight:600">${BRANDS[b.cluster] || ""} ${escapeHtml(b.handle)}</span>
              <span><span class="vote-pill ${b.vote}">${b.vote}</span> <span style="color:var(--muted);font-size:10.2px">${b.confidence}/10</span></span>
            </div>
            <div style="color:var(--fg)">${escapeHtml(b.stance)}</div>
            ${b.pros ? `<div style="color:var(--green);font-size:10.6px">+ ${escapeHtml(b.pros)}</div>` : ""}
            ${b.risk ? `<div style="color:var(--amber);font-size:10.6px">! ${escapeHtml(b.risk)}</div>` : ""}
          </div>
        `
          )
          .join("")}
      </div>
    </section>
  `;
}

function renderColorizedDiffHtml(patch) {
  return String(patch || "")
    .split(/\r?\n/)
    .slice(0, 260)
    .map((line) => {
      const cls = line.startsWith("+++") || line.startsWith("---") || line.startsWith("@@") ? "hunk" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "";
      return `<span class="diff-ln ${cls}">${escapeHtml(line)}</span>`;
    })
    .join("");
}

function renderWorktreesPanel(project) {
  const wts = (state.liveRun?.worktrees || []).filter((w) => ["ready", "applied", "rolled_back"].includes(w.status));
  if (wts.length === 0) return "";
  const verifyCmd = project?.verification?.command || "";
  const ov = state.worktreeOverlaps;
  const sevLabel = (s) => (s === "path_conflict" ? "Conflit chemin" : s === "line_overlap" ? "Lignes communes" : "Même fichier");
  const sevColor = (s) => (s === "path_conflict" ? "var(--red)" : s === "line_overlap" ? "var(--amber)" : "var(--blue)");
  return `
    <section class="panel-strip" aria-label="Git Worktrees isolés">
      <div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;gap:8px;flex-wrap:wrap">
        <strong>🌿 Git Worktrees isolés (${wts.length}) — Sélection par fichier & Vérification</strong>
        <button class="ap-pill is-ghost" style="height:22px;font-size:10.5px" id="btn-clean-orphan-wt" title="Nettoyer les worktrees orphelins propres">🧹 Orphelins</button>
      </div>
      ${
        ov?.hasOverlaps
          ? `<div style="padding:8px 10px;border-radius:10px;border:1px solid rgba(255,159,10,.35);background:rgba(255,159,10,.08);font-size:11.2px;display:flex;flex-direction:column;gap:5px">
               <strong style="color:var(--amber)">⚠ Chevauchement détecté entre workers (${ov.overlapCount} fichier(s) · 0 token LLM)</strong>
               ${ov.files
                 .slice(0, 6)
                 .map((f) => {
                   const ranges = (f.collidingRanges || []).slice(0, 3).map((r) => (r.start === r.end ? `L${r.start}` : `L${r.start}–L${r.end}`)).join(", ");
                   return `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                     <span style="padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;background:rgba(255,255,255,.06);color:${sevColor(f.severity)}">${sevLabel(f.severity)}</span>
                     <code>${escapeHtml(f.file)}</code>
                     <span style="color:var(--muted)">${f.workers.map((w) => escapeHtml(w.workerHandle)).join(" ↔ ")}${ranges ? ` (${ranges})` : ""}</span>
                   </div>`;
                 })
                 .join("")}
             </div>`
          : ""
      }
      ${wts
        .map((wt) => {
          const files = wt.files || [];
          if (!state.wtSelectedFiles[wt.id]) {
            const initMap = {};
            for (const f of files) initMap[f.file] = true;
            state.wtSelectedFiles[wt.id] = initMap;
          }
          const selMap = state.wtSelectedFiles[wt.id];
          const selCount = files.filter((f) => selMap[f.file] !== false).length;
          const v = wt.verification;
          return `
        <div class="wt-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <span style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap">
              <strong>${escapeHtml(wt.workerHandle)}</strong>
              <span style="color:var(--muted)">${selCount}/${files.length} fichier(s)</span>
              ${v ? `<span class="v-badge ${escapeHtml(v.status)}" title="${escapeHtml(v.output || "")}">${escapeHtml(v.status)}${v.durationMs ? ` ${(v.durationMs / 1000).toFixed(1)}s` : ""}</span>` : ""}
            </span>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              <button class="ap-pill is-ghost" style="height:22px;font-size:10.5px" data-wt-toggle="${escapeHtml(wt.id)}">${state.expandedWtId === wt.id ? "Masquer diff" : "Voir diff"}</button>
              ${
                wt.status === "ready"
                  ? `${verifyCmd ? `<button class="ap-pill" style="height:22px;font-size:10.5px" data-wt-verify="${escapeHtml(wt.id)}" data-wt-allow-scripts="${v?.status === "WARN_SCRIPT_EDITED" ? "1" : "0"}">${v?.status === "WARN_SCRIPT_EDITED" ? "⚠ Confirmer & Tester" : "🧪 Tester"}</button>` : ""}
                     <button class="ap-pill is-green" style="height:22px;font-size:10.5px" data-wt-apply="${escapeHtml(wt.id)}" ${selCount === 0 ? "disabled" : ""}>✓ Appliquer (${selCount})</button>
                     <button class="ap-pill is-ghost" style="height:22px;font-size:10.5px" data-wt-discard="${escapeHtml(wt.id)}">✕ Rejeter</button>`
                  : wt.status === "applied"
                    ? `<span style="color:var(--green);font-weight:600">✓ Appliqué</span>${wt.rollbackPatch ? `<button class="ap-pill is-amber" style="height:22px;font-size:10.5px" data-wt-rollback="${escapeHtml(wt.id)}">↩ Annuler patch</button>` : ""}`
                    : `<span style="color:var(--muted)">↩ Annulé</span>`
              }
            </div>
          </div>
          ${
            wt.status === "ready" && files.length > 0
              ? `<div style="display:flex;gap:8px;flex-wrap:wrap;font-size:10.8px">
                   ${files
                     .map(
                       (f) => `
                     <label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;padding:2px 6px;border-radius:6px;background:var(--surface)">
                       <input type="checkbox" data-wt-file="${escapeHtml(wt.id)}::${escapeHtml(f.file)}" ${selMap[f.file] !== false ? "checked" : ""} />
                       <code>${escapeHtml(f.file)}</code>
                       <span style="color:var(--green)">+${f.additions}</span><span style="color:var(--red)">-${f.deletions}</span>
                     </label>
                   `
                     )
                     .join("")}
                 </div>`
              : ""
          }
          ${v?.status === "WARN_SCRIPT_EDITED" || v?.status === "FAIL" ? `<div style="font-size:10.8px;color:var(--amber);white-space:pre-wrap">${escapeHtml(truncateText(v.output || "", 260))}</div>` : ""}
          ${state.expandedWtId === wt.id && wt.patch ? `<div class="wt-patch">${renderColorizedDiffHtml(wt.patch)}</div>` : ""}
        </div>
      `;
        })
        .join("")}
    </section>
  `;
}

function renderSwarmTab(project, snap) {
  const ecoRep = state.liveRun?.ecoReport;
  return `
    <div class="ap-body-wrap">
      ${
        state.liveRun?.stale
          ? `<div class="stale-banner">
               <span>⚡ Cette mission a été interrompue (bail expiré). Aucun quota n'est consommé sans ton accord.</span>
               <button class="ap-pill is-amber" id="btn-resume-stale">Reprendre maintenant</button>
             </div>`
          : state.journalSummary?.resumableCount > 0 && state.liveRun?.status !== "running"
            ? `<div class="stale-banner">
                 <span>🧾 Journal durable : <strong>${state.journalSummary.resumableCount}</strong> worker(s) incomplet(s) (${escapeHtml((state.journalSummary.resumableHandles || []).join(", "))}). Les workers déjà terminés sont préservés.</span>
                 <button class="ap-pill is-amber" id="btn-resume-failed">⚡ Reprendre échoués (${state.journalSummary.resumableCount})</button>
               </div>`
            : ""
      }

      ${renderApprovalGateBanner()}

      <div class="session-bar" id="live-session-bar">
        ${renderSessionBarInnerHtml(snap)}
      </div>

      <div class="ap-subtoolbar">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <div class="ap-seg">
            <button class="ap-seg-btn ${state.graphMode === "constellation" ? "active" : ""}" data-graph-mode="constellation">Espace 3-IA</button>
            <button class="ap-seg-btn ${state.graphMode === "hive" ? "active" : ""}" data-graph-mode="hive">Ruche</button>
          </div>
          ${renderPhaseTrack(snap)}
          ${ecoRep?.savedTokens > 0 ? `<span class="ap-pill is-green" style="height:22px;font-size:10.5px;cursor:default">🗜 −${ecoRep.compressionPct}%</span>` : ""}
        </div>

        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <button class="ap-pill" id="btn-oneclick-diff" title="Revoir immédiatement ton git diff courant en 1 clic">🔍 Revoir diff</button>
          <button class="ap-pill ${state.showLiveNotes ? "is-blue" : ""}" id="btn-tog-notes" title="Afficher/Masquer les résumés en direct">📝 Notes</button>
          <button class="ap-pill" id="btn-open-cmd" title="Palette & Mission rapide (⌘K)">🚀 ⌘K</button>
          <button class="ap-pill ${state.showAddAgentForm ? "is-blue" : ""}" id="btn-tog-add-agent">＋ Agent</button>
          ${
            snap.maxSeq > 0
              ? `<button class="ap-pill" id="rp-play">${state.replayPlaying ? "⏸" : "▶"}</button>
                 <input type="range" id="rp-slider" style="width:68px;accent-color:var(--blue)" min="0" max="${snap.maxSeq}" value="${snap.effectiveSeq}" />
                 <span style="font:500 11px ui-monospace,monospace;color:var(--muted)">#${snap.effectiveSeq}/${snap.maxSeq}</span>
                 ${!snap.isLive ? `<button class="ap-pill is-blue" id="rp-live">Direct</button>` : ""}`
              : ""
          }
          ${state.roster.length > 0 ? `<button class="ap-pill is-ghost" id="btn-reset-session">Effacer</button>` : ""}
        </div>
      </div>

      ${
        state.showAddAgentForm
          ? `<div class="ap-subtoolbar" style="background:var(--surface)">
               <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;width:100%">
                 <select id="add-ag-cluster" class="ap-select" style="width:112px;height:29px;font-size:12px">
                   <option value="chatgpt" ${state.newAgentCluster === "chatgpt" ? "selected" : ""}>ChatGPT</option>
                   <option value="claude" ${state.newAgentCluster === "claude" ? "selected" : ""}>Claude</option>
                   <option value="gemini" ${state.newAgentCluster === "gemini" ? "selected" : ""}>Gemini</option>
                 </select>
                 <select id="add-ag-model" class="ap-select" style="width:195px;height:29px;font-size:12px">
                   ${state.modelCatalog.filter((m) => m.group === state.newAgentCluster).map((m) => `<option value="${escapeHtml(m.model)}">${escapeHtml(m.label)}</option>`).join("")}
                 </select>
                 <input id="add-ag-role" class="ap-input" style="flex:1;min-width:140px;height:29px;font-size:12px" placeholder="Spécialité (ex: Sécurité, Perf Rust…)" value="${escapeHtml(state.newAgentRole)}" />
                 <button class="ap-pill is-blue" id="btn-confirm-add-agent">Ajouter</button>
               </div>
             </div>`
          : ""
      }

      <div class="ap-workspace-row">
        <div class="ap-stage" id="live-swarm-canvas">
          ${state.graphMode === "hive" ? renderHiveSvg(snap, project) : renderSpatialConstellationSvg(snap, project)}
        </div>
        ${renderAgentInspectorSheet(project, snap)}
      </div>

      ${renderDebateBoardPanel()}
      ${renderWorktreesPanel(project)}

      ${
        state.showLiveNotes
          ? `<section class="live-feed-pane" aria-label="Résumés en direct">
               <div class="live-feed-head">
                 <span>📝 Résumés en direct — Activité des agents</span>
                 <button class="ap-pill is-ghost" style="height:18px;padding:0 6px;font-size:10.2px" data-switch-tab="traces">Détails →</button>
               </div>
               <div class="live-feed-list" id="live-feed-list">
                 ${renderLiveFeedItemsHtml(snap)}
               </div>
             </section>`
          : ""
      }

      ${
        state.roster.length > 0
          ? `<div class="zoom-dock" style="bottom:${state.showLiveNotes ? 286 : 112}px">
               <button class="zoom-btn" id="zm-out" title="Dézoomer (-)">−</button>
               <button class="zoom-btn" id="zm-reset" style="width:auto;padding:0 7px;font-size:10.5px" title="Réinitialiser (0)">${Math.round(state.zoom * 100)}%</button>
               <button class="zoom-btn" id="zm-in" title="Zoomer (+)">＋</button>
             </div>`
          : ""
      }

      ${renderQuickComposer(project, snap)}
    </div>
  `;
}

function renderRecoverySparklineSvg(tl, strokeColor) {
  const pts = Array.isArray(tl?.points) && tl.points.length > 1 ? tl.points : [0, 0];
  const maxVal = Math.max(1, ...pts);
  const w = 240;
  const h = 38;
  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * w;
    const y = h - 4 - (v / maxVal) * (h - 9);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `M 0,${h} L ${coords.join(" L ")} L ${w},${h} Z`;
  const line = `M ${coords.join(" L ")}`;
  return `
    <svg viewBox="0 0 ${w} ${h}" class="sparkline-svg" preserveAspectRatio="none" aria-label="Courbe récupération 5h">
      <path d="${area}" fill="${strokeColor}" fill-opacity="0.14" />
      <path d="${line}" fill="none" stroke="${strokeColor}" stroke-width="1.6" stroke-linecap="round" />
    </svg>
  `;
}

// ---------- 2. DEDICATED ECONOMY & QUOTA SHIELD COCKPIT ----------
function renderEcoTab(project) {
  const sav = state.savings || {};
  const totalSaved =
    (sav.tokensSavedByCompression || 0) +
    (sav.tokensSavedByCache || 0) +
    (sav.tokensSavedByClaudeLite || 0) +
    (sav.tokensSavedByCliIsolation || 0) +
    Math.round((sav.tokensSavedByPromptCache || 0) * 0.9);
  const totalCacheChecks = (sav.cacheHits || 0) + (sav.cacheMisses || 0);
  const cacheHitRate = totalCacheChecks > 0 ? Math.round(((sav.cacheHits || 0) * 100) / totalCacheChecks) : 0;
  const uGpt = state.usageStats?.chatgpt || { calls: 0, totalTokens: 0, outputTokens: 0, pressure5hPct: 0, reservedUnits: 0 };
  const uClaude = state.usageStats?.claude || { calls: 0, totalTokens: 0, outputTokens: 0, pressure5hPct: 0, reservedUnits: 0 };
  const lite = project.claudeLite || { enabled: true, maxTier: "sonnet", maxSharePct: 25, blockImplicitWake: true, maxContextTokens: 1800 };
  const eco = project.eco || { compression: "balanced", cacheEnabled: true, cacheTtlSecs: 1800, maxContextTokens: 2800 };
  const rust = state.rustEngine || { engine: "js-fallback", avgLatencyMs: 0, calls: 0 };
  const cacheKb = Math.round(((state.cacheStats?.bytes || 0) / 1024) * 10) / 10;

  const gaugeColor = (pct) => (pct >= 75 ? "var(--red)" : pct >= 40 ? "var(--amber)" : "var(--green)");
  const hmColor = (score) => (score >= 92 ? "var(--green-tint);color:var(--green)" : score >= 88 ? "var(--blue-tint);color:var(--blue)" : "var(--surface-2);color:var(--muted)");

  return `
    <div class="ap-page">
      <div class="ap-kpi-grid">
        <div class="ap-kpi">
          <span class="ap-kpi-lbl">Tokens Économisés</span>
          <span class="ap-kpi-val" style="color:var(--green)">${totalSaved.toLocaleString()}</span>
          <span class="ap-kpi-sub">⚡ Iso ${formatTok(sav.tokensSavedByCliIsolation || 0) || 0} · 🗜 ${formatTok(sav.tokensSavedByCompression || 0) || 0} · 💾 ${formatTok((sav.tokensSavedByCache || 0) + Math.round((sav.tokensSavedByPromptCache || 0) * 0.9)) || 0} · 🛡 ${formatTok(sav.tokensSavedByClaudeLite || 0) || 0}</span>
        </div>
        <div class="ap-kpi">
          <span class="ap-kpi-lbl">Valeur API Préservée</span>
          <span class="ap-kpi-val">~$${(sav.estimatedUsdSaved || 0).toFixed(2)}</span>
          <span class="ap-kpi-sub">$0 clé API · ${sav.claudeCallsOffloaded || 0} appels Claude évités</span>
        </div>
        <div class="ap-kpi">
          <span class="ap-kpi-lbl">Cache SHA-256</span>
          <span class="ap-kpi-val" style="color:var(--blue)">${cacheHitRate}%</span>
          <span class="ap-kpi-sub">${sav.cacheHits || 0} hits · ${state.cacheStats?.entries || 0} entrées (${cacheKb} KB)</span>
        </div>
        <div class="ap-kpi">
          <span class="ap-kpi-lbl">Moteur Eco Natif</span>
          <span class="ap-kpi-val" style="color:${rust.engine === "rust" ? "var(--rust)" : "var(--muted)"}">${rust.engine === "rust" ? "⚡ Rust" : "JS Fallback"}</span>
          <span class="ap-kpi-sub">${rust.avgLatencyMs || 0} ms moy. · cal. ${sav.tokenCalibration || 1}×</span>
        </div>
      </div>

      <div class="ap-group-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap">
          <div>
            <div style="font-weight:600;font-size:14px">🛡 Claude-Lite Guardian (Protection Forfait Claude)</div>
            <div style="font-size:12px;color:var(--muted)">Préserve activement tes limites 5h Claude en priorisant ChatGPT & Gemini sur les tâches lourdes.</div>
          </div>
          <button class="ap-pill ${lite.enabled ? "is-green" : ""}" id="eco-toggle-lite">
            ${lite.enabled ? "🛡 Activé (Protégé)" : "Activer Claude-Lite"}
          </button>
        </div>

        <div class="ap-grid-2">
          <div class="row-between">
            <span style="font-size:12px">Plafond modèle Claude</span>
            <div class="ap-seg">
              ${[
                ["haiku", "Haiku Max"],
                ["sonnet", "Sonnet Max"],
                ["opus", "Opus"],
              ]
                .map(([t, l]) => `<button class="ap-seg-btn ${lite.maxTier === t ? "active" : ""}" data-lite-tier="${t}">${l}</button>`)
                .join("")}
            </div>
          </div>

          <div class="row-between">
            <span style="font-size:12px">Part max Claude : <strong id="lbl-lite-share">${lite.maxSharePct}%</strong></span>
            <input type="range" id="rng-lite-share" style="accent-color:var(--green)" min="0" max="100" step="5" value="${lite.maxSharePct}" />
          </div>

          <div class="row-between">
            <span style="font-size:12px">Budget contexte Claude : <strong id="lbl-lite-ctx">${lite.maxContextTokens} tok</strong></span>
            <input type="range" id="rng-lite-ctx" style="accent-color:var(--green)" min="600" max="4000" step="200" value="${lite.maxContextTokens}" />
          </div>

          <label class="row-between">
            <span style="font-size:12px">Bloquer réveils implicites (failover / jury)</span>
            <input type="checkbox" id="chk-lite-block" ${lite.blockImplicitWake ? "checked" : ""} />
          </label>
        </div>
      </div>

      <div class="ap-group-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap">
          <div>
            <div style="font-weight:600;font-size:14px">🗜 Compression BM25 & Cache Disque SHA-256</div>
            <div style="font-size:12px;color:var(--muted)">Ordre déterministe des chunks pour maximiser le prompt-cache natif OpenAI & Anthropic.</div>
          </div>
          <button class="ap-pill" id="btn-clear-cache">Vider le cache (${state.cacheStats?.entries || 0})</button>
        </div>

        <div class="ap-grid-2">
          <div class="row-between">
            <span style="font-size:12px">Compression BM25</span>
            <div class="ap-seg">
              ${[
                ["off", "Off"],
                ["balanced", "Équilibrée"],
                ["aggressive", "Agressive"],
              ]
                .map(([c, l]) => `<button class="ap-seg-btn ${eco.compression === c ? "active" : ""}" data-eco-comp="${c}">${l}</button>`)
                .join("")}
            </div>
          </div>

          <div class="row-between">
            <span style="font-size:12px">Budget contexte global : <strong id="lbl-eco-ctx">${eco.maxContextTokens} tok</strong></span>
            <input type="range" id="rng-eco-ctx" style="accent-color:var(--blue)" min="1000" max="8000" step="200" value="${eco.maxContextTokens}" />
          </div>

          <label class="row-between">
            <span style="font-size:12px">Cache SHA-256 lecture seule + Singleflight</span>
            <input type="checkbox" id="chk-eco-cache" ${eco.cacheEnabled !== false ? "checked" : ""} />
          </label>

          <div class="row-between">
            <span style="font-size:12px">Durée de vie (TTL)</span>
            <select id="sel-eco-ttl" class="ap-select" style="width:130px;height:28px">
              ${[
                [300, "5 minutes"],
                [1800, "30 minutes"],
                [7200, "2 heures"],
                [86400, "24 heures"],
              ]
                .map(([v, l]) => `<option value="${v}" ${Number(eco.cacheTtlSecs) === v ? "selected" : ""}>${l}</option>`)
                .join("")}
            </select>
          </div>
        </div>
      </div>

      <div class="ap-group-card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <div>
            <div style="font-weight:600;font-size:14px">Fenêtres Glissantes 5 heures (300 tranches d'1 min)</div>
            <div style="font-size:12px;color:var(--muted)">Estimation locale pondérée par volume réel observé + réservations atomiques en cours.</div>
          </div>
          <button class="ap-pill" id="btn-reset-quotas">Réinitialiser pauses quota</button>
        </div>

        <div class="ap-grid-2">
          ${[
            { id: "chatgpt", name: "ChatGPT (Quota local)", u: uGpt, tl: state.quotaTimeline?.chatgpt },
            { id: "claude", name: "Claude (Quota local)", u: uClaude, tl: state.quotaTimeline?.claude },
          ]
            .map(
              (g) => {
                const clr = gaugeColor(g.u.pressure5hPct || 0);
                const recovTxt =
                  g.tl?.nextDropInMin
                    ? `+${g.tl.nextDropUnits} u libérées dans ${g.tl.nextDropInMin} min`
                    : "Quota local disponible (fenêtre vide)";
                return `
            <div style="padding:11px 13px;border-radius:12px;background:var(--bg);border:1px solid var(--hairline);display:flex;flex-direction:column;gap:6px">
              <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px">
                <span style="display:inline-flex;align-items:center;gap:6px;font-weight:600">${BRANDS[g.id]} ${g.name}</span>
                <span style="color:${clr};font-weight:600">${g.u.pressure5hPct || 0}% · ${g.u.calls} appels</span>
              </div>
              <div class="meter-bar">
                <div class="meter-fill" style="width:${Math.max(3, g.u.pressure5hPct || 0)}%;background:${clr}"></div>
              </div>
              ${renderRecoverySparklineSvg(g.tl, clr)}
              <div style="display:flex;align-items:center;justify-content:space-between;font-size:10.8px;color:var(--muted)">
                <span>${escapeHtml(recovTxt)}</span>
                <span>${g.u.cachedTokens.toLocaleString()} cached${g.u.reservedUnits ? ` · ${g.u.reservedUnits}u rés.` : ""}</span>
              </div>
            </div>
          `;
              }
            )
            .join("")}
        </div>
      </div>

      <div class="ap-group-card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <div>
            <div style="font-weight:600;font-size:14px">Matrice de Compétences Auto-Apprenante</div>
            <div style="font-size:12px;color:var(--muted)">Affinée automatiquement à chaque verdict du Jury Croisé (/10).</div>
          </div>
          <button class="ap-pill" id="btn-reset-skills">Réinitialiser</button>
        </div>
        <div style="overflow-x:auto">
          <table class="hm-table">
            <thead>
              <tr>
                <th>Domaine</th>
                <th>Gemini</th>
                <th>ChatGPT</th>
                <th>Claude</th>
              </tr>
            </thead>
            <tbody>
              ${Object.entries(DOMAIN_LABELS)
                .map(([id, lbl]) => {
                  const g = project.skillMatrix?.gemini?.[id] ?? 88;
                  const c = project.skillMatrix?.chatgpt?.[id] ?? 89;
                  const a = project.skillMatrix?.claude?.[id] ?? 91;
                  return `<tr>
                    <td><strong>${lbl}</strong></td>
                    <td><span class="hm-pill" style="background:${hmColor(g)}">${g}</span></td>
                    <td><span class="hm-pill" style="background:${hmColor(c)}">${c}</span></td>
                    <td><span class="hm-pill" style="background:${hmColor(a)}">${a}</span></td>
                  </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

// ---------- 3. CONFIGURATION COCKPIT (Profiles + Models + ADR Memory) ----------
function renderClusterModelSelect(clusterId, tier, currentVal, enabled) {
  const models = state.modelCatalog.filter((m) => m.group === clusterId);
  const val = currentVal || "auto";
  const inCat = models.some((m) => m.model === val);
  const selVal = inCat ? val : "__custom__";
  return `
    <div style="display:flex;flex-direction:column;gap:5px;min-width:185px;flex:1">
      <span style="font-size:11px;color:var(--muted)">${tier === "master" ? "Maître (Chef d'essaim)" : "Sous-agents (Swarm & Jury)"}</span>
      <select class="ap-select" data-tier-sel="${clusterId}:${tier}" ${enabled ? "" : "disabled"}>
        ${models.map((m) => `<option value="${escapeHtml(m.model)}" ${selVal === m.model ? "selected" : ""}>${escapeHtml(m.label)}${m.badge && !m.label.startsWith("Auto") ? ` · ${m.badge}` : ""}</option>`).join("")}
        <option value="__custom__" ${selVal === "__custom__" ? "selected" : ""}>ID personnalisé…</option>
      </select>
      ${selVal === "__custom__" ? `<input type="text" class="ap-input" data-tier-custom="${clusterId}:${tier}" value="${escapeHtml(val === "auto" ? "" : val)}" placeholder="ID exact du modèle…" ${enabled ? "" : "disabled"} />` : ""}
    </div>
  `;
}

function renderConfigTab(project) {
  const curStrat = project.loadStrategy || "claude_lite";
  const defs = state.resolvedDefaults || {};

  const CLUSTERS = [
    { id: "gemini", name: "Gemini", sub: `Auto → ${defs.gemini?.masterLabel || "Actif Antigravity"}` },
    { id: "chatgpt", name: "ChatGPT", sub: `Auto → ${defs.chatgpt?.masterLabel || "GPT-6.3-Astra"} / ${defs.chatgpt?.workerLabel || "GPT-6.2-Sol"}` },
    { id: "claude", name: "Claude", sub: `Auto → ${project.claudeLite?.enabled ? "🛡 Lite (Sonnet / Haiku)" : `${defs.claude?.masterLabel || "Opus 5.6"} / Sonnet`}` },
  ];

  return `
    <div class="ap-page">
      <div class="ap-group-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px">
          <div>
            <div style="font-weight:600;font-size:14px">Profil Projet & Synchronisation</div>
            <div style="font-size:12px;color:var(--muted)">Chaque dépôt peut avoir sa propre stratégie, ses ADR et ses modèles.</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <select id="sel-project" class="ap-select" style="width:170px;height:28px">
              ${state.projects.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === project.id ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("")}
            </select>
            <button class="ap-pill" id="btn-dup-proj">Dupliquer</button>
            ${state.projects.length > 1 ? `<button class="ap-pill is-ghost" id="btn-del-proj">Supprimer</button>` : ""}
            ${state.canUpdateContext ? `<button class="ap-pill ${state.contextPinned ? "is-blue" : ""}" id="btn-sync-antigravity">${state.contextPinned ? "✓ Relié" : "Relier au chat"}</button>` : ""}
          </div>
        </div>
        <div class="ap-grid-2">
          <div style="display:flex;gap:6px">
            <input id="inp-proj-name" class="ap-input" value="${escapeHtml(project.name)}" placeholder="Nom du profil" />
            <input id="inp-proj-path" class="ap-input" value="${escapeHtml(project.path || "")}" placeholder="Chemin dossier (optionnel)" />
            <button class="ap-pill is-blue" id="btn-save-proj-meta">OK</button>
          </div>
          <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px">
            <span style="font-size:11.5px;color:var(--muted)">Mode :</span>
            <div class="ap-seg">
              ${[
                ["auto", "Auto"],
                ["swarm", "Swarm 1..N"],
                ["normal", "3 Maîtres"],
              ]
                .map(([m, lbl]) => `<button class="ap-seg-btn ${(project.execMode || "auto") === m ? "active" : ""}" data-set-execmode="${m}">${lbl}</button>`)
                .join("")}
            </div>
          </div>
        </div>
      </div>

      <div class="ap-group-card">
        <div style="font-weight:600;font-size:14px;margin-bottom:10px">Stratégie d'Orchestration & Quota</div>
        <div class="strat-grid">
          ${LOAD_STRATEGIES.map(
            (s) => `
            <button class="strat-tile ${s.isLite ? "is-lite" : ""} ${curStrat === s.id ? "active" : ""}" data-pick-strat="${s.id}">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:5px">
                <strong style="font-size:12.4px">${escapeHtml(s.title)}</strong>
                <span style="font-size:10.5px;color:var(--muted)">${escapeHtml(s.tag)}</span>
              </div>
              <div style="font-size:11.4px;color:var(--muted);line-height:1.45">${escapeHtml(s.desc)}</div>
            </button>
          `
          ).join("")}
        </div>
      </div>

      <div class="ap-group-card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;flex-wrap:wrap;gap:8px">
          <div>
            <div style="font-weight:600;font-size:14px">Familles d'IA & Détection Automatique CLI</div>
            <div style="font-size:12px;color:var(--muted)">Détecte nativement PATH, npm et tes extensions VS Code / Cursor / Antigravity.</div>
          </div>
          <button class="ap-pill" id="btn-ping-clis" ${state.pinging ? "disabled" : ""}>${state.pinging ? "Vérification…" : "Tester les connexions"}</button>
        </div>

        ${CLUSTERS.map((c) => {
          const on = Boolean(project.members?.[c.id]) && !(c.id === "gemini" && project.geminiZeroToken);
          const isLead = project.leader === c.id;
          const st = state.status?.[c.id];
          const masterVal = project.tierModels?.[c.id]?.master || "auto";
          const workerVal = project.tierModels?.[c.id]?.worker || "auto";
          return `
            <div style="padding:11px 0;border-top:1px solid var(--hairline);display:flex;flex-direction:column;gap:8px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
                  <input type="checkbox" data-tog-cluster="${c.id}" ${Boolean(project.members?.[c.id]) ? "checked" : ""} />
                  ${BRANDS[c.id]}
                  <div>
                    <span style="font-weight:600;font-size:13px">${c.name}</span>
                    <span style="font-size:11.3px;color:var(--muted);margin-left:7px">${escapeHtml(c.sub)}</span>
                  </div>
                </label>
                <div style="display:flex;align-items:center;gap:6px">
                  ${c.id !== "gemini" ? `<button class="ap-pill ${st?.ready ? "is-green" : ""}" data-setup-cli="${st?.installed ? `login_${c.id}` : `install_${c.id}`}" title="${escapeHtml(st?.path || st?.authLabel || "")}">${st?.ready ? "Connecté ✓" : "Connecter"}</button>` : ""}
                  <button class="ap-pill ${isLead ? "is-blue" : ""}" data-make-lead="${c.id}" ${on ? "" : "disabled"}>${isLead ? "★ Chef" : "Chef"}</button>
                </div>
              </div>
              <div style="display:flex;gap:10px;flex-wrap:wrap;padding-left:24px">
                ${renderClusterModelSelect(c.id, "master", masterVal, on)}
                ${renderClusterModelSelect(c.id, "worker", workerVal, on)}
              </div>
            </div>
          `;
        }).join("")}
      </div>

      <div class="ap-group-card">
        <div style="font-weight:600;font-size:14px;margin-bottom:3px">Mémoire Projet Partagée (ADR & Conventions)</div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:10px">Injectée de façon concise à tous les agents pour garantir la cohérence architecturale.</div>

        <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:10px">
          <input id="mem-title" class="ap-input" style="width:160px" placeholder="Titre (ex: Auth JWT)" value="${escapeHtml(state.newMemTitle)}" />
          <select id="mem-tag" class="ap-select" style="width:118px">
            ${["decision", "architecture", "convention", "security"].map((t) => `<option value="${t}" ${state.newMemTag === t ? "selected" : ""}>${t}</option>`).join("")}
          </select>
          <input id="mem-content" class="ap-input" style="flex:1;min-width:180px" placeholder="Règle ou décision technique concise…" value="${escapeHtml(state.newMemContent)}" />
          <button class="ap-pill is-blue" id="btn-add-mem">＋ Ajouter</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:6px">
          ${(project.memory || [])
            .map(
              (m) => `
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:10px;background:var(--bg);border:1px solid var(--hairline)">
              <div style="font-size:12px;line-height:1.45">
                <span style="font-size:10px;padding:1px 6px;border-radius:999px;background:var(--blue-tint);color:var(--blue);margin-right:6px">${escapeHtml(m.tag)}</span>
                <strong>${escapeHtml(m.title)}</strong>
                <div style="color:var(--muted);margin-top:2px">${escapeHtml(m.content)}</div>
              </div>
              <button class="ap-icon-x" data-del-mem="${escapeHtml(m.id)}" title="Supprimer">✕</button>
            </div>
          `
            )
            .join("")}
        </div>
      </div>

      <div class="ap-group-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;flex-wrap:wrap">
          <div>
            <div style="font-weight:600;font-size:14px">🖥 Helper LLM Local (Petit Modèle 1B–7B · 0 Quota)</div>
            <div style="font-size:12px;color:var(--muted)">Utilise un petit modèle léger via LM Studio ou Ollama uniquement pour les résumés en direct et la synthèse Débat Éco (jamais pour le gros code).</div>
          </div>
          <button class="ap-pill" id="btn-probe-local">Détecter LM Studio / Ollama</button>
        </div>
        <div class="ap-grid-2">
          <label class="row-between">
            <span style="font-size:12px">Activer le helper local pour résumés & débats</span>
            <input type="checkbox" id="chk-local-llm" ${project.localLlm?.enabled ? "checked" : ""} />
          </label>
          <div style="display:flex;gap:6px">
            <input id="inp-local-ep" class="ap-input" value="${escapeHtml(project.localLlm?.endpoint || "http://127.0.0.1:1234/v1")}" placeholder="http://127.0.0.1:1234/v1" />
            <input id="inp-local-model" class="ap-input" style="width:140px" value="${escapeHtml(project.localLlm?.model || "auto")}" placeholder="auto" />
            <button class="ap-pill is-blue" id="btn-save-local">OK</button>
          </div>
        </div>
        ${
          state.localLlmStatus
            ? `<div style="margin-top:6px;font-size:11.2px;color:${state.localLlmStatus.online ? "var(--green)" : "var(--muted)"}">
                 ${state.localLlmStatus.online ? `✓ ${state.localLlmStatus.provider} en ligne (${state.localLlmStatus.models.slice(0, 3).join(", ") || "prêt"})` : "Aucun serveur local détecté (résumeur Rust déterministe utilisé automatiquement)."}
               </div>`
            : ""
        }
      </div>

      <div class="ap-group-card">
        <div style="font-weight:600;font-size:14px;margin-bottom:6px">Relais, Validation Humaine, Git Worktrees & Accès Fichiers</div>
        <div class="row-between" style="flex-wrap:wrap">
          <span style="font-size:12.5px;font-weight:500">Mode de déclenchement</span>
          <div class="ap-seg">
            <button class="ap-seg-btn ${(project.approvalMode || "auto") === "auto" ? "active" : ""}" data-set-approval="auto">⚡ Auto (direct)</button>
            <button class="ap-seg-btn ${project.approvalMode === "gate" ? "active" : ""}" data-set-approval="gate">✋ Validation avant lancement</button>
          </div>
        </div>
        <label class="row-between">
          <span>🌿 Git Worktrees isolés en parallèle (zéro conflit quand Écriture ON)</span>
          <input type="checkbox" id="chk-worktree" ${project.worktreeMode ? "checked" : ""} />
        </label>
        <div class="row-between" style="flex-wrap:wrap">
          <label style="display:inline-flex;align-items:center;gap:7px;font-size:12px">
            <input type="checkbox" id="chk-verify-optin" ${project.verification?.enabled ? "checked" : ""} />
            <span>🧪 Auto-test opt-in dans le worktree (commande fixée par toi)</span>
          </label>
          <div style="display:flex;gap:6px;align-items:center">
            <input id="inp-verify-cmd" class="ap-input" style="width:190px;height:28px;font-size:11.5px" value="${escapeHtml(project.verification?.command || "")}" placeholder="ex: npm test ou cargo test" />
            <button class="ap-pill is-blue" id="btn-save-verify">OK</button>
          </div>
        </div>
        <div style="margin-top:6px;padding:8px 10px;border-radius:9px;background:var(--bg);border:1px solid var(--hairline);font-size:10.6px;color:var(--muted);word-break:break-all;display:flex;flex-direction:column;gap:5px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <strong>🩺 Doctor, Binaires épinglés & Intégrité SHA-256</strong>
            <div style="display:flex;gap:5px">
              <button class="ap-pill" style="height:22px;font-size:10.5px" id="btn-run-doctor">🩺 Vérifier (Doctor)</button>
              <button class="ap-pill is-ghost" style="height:22px;font-size:10.5px" id="btn-cfg-clean-wt">🧹 Worktrees orphelins</button>
            </div>
          </div>
          <div>
            Rust Core : <code>${escapeHtml(state.rustEngine?.binaryPath || "JS fallback")}</code>
            · provenance=<code>${escapeHtml(state.doctor?.rustCore?.provenance || state.rustEngine?.provenance || "local")}</code>
            · intégrité=<strong style="color:${state.doctor?.rustCore?.integrityStatus === "mismatch" ? "var(--red)" : "var(--green)"}">${escapeHtml(state.doctor?.rustCore?.integrityStatus || state.rustEngine?.integrityStatus || "local_trust")}</strong><br/>
            Codex : <code>${escapeHtml(state.status?.chatgpt?.path || "non détecté")}</code><br/>
            Claude : <code>${escapeHtml(state.status?.claude?.path || "non détecté")}</code><br/>
            Git : <code>${escapeHtml(state.doctor?.toolchain?.git?.version || "auto")}</code> · Playbooks : <strong>${state.playbooks?.length || 0}</strong> (${(state.playbooks || []).filter((p) => p.source === "repo").length} dépôt)
          </div>
        </div>
        <label class="row-between">
          <span>Passage de main automatique sur limite 5 h</span>
          <input type="checkbox" id="chk-failover" ${project.failover ? "checked" : ""} />
        </label>
        <div class="row-between" style="flex-wrap:wrap">
          <span style="font-size:12px;color:var(--muted)">Ordre du relais :</span>
          <div style="display:flex;gap:6px">
            ${(project.failoverOrder || ["chatgpt", "gemini", "claude"])
              .map((id, idx) => `<button class="ap-pill" data-promote-relay="${idx}">${idx + 1}. ${id} ${idx > 0 ? "↑" : ""}</button>`)
              .join("")}
          </div>
        </div>
        <label class="row-between">
          <span>Jury Croisé Inter-IA (/10) & Adaptation V2</span>
          <input type="checkbox" id="chk-autojudge" ${project.autoJudge !== false ? "checked" : ""} />
        </label>
        <div class="row-between">
          <span>Seuil Jury : <strong id="lbl-thresh">${project.qualityThreshold || 8.0}/10</strong></span>
          <input type="range" id="rng-thresh" style="accent-color:var(--blue)" min="6.0" max="9.5" step="0.2" value="${project.qualityThreshold || 8.0}" />
        </div>
        <div class="row-between" style="flex-wrap:wrap">
          <span style="font-size:12.5px;font-weight:500">Accès fichiers du dépôt</span>
          <div class="ap-seg">
            ${[
              ["none", "Isolé", !project.allowReadTools && !project.allowWrite],
              ["read", "Lecture seule", Boolean(project.allowReadTools && !project.allowWrite)],
              ["write", "Lecture + Écriture", Boolean(project.allowWrite)],
            ]
              .map(([lvl, lbl, isAct]) => `<button class="ap-seg-btn ${isAct ? "active" : ""}" data-set-perm="${lvl}">${lbl}</button>`)
              .join("")}
          </div>
        </div>
      </div>
    </div>
  `;
}

// ---------- 4. TRACES TAB (Search + Session Switcher + Export) ----------
function renderSingleTraceHtml(p) {
  const m = getMember(p.from);
  const secStr = p.elapsedMs ? `${(p.elapsedMs / 1000).toFixed(1)}s` : "";
  return `
    <article class="trace-item" id="trace-seq-${p.seq}" data-trace-seq="${p.seq}">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px">
        ${BRANDS[m.cluster] || ""}
        <strong style="cursor:pointer" data-inspect-from-trace="${escapeHtml(m.id)}">${escapeHtml(p.fromHandle)}</strong>
        ${p.toHandle && p.toHandle !== p.fromHandle ? `<span style="color:var(--muted)">→ ${escapeHtml(p.toHandle)}</span>` : ""}
        ${p.actualModel ? `<span style="color:var(--blue);font-size:11px">${escapeHtml(p.actualModel)}</span>` : ""}
        ${p.cached ? `<span style="color:var(--amber);font-size:11px;font-weight:600">⚡ Cache</span>` : p.tokens ? `<span style="color:var(--subtle);font-size:11px">${formatTok(p.tokens)} tok</span>` : ""}
        ${secStr ? `<span style="color:var(--subtle);font-size:10.5px">${secStr}</span>` : ""}
        ${typeof p.score === "number" ? `<span style="color:var(--green);font-weight:600;font-size:11px">${p.score}/10</span>` : ""}
        <span style="margin-left:auto;color:var(--subtle);font-family:ui-monospace,monospace;font-size:11px">#${p.seq}</span>
      </div>
      ${p.content ? renderSafeMarkdown(p.content) : ""}
      <div style="display:flex;gap:8px">
        <button class="ap-pill is-ghost" style="height:22px;padding:0 8px;font-size:11px" data-copy-seq="${p.seq}">Copier</button>
        ${state.canMessage ? `<button class="ap-pill is-ghost" style="height:22px;padding:0 8px;font-size:11px" data-inject-seq="${p.seq}">↗ Antigravity</button>` : ""}
      </div>
    </article>
  `;
}

function renderTracesTab(snap) {
  const q = state.traceSearch.trim().toLowerCase();
  const list = snap.posts.filter((p) => {
    if (state.traceFilter !== "all" && getMember(p.from).cluster !== state.traceFilter) return false;
    if (q && !`${p.fromHandle} ${p.title} ${p.content}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return `
    <div class="ap-body-wrap">
      <div class="ap-subtoolbar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <div class="ap-seg">
            ${[
              ["all", "Tout"],
              ["gemini", "Gemini"],
              ["chatgpt", "ChatGPT"],
              ["claude", "Claude"],
            ]
              .map(([id, lbl]) => `<button class="ap-seg-btn ${state.traceFilter === id ? "active" : ""}" data-trace-filter="${id}">${lbl}</button>`)
              .join("")}
          </div>
          <input id="inp-trace-search" class="ap-input" style="width:160px;height:27px;font-size:11.5px" placeholder="Filtrer les traces…" value="${escapeHtml(state.traceSearch)}" />
        </div>

        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          ${
            state.recentSessions.length > 0
              ? `<select id="sel-session" class="ap-select" style="width:165px;height:27px;font-size:11.5px">
                   ${state.recentSessions.map((s) => `<option value="${escapeHtml(s.sessionId)}" ${s.sessionId === state.sessionId ? "selected" : ""}>${escapeHtml(truncateText(s.title, 26))} (${s.messageCount})</option>`).join("")}
                 </select>`
              : ""
          }
          <button class="ap-pill" id="btn-export-md">Export MD</button>
          <button class="ap-pill" id="btn-export-json">JSON</button>
        </div>
      </div>

      <div class="ap-page" id="traces-list-body">
        ${list.length === 0 ? `<div data-traces-empty="1" style="padding:40px;text-align:center;color:var(--muted)">Aucune trace correspondante.</div>` : list.map(renderSingleTraceHtml).join("")}
      </div>
    </div>
  `;
}

// ---------- COMMAND PALETTE MODAL (⌘K) ----------
function renderCmdPalette(project) {
  if (!state.showCmdPalette) return "";
  return `
    <div class="cmd-backdrop" id="cmd-backdrop">
      <div class="cmd-sheet" role="dialog" aria-label="Lancer une mission">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <strong style="font-size:13.5px">🚀 Lancer une mission Eco-Swarm</strong>
          <button class="ap-icon-x" id="cmd-close">✕</button>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${MISSION_PRESETS.map(
            (pr) => `<button class="ap-pill ${state.cmdSelectedPreset === pr.id ? "is-blue" : ""}" data-cmd-preset="${pr.id}">${escapeHtml(pr.label)}</button>`
          ).join("")}
        </div>
        ${
          Array.isArray(state.playbooks) && state.playbooks.length > 0
            ? `<div style="display:flex;flex-direction:column;gap:5px;padding-top:4px;border-top:1px solid var(--hairline)">
                 <span style="font-size:10.8px;color:var(--muted);font-weight:600">📘 Playbooks partageables (.teammates/playbooks — lecture seule garantie)</span>
                 <div style="display:flex;gap:6px;flex-wrap:wrap">
                   ${state.playbooks
                     .map(
                       (pb) =>
                         `<button class="ap-pill" style="height:24px;font-size:11px" data-run-playbook="${escapeHtml(pb.qualifiedId)}" title="${escapeHtml(pb.description)}">${pb.source === "repo" ? "📁" : "📘"} ${escapeHtml(pb.title)}</button>`
                     )
                     .join("")}
                 </div>
               </div>`
            : ""
        }
        <textarea id="cmd-prompt-input" class="ap-input" style="height:82px;padding:9px 10px;resize:vertical;line-height:1.45" placeholder="Décris la tâche ou la question à confier au Swarm…">${escapeHtml(state.cmdPromptDraft)}</textarea>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <span style="font-size:11px;color:var(--muted)">${project.claudeLite?.enabled ? "🛡 Claude-Lite actif · BM25 + Cache SHA-256" : "⚡ Mode standard · BM25 + Cache SHA-256"}</span>
          <button class="ap-pill is-blue" id="cmd-launch-btn">Exécuter dans le Swarm ↵</button>
        </div>
      </div>
    </div>
  `;
}

export function render() {
  const root = document.getElementById("root");
  if (!root) return;
  const project = getActiveProject();
  if (!project) {
    root.innerHTML = `<div style="padding:40px;text-align:center;color:var(--muted)">Chargement…</div>`;
    return;
  }

  const prevPageScroll = root.querySelector(".ap-page")?.scrollTop || 0;
  const prevStageScrollTop = root.querySelector(".ap-stage")?.scrollTop || 0;
  const prevStageScrollLeft = root.querySelector(".ap-stage")?.scrollLeft || 0;
  const prevTab = root.getAttribute("data-active-tab");

  const snap = deriveSnapshot(state.liveRun, project, state.replaySeq);
  const totalSaved =
    (state.savings?.tokensSavedByCompression || 0) +
    (state.savings?.tokensSavedByCache || 0) +
    (state.savings?.tokensSavedByClaudeLite || 0) +
    (state.savings?.tokensSavedByCliIsolation || 0) +
    Math.round((state.savings?.tokensSavedByPromptCache || 0) * 0.9);
  const isRust = state.rustEngine?.engine === "rust";
  const isLite = Boolean(project.claudeLite?.enabled);

  let body = "";
  if (state.tab === "eco") body = renderEcoTab(project);
  else if (state.tab === "config") body = renderConfigTab(project);
  else if (state.tab === "traces") body = renderTracesTab(snap);
  else body = renderSwarmTab(project, snap);

  root.innerHTML = `
    <div class="ap-shell">
      <header class="ap-nav">
        <nav class="ap-seg" role="tablist">
          ${[
            ["swarm", "Swarm", state.roster.length || null, false],
            ["eco", "Économie", totalSaved > 0 ? `−${formatTok(totalSaved)}` : isLite ? "🛡" : null, true],
            ["config", "Configuration", null, false],
            ["traces", "Traces", snap.posts.length || null, false],
          ]
            .map(
              ([id, lbl, cnt, isGreen]) => `
            <button role="tab" aria-selected="${state.tab === id}" class="ap-seg-btn ${state.tab === id ? "active" : ""}" data-switch-tab="${id}">
              ${lbl}${cnt !== null ? `<span class="ap-cnt ${isGreen ? "is-green" : ""}">${cnt}</span>` : ""}
            </button>
          `
            )
            .join("")}
        </nav>

        <div class="ap-nav-right">
          <span class="ap-pill ${isRust ? "is-rust" : ""}" style="cursor:default" title="Moteur natif Rust teammates-core v${state.rustEngine?.version || "10.0.0"} (${state.rustEngine?.calls || 0} appels)">
            ${isRust ? `⚡ Rust · ${state.rustEngine?.avgLatencyMs || 0}ms` : "JS Eco"}
          </span>
          <button class="ap-pill ${project.approvalMode === "gate" ? "is-amber" : ""}" id="btn-top-approval" title="Basculer entre exécution Auto et Validation humaine avant lancement">
            ${project.approvalMode === "gate" ? "✋ Validation" : "⚡ Auto"}
          </button>
          <button class="ap-pill ${isLite ? "is-green" : ""}" id="btn-top-claude-lite" title="Activer/Désactiver la protection quota Claude-Lite">
            🛡 ${isLite ? "Claude Lite" : "Claude Full"}
          </button>
          <button class="ap-pill ${project.allowWrite ? "is-blue" : ""}" id="btn-cycle-perm" title="Autorisations fichiers">
            ${project.allowWrite ? "✎ Écriture" : project.allowReadTools ? "👁 Lecture" : "🔒 Isolé"}
          </button>
          <button class="ap-pill ${project.geminiZeroToken ? "is-blue" : ""}" id="btn-zero-gemini" title="Mode 0-Token Gemini">
            ⚡ 0-Token
          </button>
        </div>
      </header>

      <main style="flex:1;display:flex;flex-direction:column;min-height:0;overflow:hidden">
        ${body}
      </main>

      ${renderCmdPalette(project)}
    </div>
  `;

  root.setAttribute("data-active-tab", state.tab);
  const targetScroll = state.tab === "traces" ? Math.max(prevPageScroll, state.tracesScrollTop || 0) : prevPageScroll;
  if (prevTab === state.tab || (state.tab === "traces" && targetScroll > 0)) {
    const applyRestore = () => {
      const nextPage = root.querySelector(".ap-page");
      if (nextPage && targetScroll > 0) nextPage.scrollTop = targetScroll;
      const nextStage = root.querySelector(".ap-stage");
      if (nextStage) {
        if (prevStageScrollTop > 0) nextStage.scrollTop = prevStageScrollTop;
        if (prevStageScrollLeft > 0) nextStage.scrollLeft = prevStageScrollLeft;
      }
    };
    applyRestore();
    requestAnimationFrame(applyRestore);
  }

  const tracesBox = document.getElementById("traces-list-body");
  if (tracesBox) {
    tracesBox.addEventListener("scroll", () => {
      state.tracesScrollTop = tracesBox.scrollTop;
    }, { passive: true });
  }

  bindEvents(project, snap);
}

function bindTraceItemButtons(container) {
  container.querySelectorAll("[data-copy-seq]").forEach((el) => {
    if (el.dataset.bound) return;
    el.dataset.bound = "1";
    el.addEventListener("click", async () => {
      const seq = Number(el.getAttribute("data-copy-seq"));
      const post = normalizeMessages(state.liveRun).find((x) => x.seq === seq);
      if (!post) return;
      try {
        await navigator.clipboard.writeText(post.content);
        showToast(`#${seq} copié`);
      } catch {
        showToast("Copie indisponible");
      }
    });
  });
  container.querySelectorAll("[data-inject-seq]").forEach((el) => {
    if (el.dataset.bound) return;
    el.dataset.bound = "1";
    el.addEventListener("click", async () => {
      const seq = Number(el.getAttribute("data-inject-seq"));
      const post = normalizeMessages(state.liveRun).find((x) => x.seq === seq);
      if (!post || !state.canMessage) return;
      await app.sendMessage({ role: "user", content: [{ type: "text", text: `[${post.fromHandle}]\n${post.content}` }] });
      showToast("Inséré dans Antigravity");
    });
  });
  container.querySelectorAll("[data-inspect-from-trace]").forEach((el) => {
    if (el.dataset.bound) return;
    el.dataset.bound = "1";
    el.addEventListener("click", () => {
      state.inspectedAgentId = el.getAttribute("data-inspect-from-trace");
      state.tab = "swarm";
      render();
    });
  });
}

function bindCanvasNodeEvents() {
  document.querySelectorAll("[data-graph-node]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = el.getAttribute("data-graph-node");
      state.inspectedAgentId = state.inspectedAgentId === id ? null : id;
      state.agentCustomModelDraft = "";
      render();
    });
  });
  document.querySelectorAll("[data-edge-seq]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const seq = Number(el.getAttribute("data-edge-seq"));
      if (!seq) return;
      state.tab = "traces";
      state.traceFilter = "all";
      render();
      requestAnimationFrame(() => {
        const row = document.getElementById(`trace-seq-${seq}`);
        if (row) {
          row.scrollIntoView({ behavior: "smooth", block: "center" });
          row.classList.add("flash");
          setTimeout(() => row.classList.remove("flash"), 1300);
        }
      });
    });
  });
}

async function sendDirectToInspectedAgent(project, w) {
  const prompt = state.agentDirectDraft.trim();
  if (!prompt || !w) return;
  if (w.cluster === "gemini" && state.canMessage) {
    await app.sendMessage({ role: "user", content: [{ type: "text", text: `[Directive pour ${w.handle}]\n${prompt}` }] });
    state.agentDirectDraft = "";
    showToast(`Envoyé à ${w.handle}`);
    render();
    return;
  }
  state.agentDirectDraft = "";
  showToast(`Message envoyé à ${w.handle}…`);
  await callTool("teammates_agent_control", {
    action: "message_agent",
    session_id: state.sessionId || undefined,
    agent_id: w.id,
    from_id: state.agentSenderId || "user",
    prompt,
    cwd: project.path || undefined,
    async_ui: true,
  }, true);
  render();
}

function stopReplayTimer() {
  if (replayInterval) {
    clearInterval(replayInterval);
    replayInterval = null;
  }
  state.replayPlaying = false;
}

function schedulePreflightEstimate(project) {
  clearTimeout(preflightTimer);
  const txt = state.quickDraft.trim();
  if (txt.length < 4) {
    state.preflightEstimate = null;
    const chip = document.getElementById("qc-est-chip");
    if (chip) chip.textContent = project.claudeLite?.enabled ? "🛡 Claude-Lite actif · tape @ pour cibler un agent" : "Tape @ pour cibler un agent · Entrée pour envoyer";
    return;
  }
  const mySeq = ++preflightReqSeq;
  preflightTimer = setTimeout(async () => {
    try {
      const res = await app.callServerTool({
        name: "teammates_eco_control",
        arguments: {
          action: "estimate_mission",
          session_id: state.sessionId || undefined,
          prompt: txt,
          cwd: project.path || undefined,
        },
      });
      if (mySeq !== preflightReqSeq) return; // Discard stale preflight!
      const est = res?.structuredContent?.estimate;
      if (est) {
        state.preflightEstimate = est;
        const chip = document.getElementById("qc-est-chip");
        if (chip) {
          chip.textContent = `≈ ${formatTok(est.inputTokens + est.outputTokensEstimate)} tok${est.compressionPct ? ` · 🗜 −${est.compressionPct}%` : ""}${est.diffHunksIncluded ? ` · ${est.diffHunksIncluded} diff` : ""} · ${est.claudeCallsExpected === 0 ? "🛡 Claude 0" : `Claude ${est.claudeCallsExpected}`}`;
        }
      }
    } catch {
      // ignore preflight errors silently
    }
  }, 300);
}

async function submitQuickComposer(project) {
  const prompt = state.quickDraft.trim();
  if (!prompt || state.quickSending) return;
  const execOverride = state.quickExecModeOverride || undefined;
  state.quickSending = true;
  state.quickDraft = "";
  state.quickExecModeOverride = null;
  state.quickAcOpen = false;
  state.preflightEstimate = null;
  showToast(execOverride === "debate" ? "⚖️ Débat Éco lancé…" : "Mission envoyée au Swarm…");
  render();
  try {
    await callTool("teammates_swarm_run", {
      session_id: state.sessionId || undefined,
      prompt,
      exec_mode: execOverride,
      cwd: project.path || undefined,
      async_ui: true,
    });
  } finally {
    state.quickSending = false;
    render();
  }
}

function bindLiveFeedClicks(container) {
  container.querySelectorAll("[data-feed-inspect]").forEach((el) => {
    el.addEventListener("click", () => {
      state.inspectedAgentId = el.getAttribute("data-feed-inspect");
      render();
    });
  });
  container.querySelectorAll("[data-feed-seq]").forEach((el) => {
    el.addEventListener("click", () => {
      const seq = Number(el.getAttribute("data-feed-seq"));
      state.tab = "traces";
      state.traceFilter = "all";
      render();
      requestAnimationFrame(() => {
        const row = document.getElementById(`trace-seq-${seq}`);
        if (row) {
          row.scrollIntoView({ behavior: "smooth", block: "center" });
          row.classList.add("flash");
          setTimeout(() => row.classList.remove("flash"), 1300);
        }
      });
    });
  });
}

function bindEvents(project, snap) {
  bindCanvasNodeEvents();
  bindTraceItemButtons(document);
  const feedEl = document.getElementById("live-feed-list");
  if (feedEl) bindLiveFeedClicks(feedEl);
  document.getElementById("btn-tog-notes")?.addEventListener("click", () => {
    state.showLiveNotes = !state.showLiveNotes;
    render();
  });

  // Quick-Composer bindings
  const qcInput = document.getElementById("qc-input");
  qcInput?.addEventListener("input", (e) => {
    state.quickDraft = e.target.value;
    const hasAt = /(?:^|\s)@[a-z0-9_-]*$/i.test(state.quickDraft);
    if (hasAt !== state.quickAcOpen) {
      state.quickAcOpen = hasAt;
      state.quickAcIndex = 0;
      render();
      const ref = document.getElementById("qc-input");
      if (ref) {
        ref.focus();
        ref.setSelectionRange(ref.value.length, ref.value.length);
      }
    }
    schedulePreflightEstimate(project);
  });
  qcInput?.addEventListener("keydown", (e) => {
    if (state.quickAcOpen) {
      const sugs = getAtSuggestions();
      if (e.key === "ArrowDown" && sugs.length) {
        e.preventDefault();
        state.quickAcIndex = (state.quickAcIndex + 1) % sugs.length;
        render();
        document.getElementById("qc-input")?.focus();
        return;
      }
      if (e.key === "ArrowUp" && sugs.length) {
        e.preventDefault();
        state.quickAcIndex = (state.quickAcIndex - 1 + sugs.length) % sugs.length;
        render();
        document.getElementById("qc-input")?.focus();
        return;
      }
      if (e.key === "Enter" && !e.shiftKey && sugs.length) {
        e.preventDefault();
        const pick = sugs[state.quickAcIndex] || sugs[0];
        state.quickDraft = state.quickDraft.replace(/(^|\s)@[a-z0-9_-]*$/i, `$1${pick.handle} `);
        state.quickAcOpen = false;
        render();
        const ref = document.getElementById("qc-input");
        if (ref) {
          ref.focus();
          ref.setSelectionRange(ref.value.length, ref.value.length);
        }
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitQuickComposer(project);
    }
  });
  document.getElementById("qc-send")?.addEventListener("click", () => submitQuickComposer(project));
  document.querySelectorAll("[data-qc-pick]").forEach((el) => {
    el.addEventListener("click", () => {
      const h = el.getAttribute("data-qc-pick");
      state.quickDraft = state.quickDraft.replace(/(^|\s)@[a-z0-9_-]*$/i, `$1${h} `);
      state.quickAcOpen = false;
      render();
      const ref = document.getElementById("qc-input");
      if (ref) {
        ref.focus();
        ref.setSelectionRange(ref.value.length, ref.value.length);
      }
    });
  });
  document.querySelectorAll("[data-qc-preset]").forEach((el) => {
    el.addEventListener("click", () => {
      const pr = QUICK_PRESETS.find((x) => x.id === el.getAttribute("data-qc-preset"));
      if (!pr) return;
      if (pr.execMode) {
        state.quickExecModeOverride = state.quickExecModeOverride === pr.execMode ? null : pr.execMode;
      } else {
        state.quickDraft = pr.prefix + state.quickDraft;
      }
      render();
      const ref = document.getElementById("qc-input");
      if (ref) {
        ref.focus();
        ref.setSelectionRange(ref.value.length, ref.value.length);
      }
      schedulePreflightEstimate(project);
    });
  });

  // Approval Gate, Worktrees & Local Small LLM controls
  document.getElementById("btn-top-approval")?.addEventListener("click", () => {
    const next = project.approvalMode === "gate" ? "auto" : "gate";
    saveProject({ approvalMode: next }, next === "gate" ? "✋ Validation humaine activée" : "⚡ Mode Auto activé");
  });
  document.querySelectorAll("[data-set-approval]").forEach((el) => {
    el.addEventListener("click", () => {
      const mode = el.getAttribute("data-set-approval");
      saveProject({ approvalMode: mode }, mode === "gate" ? "✋ Validation activée" : "⚡ Mode Auto activé");
    });
  });
  document.getElementById("inp-gate-steer")?.addEventListener("input", (e) => (state.gateSteeringDraft = e.target.value));
  document.getElementById("btn-gate-approve")?.addEventListener("click", () => {
    const note = state.gateSteeringDraft.trim();
    state.gateSteeringDraft = "";
    callTool("teammates_eco_control", { action: "approve_gate", session_id: state.sessionId || undefined, steering_note: note || undefined, cwd: project.path || undefined });
  });
  document.getElementById("btn-gate-auto")?.addEventListener("click", () => {
    const note = state.gateSteeringDraft.trim();
    state.gateSteeringDraft = "";
    callTool("teammates_eco_control", { action: "approve_gate", session_id: state.sessionId || undefined, steering_note: note || undefined, switch_auto: true, cwd: project.path || undefined });
  });
  document.getElementById("btn-gate-reject")?.addEventListener("click", () => {
    state.gateSteeringDraft = "";
    callTool("teammates_eco_control", { action: "reject_gate", session_id: state.sessionId || undefined });
  });

  document.getElementById("chk-worktree")?.addEventListener("change", (e) => {
    saveProject({ worktreeMode: e.target.checked }, e.target.checked ? "🌿 Git Worktrees parallèles activés" : "Git Worktrees désactivés");
  });
  document.querySelectorAll("[data-wt-toggle]").forEach((el) => {
    el.addEventListener("click", () => {
      const id = el.getAttribute("data-wt-toggle");
      state.expandedWtId = state.expandedWtId === id ? null : id;
      render();
    });
  });
  document.getElementById("btn-oneclick-diff")?.addEventListener("click", () => {
    callTool("teammates_eco_control", { action: "diff_review", session_id: state.sessionId || undefined, cwd: project.path || undefined });
  });

  // Clickable file links inside Traces & Inspector -> open natively in Antigravity side pane!
  document.querySelectorAll("[data-open-file]").forEach((el) => {
    if (el.dataset.bound) return;
    el.dataset.bound = "1";
    el.addEventListener("click", async (e) => {
      e.stopPropagation();
      const rel = el.getAttribute("data-open-file");
      const base = (project.path || "").replace(/\\/g, "/").replace(/\/+$/, "");
      if (!rel || !base || rel.includes("..")) {
        showToast(`Fichier : ${rel}`);
        return;
      }
      const encodeSegs = (p) =>
        p
          .replace(/^\/+/, "")
          .split("/")
          .map((seg, i) => (i === 0 && /^[a-z]:$/i.test(seg) ? seg : encodeURIComponent(seg)))
          .join("/");
      const uri = `file:///${encodeSegs(base)}/${encodeSegs(rel)}`;
      try {
        await app.request({ method: "com.google.antigravity/toggle-aux-pane", params: { tabType: "fileView", uri } });
      } catch {
        showToast(`Ouvrir : ${rel}`);
      }
    });
  });

  document.getElementById("ap-cancel-worker")?.addEventListener("click", () => {
    if (!inspectedWorker) return;
    callTool("teammates_eco_control", { action: "cancel_worker", session_id: state.sessionId || undefined, agent_id: inspectedWorker.id });
  });
  document.getElementById("ap-retry-worker")?.addEventListener("click", () => {
    if (!inspectedWorker) return;
    callTool("teammates_eco_control", { action: "retry_worker", session_id: state.sessionId || undefined, agent_id: inspectedWorker.id, cwd: project.path || undefined });
  });

  document.querySelectorAll("[data-wt-file]").forEach((el) => {
    el.addEventListener("change", (e) => {
      const [wtId, file] = el.getAttribute("data-wt-file").split("::");
      if (!state.wtSelectedFiles[wtId]) state.wtSelectedFiles[wtId] = {};
      state.wtSelectedFiles[wtId][file] = e.target.checked;
      render();
    });
  });
  document.querySelectorAll("[data-wt-verify]").forEach((el) => {
    el.addEventListener("click", () => {
      const wtId = el.getAttribute("data-wt-verify");
      const allowScripts = el.getAttribute("data-wt-allow-scripts") === "1";
      callTool("teammates_eco_control", {
        action: "verify_worktree",
        session_id: state.sessionId || undefined,
        worktree_id: wtId,
        allow_script_edits: allowScripts,
        cwd: project.path || undefined,
      });
    });
  });
  document.querySelectorAll("[data-wt-rollback]").forEach((el) => {
    el.addEventListener("click", () => {
      callTool("teammates_eco_control", { action: "rollback_worktree", session_id: state.sessionId || undefined, worktree_id: el.getAttribute("data-wt-rollback") });
    });
  });

  document.getElementById("chk-verify-optin")?.addEventListener("change", (e) => {
    saveProject({ verification: { ...project.verification, enabled: e.target.checked } }, e.target.checked ? "🧪 Auto-test worktree activé" : "Auto-test désactivé");
  });
  document.getElementById("btn-save-verify")?.addEventListener("click", () => {
    const command = document.getElementById("inp-verify-cmd")?.value?.trim() || "";
    saveProject({ verification: { ...project.verification, command } }, "Commande de vérification enregistrée");
  });

  document.getElementById("btn-resume-failed")?.addEventListener("click", () => {
    callTool("teammates_eco_control", { action: "resume_failed_only", session_id: state.sessionId || undefined, cwd: project.path || undefined });
  });
  const cleanOrphans = () =>
    callTool("teammates_eco_control", { action: "cleanup_orphan_worktrees", session_id: state.sessionId || undefined, cwd: project.path || undefined });
  document.getElementById("btn-clean-orphan-wt")?.addEventListener("click", cleanOrphans);
  document.getElementById("btn-cfg-clean-wt")?.addEventListener("click", cleanOrphans);
  document.getElementById("btn-run-doctor")?.addEventListener("click", () => {
    callTool("teammates_eco_control", { action: "doctor", session_id: state.sessionId || undefined, cwd: project.path || undefined });
  });
  document.querySelectorAll("[data-run-playbook]").forEach((el) => {
    el.addEventListener("click", () => {
      const pbId = el.getAttribute("data-run-playbook");
      const extraPrompt = state.cmdPromptDraft.trim();
      state.showCmdPalette = false;
      state.cmdPromptDraft = "";
      render();
      callTool("teammates_eco_control", {
        action: "run_playbook",
        playbook_id: pbId,
        prompt: extraPrompt || undefined,
        session_id: state.sessionId || undefined,
        cwd: project.path || undefined,
      });
    });
  });

  document.querySelectorAll("[data-wt-apply]").forEach((el) => {
    el.addEventListener("click", () => {
      const wtId = el.getAttribute("data-wt-apply");
      const selMap = state.wtSelectedFiles[wtId] || {};
      const selectedFiles = Object.entries(selMap).filter(([, on]) => on).map(([f]) => f);
      callTool("teammates_eco_control", {
        action: "apply_worktree",
        session_id: state.sessionId || undefined,
        worktree_id: wtId,
        selected_files: selectedFiles.length > 0 ? selectedFiles : undefined,
      });
    });
  });
  document.querySelectorAll("[data-wt-discard]").forEach((el) => {
    el.addEventListener("click", () => callTool("teammates_eco_control", { action: "discard_worktree", session_id: state.sessionId || undefined, worktree_id: el.getAttribute("data-wt-discard") }));
  });

  document.getElementById("btn-probe-local")?.addEventListener("click", () => {
    callTool("teammates_eco_control", { action: "probe_local_llm", session_id: state.sessionId || undefined, endpoint: project.localLlm?.endpoint });
  });
  document.getElementById("chk-local-llm")?.addEventListener("change", (e) => {
    saveProject({ localLlm: { ...project.localLlm, enabled: e.target.checked } }, e.target.checked ? "🖥 Helper LLM local activé" : "Helper LLM local désactivé");
  });
  document.getElementById("btn-save-local")?.addEventListener("click", () => {
    const endpoint = document.getElementById("inp-local-ep")?.value?.trim() || "http://127.0.0.1:1234/v1";
    const model = document.getElementById("inp-local-model")?.value?.trim() || "auto";
    saveProject({ localLlm: { ...project.localLlm, endpoint, model } }, "Configuration LLM local enregistrée");
  });

  document.querySelectorAll("[data-switch-tab]").forEach((el) => {
    el.addEventListener("click", () => {
      state.tab = el.getAttribute("data-switch-tab");
      render();
    });
  });

  document.getElementById("btn-top-claude-lite")?.addEventListener("click", () => {
    callTool("teammates_eco_control", { action: "toggle_claude_lite", session_id: state.sessionId || undefined, cwd: project.path || undefined });
  });
  document.getElementById("eco-toggle-lite")?.addEventListener("click", () => {
    callTool("teammates_eco_control", { action: "toggle_claude_lite", session_id: state.sessionId || undefined, cwd: project.path || undefined });
  });
  document.getElementById("btn-clear-cache")?.addEventListener("click", () => {
    callTool("teammates_eco_control", { action: "clear_cache", session_id: state.sessionId || undefined });
  });
  document.getElementById("btn-resume-stale")?.addEventListener("click", () => {
    callTool("teammates_eco_control", { action: "resume_stale", session_id: state.sessionId || undefined, cwd: project.path || undefined });
  });

  // Eco controls
  document.querySelectorAll("[data-lite-tier]").forEach((el) => {
    el.addEventListener("click", () => {
      const t = el.getAttribute("data-lite-tier");
      saveProject({ claudeLite: { ...project.claudeLite, maxTier: t } }, `Plafond Claude : ${t}`);
    });
  });
  const rngShare = document.getElementById("rng-lite-share");
  rngShare?.addEventListener("input", (e) => {
    const lbl = document.getElementById("lbl-lite-share");
    if (lbl) lbl.textContent = `${e.target.value}%`;
  });
  rngShare?.addEventListener("change", (e) => saveProject({ claudeLite: { ...project.claudeLite, maxSharePct: Number(e.target.value) } }, "Part Claude mise à jour"));

  const rngLiteCtx = document.getElementById("rng-lite-ctx");
  rngLiteCtx?.addEventListener("input", (e) => {
    const lbl = document.getElementById("lbl-lite-ctx");
    if (lbl) lbl.textContent = `${e.target.value} tok`;
  });
  rngLiteCtx?.addEventListener("change", (e) => saveProject({ claudeLite: { ...project.claudeLite, maxContextTokens: Number(e.target.value) } }, "Budget Claude mis à jour"));

  document.getElementById("chk-lite-block")?.addEventListener("change", (e) => {
    saveProject({ claudeLite: { ...project.claudeLite, blockImplicitWake: e.target.checked } }, "Protection réveil mise à jour");
  });

  document.querySelectorAll("[data-eco-comp]").forEach((el) => {
    el.addEventListener("click", () => saveProject({ eco: { ...project.eco, compression: el.getAttribute("data-eco-comp") } }, "Compression BM25 mise à jour"));
  });
  const rngEcoCtx = document.getElementById("rng-eco-ctx");
  rngEcoCtx?.addEventListener("input", (e) => {
    const lbl = document.getElementById("lbl-eco-ctx");
    if (lbl) lbl.textContent = `${e.target.value} tok`;
  });
  rngEcoCtx?.addEventListener("change", (e) => saveProject({ eco: { ...project.eco, maxContextTokens: Number(e.target.value) } }, "Budget contexte mis à jour"));
  document.getElementById("chk-eco-cache")?.addEventListener("change", (e) => saveProject({ eco: { ...project.eco, cacheEnabled: e.target.checked } }, "Cache SHA-256 mis à jour"));
  document.getElementById("sel-eco-ttl")?.addEventListener("change", (e) => saveProject({ eco: { ...project.eco, cacheTtlSecs: Number(e.target.value) } }, "TTL mis à jour"));

  document.getElementById("btn-reset-quotas")?.addEventListener("click", () => callTool("teammates_project_config", { action: "reset_quota", agent: "all", session_id: state.sessionId || undefined }));
  document.getElementById("btn-reset-skills")?.addEventListener("click", () => callTool("teammates_project_config", { action: "reset_skills", session_id: state.sessionId || undefined }));

  // Command palette
  document.getElementById("btn-open-cmd")?.addEventListener("click", () => {
    state.showCmdPalette = true;
    render();
    document.getElementById("cmd-prompt-input")?.focus();
  });
  document.getElementById("cmd-close")?.addEventListener("click", () => {
    state.showCmdPalette = false;
    render();
  });
  document.getElementById("cmd-backdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "cmd-backdrop") {
      state.showCmdPalette = false;
      render();
    }
  });
  document.querySelectorAll("[data-cmd-preset]").forEach((el) => {
    el.addEventListener("click", () => {
      state.cmdSelectedPreset = el.getAttribute("data-cmd-preset");
      render();
    });
  });
  document.getElementById("cmd-prompt-input")?.addEventListener("input", (e) => {
    state.cmdPromptDraft = e.target.value;
  });
  document.getElementById("cmd-launch-btn")?.addEventListener("click", async () => {
    const raw = state.cmdPromptDraft.trim();
    if (!raw) return;
    const preset = MISSION_PRESETS.find((p) => p.id === state.cmdSelectedPreset) || MISSION_PRESETS[0];
    state.showCmdPalette = false;
    state.cmdPromptDraft = "";
    state.tab = "swarm";
    showToast("Mission lancée…");
    const args = {
      session_id: state.sessionId || undefined,
      prompt: `${preset.promptPrefix}${raw}`,
      exec_mode: preset.execMode,
      cwd: project.path || undefined,
      async_ui: true,
    };
    if (preset.directProvider) {
      args.direct_target = { provider: preset.directProvider, model: "auto", effort: "medium" };
    }
    await callTool("teammates_swarm_run", args);
  });

  // Project profiles & ADR Memory
  document.getElementById("sel-project")?.addEventListener("change", (e) => callTool("teammates_project_config", { action: "set_active", project_id: e.target.value, session_id: state.sessionId || undefined }));
  document.getElementById("btn-dup-proj")?.addEventListener("click", () => callTool("teammates_project_config", { action: "duplicate", project_id: project.id, session_id: state.sessionId || undefined }));
  document.getElementById("btn-del-proj")?.addEventListener("click", () => callTool("teammates_project_config", { action: "delete", project_id: project.id, session_id: state.sessionId || undefined }));
  document.getElementById("btn-save-proj-meta")?.addEventListener("click", () => {
    const name = document.getElementById("inp-proj-name")?.value?.trim() || project.name;
    const pathVal = document.getElementById("inp-proj-path")?.value?.trim() || "";
    saveProject({ name, path: pathVal }, "Profil enregistré");
  });

  document.getElementById("mem-title")?.addEventListener("input", (e) => (state.newMemTitle = e.target.value));
  document.getElementById("mem-tag")?.addEventListener("change", (e) => (state.newMemTag = e.target.value));
  document.getElementById("mem-content")?.addEventListener("input", (e) => (state.newMemContent = e.target.value));
  document.getElementById("btn-add-mem")?.addEventListener("click", async () => {
    if (!state.newMemContent.trim()) return;
    const item = { title: state.newMemTitle.trim() || "Décision", tag: state.newMemTag, content: state.newMemContent.trim() };
    state.newMemTitle = "";
    state.newMemContent = "";
    await callTool("teammates_project_config", { action: "add_memory", memory_item: item, session_id: state.sessionId || undefined });
    showToast("Mémoire ADR ajoutée");
  });
  document.querySelectorAll("[data-del-mem]").forEach((el) => {
    el.addEventListener("click", () => callTool("teammates_project_config", { action: "delete_memory", memory_id: el.getAttribute("data-del-mem"), session_id: state.sessionId || undefined }));
  });

  // Session switcher & Exports
  document.getElementById("sel-session")?.addEventListener("change", (e) => {
    state.sessionId = e.target.value;
    state.replaySeq = null;
    callTool("teammates_swarm_state", { session_id: state.sessionId });
  });
  document.getElementById("inp-trace-search")?.addEventListener("input", (e) => {
    state.traceSearch = e.target.value;
    render();
    const inp = document.getElementById("inp-trace-search");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });
  const doExport = async (fmt) => {
    const res = await app.callServerTool({ name: "teammates_eco_control", arguments: { action: "export_session", session_id: state.sessionId || undefined, format: fmt } });
    const txt = res?.structuredContent?.exported || res?.content?.[0]?.text || "";
    try {
      await navigator.clipboard.writeText(txt);
      showToast(`Export ${fmt.toUpperCase()} copié dans le presse-papiers`);
    } catch {
      showToast("Export prêt (presse-papiers bloqué)");
    }
  };
  document.getElementById("btn-export-md")?.addEventListener("click", () => doExport("markdown"));
  document.getElementById("btn-export-json")?.addEventListener("click", () => doExport("json"));

  // Existing controls
  document.querySelectorAll("[data-setup-cli]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      callTool("teammates_setup_cli", { action: el.getAttribute("data-setup-cli"), session_id: state.sessionId || undefined });
    });
  });
  document.getElementById("btn-zero-gemini")?.addEventListener("click", () => {
    const next = !project.geminiZeroToken;
    saveProject({ geminiZeroToken: next }, next ? "Mode 0-Token Gemini activé" : "Gemini réintégré");
  });
  document.getElementById("btn-sync-antigravity")?.addEventListener("click", () => syncAntigravityContext(!state.contextPinned));
  document.querySelectorAll("[data-graph-mode]").forEach((el) => {
    el.addEventListener("click", () => {
      state.graphMode = el.getAttribute("data-graph-mode");
      render();
    });
  });
  document.getElementById("zm-in")?.addEventListener("click", () => {
    state.zoom = Math.min(1.6, Math.round((state.zoom + 0.12) * 100) / 100);
    render();
  });
  document.getElementById("zm-out")?.addEventListener("click", () => {
    state.zoom = Math.max(0.6, Math.round((state.zoom - 0.12) * 100) / 100);
    render();
  });
  document.getElementById("zm-reset")?.addEventListener("click", () => {
    state.zoom = 1;
    render();
  });
  document.getElementById("btn-spawn-standby")?.addEventListener("click", () => callTool("teammates_agent_control", { action: "spawn_default_team", session_id: state.sessionId || undefined }));
  document.getElementById("btn-tog-add-agent")?.addEventListener("click", () => {
    state.showAddAgentForm = !state.showAddAgentForm;
    render();
  });
  document.getElementById("add-ag-cluster")?.addEventListener("change", (e) => {
    state.newAgentCluster = e.target.value;
    state.newAgentModel = "auto";
    render();
  });
  document.getElementById("add-ag-role")?.addEventListener("input", (e) => (state.newAgentRole = e.target.value));
  document.getElementById("btn-confirm-add-agent")?.addEventListener("click", async () => {
    const modelSel = document.getElementById("add-ag-model")?.value || "auto";
    state.showAddAgentForm = false;
    await callTool("teammates_agent_control", { action: "add_agent", session_id: state.sessionId || undefined, cluster: state.newAgentCluster, model: modelSel, role: state.newAgentRole.trim() || undefined });
    state.newAgentRole = "";
  });
  document.getElementById("btn-reset-session")?.addEventListener("click", async () => {
    state.inspectedAgentId = null;
    await callTool("teammates_swarm_state", { session_id: state.sessionId, clear: true });
    showToast("Espace Swarm nettoyé");
  });
  document.getElementById("rp-slider")?.addEventListener("input", (e) => {
    stopReplayTimer();
    state.replaySeq = Number(e.target.value);
    render();
  });
  document.getElementById("rp-live")?.addEventListener("click", () => {
    stopReplayTimer();
    state.replaySeq = null;
    render();
  });
  document.getElementById("rp-play")?.addEventListener("click", () => {
    if (state.replayPlaying) {
      stopReplayTimer();
      render();
      return;
    }
    state.replayPlaying = true;
    state.replaySeq = snap.effectiveSeq >= snap.maxSeq ? 1 : snap.effectiveSeq;
    render();
    replayInterval = setInterval(() => {
      const curMax = normalizeMessages(state.liveRun).length;
      if ((state.replaySeq || 1) >= curMax) {
        stopReplayTimer();
        state.replaySeq = null;
        render();
      } else {
        state.replaySeq = (state.replaySeq || 0) + 1;
        render();
      }
    }, 950);
  });

  const inspectedWorker = state.inspectedAgentId ? snap.workers[state.inspectedAgentId] || state.roster.find((m) => m.id === state.inspectedAgentId) : null;
  document.getElementById("ap-close")?.addEventListener("click", () => {
    state.inspectedAgentId = null;
    render();
  });
  document.getElementById("ap-remove-agent")?.addEventListener("click", async () => {
    if (!inspectedWorker) return;
    const id = inspectedWorker.id;
    state.inspectedAgentId = null;
    await callTool("teammates_agent_control", { action: "remove_agent", session_id: state.sessionId || undefined, agent_id: id });
  });
  document.getElementById("ap-model-select")?.addEventListener("change", async (e) => {
    if (!inspectedWorker) return;
    if (e.target.value === "__custom__") {
      state.agentCustomModelDraft = inspectedWorker.cluster === "claude" ? "haiku" : state.resolvedDefaults?.chatgpt?.master || "gpt-6.3-astra";
      render();
      document.getElementById("ap-custom-model")?.focus();
      return;
    }
    state.agentCustomModelDraft = "";
    await callTool("teammates_agent_control", { action: "set_model", session_id: state.sessionId || undefined, agent_id: inspectedWorker.id, model: e.target.value });
    showToast(`${inspectedWorker.handle} → ${e.target.value}`);
  });
  document.getElementById("ap-custom-model")?.addEventListener("input", (e) => (state.agentCustomModelDraft = e.target.value));
  document.getElementById("ap-save-custom-model")?.addEventListener("click", async () => {
    if (!inspectedWorker) return;
    const m = (document.getElementById("ap-custom-model")?.value || "").trim() || "auto";
    state.agentCustomModelDraft = "";
    await callTool("teammates_agent_control", { action: "set_model", session_id: state.sessionId || undefined, agent_id: inspectedWorker.id, model: m });
    showToast(`${inspectedWorker.handle} → ${m}`);
  });
  document.querySelectorAll("[data-ap-effort]").forEach((el) => {
    el.addEventListener("click", async () => {
      if (!inspectedWorker) return;
      const ef = el.getAttribute("data-ap-effort");
      await callTool("teammates_agent_control", { action: "set_model", session_id: state.sessionId || undefined, agent_id: inspectedWorker.id, effort: ef });
      showToast(`${inspectedWorker.handle} · ${EFFORT_LABELS[ef]}`);
    });
  });
  document.getElementById("ap-sender-select")?.addEventListener("change", (e) => (state.agentSenderId = e.target.value));
  const apTa = document.getElementById("ap-direct-input");
  apTa?.addEventListener("input", (e) => (state.agentDirectDraft = e.target.value));
  apTa?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendDirectToInspectedAgent(project, inspectedWorker);
    }
  });
  document.getElementById("ap-direct-send")?.addEventListener("click", () => sendDirectToInspectedAgent(project, inspectedWorker));

  document.querySelectorAll("[data-set-execmode]").forEach((el) => el.addEventListener("click", () => saveProject({ execMode: el.getAttribute("data-set-execmode") }, "Mode mis à jour")));
  document.querySelectorAll("[data-pick-strat]").forEach((el) => {
    el.addEventListener("click", () => {
      const st = el.getAttribute("data-pick-strat");
      saveProject({ loadStrategy: st, claudeLite: { ...project.claudeLite, enabled: st === "claude_lite" } }, "Stratégie activée");
    });
  });
  document.querySelectorAll("[data-tog-cluster]").forEach((el) => {
    el.addEventListener("change", (e) => {
      const id = el.getAttribute("data-tog-cluster");
      const next = { ...project.members, [id]: e.target.checked };
      if (!next.gemini && !next.chatgpt && !next.claude) {
        e.target.checked = true;
        return;
      }
      saveProject({ members: next });
    });
  });
  document.querySelectorAll("[data-make-lead]").forEach((el) => el.addEventListener("click", () => saveProject({ leader: el.getAttribute("data-make-lead") }, "Chef mis à jour")));
  document.querySelectorAll("[data-tier-sel]").forEach((el) => {
    el.addEventListener("change", () => {
      const [prov, tier] = el.getAttribute("data-tier-sel").split(":");
      const nextTier = JSON.parse(JSON.stringify(project.tierModels || {}));
      if (!nextTier[prov]) nextTier[prov] = { master: "auto", worker: "auto" };
      nextTier[prov][tier] = el.value === "__custom__" ? (prov === "claude" ? "haiku" : state.resolvedDefaults?.chatgpt?.master || "gpt-6.3-astra") : el.value;
      saveProject({ tierModels: nextTier }, "Modèle mis à jour");
    });
  });
  document.querySelectorAll("[data-tier-custom]").forEach((el) => {
    el.addEventListener("change", () => {
      const [prov, tier] = el.getAttribute("data-tier-custom").split(":");
      const nextTier = JSON.parse(JSON.stringify(project.tierModels || {}));
      if (!nextTier[prov]) nextTier[prov] = { master: "auto", worker: "auto" };
      nextTier[prov][tier] = el.value.trim() || "auto";
      saveProject({ tierModels: nextTier }, "Modèle personnalisé enregistré");
    });
  });
  document.querySelectorAll("[data-promote-relay]").forEach((el) => {
    el.addEventListener("click", () => {
      const idx = Number(el.getAttribute("data-promote-relay"));
      if (idx <= 0) return;
      const ord = [...(project.failoverOrder || ["chatgpt", "gemini", "claude"])];
      [ord[idx - 1], ord[idx]] = [ord[idx], ord[idx - 1]];
      saveProject({ failoverOrder: ord }, `Ordre relais : ${ord.join(" → ")}`);
    });
  });
  document.getElementById("btn-ping-clis")?.addEventListener("click", async () => {
    state.pinging = true;
    render();
    await callTool("teammates_ping", { target: "all" });
    state.pinging = false;
    showToast("Connexions vérifiées");
    render();
  });
  document.getElementById("btn-cycle-perm")?.addEventListener("click", () => {
    const nextPatch = project.allowWrite ? { allowReadTools: false, allowWrite: false } : project.allowReadTools ? { allowReadTools: true, allowWrite: true } : { allowReadTools: true, allowWrite: false };
    saveProject(nextPatch, nextPatch.allowWrite ? "Lecture + Écriture" : nextPatch.allowReadTools ? "Lecture seule" : "Mode Isolé");
  });
  document.querySelectorAll("[data-set-perm]").forEach((el) => {
    el.addEventListener("click", () => {
      const lvl = el.getAttribute("data-set-perm");
      saveProject(lvl === "write" ? { allowReadTools: true, allowWrite: true } : lvl === "read" ? { allowReadTools: true, allowWrite: false } : { allowReadTools: false, allowWrite: false }, "Autorisations mises à jour");
    });
  });
  document.getElementById("chk-failover")?.addEventListener("change", (e) => saveProject({ failover: e.target.checked }));
  document.getElementById("chk-autojudge")?.addEventListener("change", (e) => saveProject({ autoJudge: e.target.checked, autoAdapt: e.target.checked }));
  const rng = document.getElementById("rng-thresh");
  rng?.addEventListener("input", (e) => {
    const lbl = document.getElementById("lbl-thresh");
    if (lbl) lbl.textContent = `${e.target.value}/10`;
  });
  rng?.addEventListener("change", (e) => saveProject({ qualityThreshold: Number(e.target.value) }));
  document.querySelectorAll("[data-trace-filter]").forEach((el) => {
    el.addEventListener("click", () => {
      state.traceFilter = el.getAttribute("data-trace-filter");
      render();
    });
  });
}

// Global Keyboard Shortcuts (Cmd/Ctrl+K, Esc, +/-/0 zoom)
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      state.showCmdPalette = !state.showCmdPalette;
      render();
      if (state.showCmdPalette) document.getElementById("cmd-prompt-input")?.focus();
      return;
    }
    if (e.key === "Escape") {
      if (state.showCmdPalette) {
        state.showCmdPalette = false;
        render();
      } else if (state.inspectedAgentId) {
        state.inspectedAgentId = null;
        render();
      }
      return;
    }
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (state.tab === "swarm" && state.roster.length > 0) {
      if (e.key === "+" || e.key === "=") {
        state.zoom = Math.min(1.6, Math.round((state.zoom + 0.12) * 100) / 100);
        render();
      } else if (e.key === "-") {
        state.zoom = Math.max(0.6, Math.round((state.zoom - 0.12) * 100) / 100);
        render();
      } else if (e.key === "0") {
        state.zoom = 1;
        render();
      }
    }
  });
}

if (typeof window !== "undefined" && window.__TEAMMATES_PREVIEW_STATE__) {
  applyDocumentTheme("dark");
  ingestPayload(window.__TEAMMATES_PREVIEW_STATE__, false);
  if (window.__TEAMMATES_PREVIEW_INSPECT__) {
    state.inspectedAgentId = window.__TEAMMATES_PREVIEW_INSPECT__;
    render();
  }
} else {
  app.ontoolresult = (result) => {
    if (result?.structuredContent) ingestPayload(result.structuredContent);
  };
  app.onhostcontextchanged = (ctx) => {
    if (ctx?.theme) applyDocumentTheme(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  };
  (async function boot() {
    await app.connect();
    const ctx = app.getHostContext();
    applyDocumentTheme(ctx?.theme || "dark");
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    const caps = app.getHostCapabilities() || {};
    state.canMessage = Boolean(caps.message);
    state.canUpdateContext = Boolean(caps.updateModelContext);
    if (!state.projects.length) await callTool("teammates_open", {});
    else render();
  })().catch((err) => {
    const root = document.getElementById("root");
    if (root) root.textContent = `Erreur Teammates : ${err?.message || err}`;
  });
}
