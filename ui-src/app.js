/* global __BRAND_ASSETS__ */
import { App, applyDocumentTheme } from "@modelcontextprotocol/ext-apps";

const BRANDS = __BRAND_ASSETS__;

const FALLBACK_CATALOG = [
  { id: "gemini:auto", group: "gemini", provider: "gemini", model: "auto", label: "Auto → Modèle actif Antigravity", efforts: ["low", "medium", "high", "xhigh"] },
  { id: "gemini:gemini-neon", group: "gemini", provider: "gemini", model: "gemini-neon", label: "Gemini Neon", badge: "Flagship", efforts: ["low", "medium", "high", "xhigh"] },
  { id: "gemini:gemini-carbon", group: "gemini", provider: "gemini", model: "gemini-carbon", label: "Gemini Carbon", efforts: ["low", "medium", "high"] },
  { id: "gemini:gemini-helium", group: "gemini", provider: "gemini", model: "gemini-helium", label: "Gemini Helium", badge: "Agile", efforts: ["low", "medium", "high", "xhigh"] },
  { id: "gemini:gemini-hydrogen", group: "gemini", provider: "gemini", model: "gemini-hydrogen", label: "Gemini Hydrogen", badge: "Éco", efforts: ["low", "medium", "high", "xhigh"] },
  { id: "gemini:orchestrator", group: "gemini", provider: "gemini", model: "orchestrator", label: "Orchestrator (Neon)", efforts: ["high"] },
  { id: "chatgpt:auto", group: "chatgpt", provider: "chatgpt", model: "auto", label: "Auto → GPT-6.3-Astra / GPT-6.2-Sol", efforts: ["low", "medium", "high"] },
  { id: "chatgpt:gpt-6.3-astra", group: "chatgpt", provider: "chatgpt", model: "gpt-6.3-astra", label: "GPT-6.3-Astra", badge: "Défaut", efforts: ["low", "medium", "high"] },
  { id: "chatgpt:gpt-6.2-sol", group: "chatgpt", provider: "chatgpt", model: "gpt-6.2-sol", label: "GPT-6.2-Sol", badge: "Agile", efforts: ["low", "medium", "high"] },
  { id: "chatgpt:gpt-reserve", group: "chatgpt", provider: "chatgpt", model: "gpt-reserve", label: "GPT-Reserve", badge: "Éco", efforts: ["low", "medium"] },
  { id: "claude:auto", group: "claude", provider: "claude", model: "auto", label: "Auto → Opus 5.6 / Sonnet 5.6", efforts: ["low", "medium", "high"] },
  { id: "claude:claude-opus-5-6", group: "claude", provider: "claude", model: "claude-opus-5-6", label: "Claude Opus 5.6", badge: "Flagship", efforts: ["low", "medium", "high"] },
  { id: "claude:claude-sonnet-5-6", group: "claude", provider: "claude", model: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", badge: "Équilibré", efforts: ["low", "medium", "high"] },
  { id: "claude:claude-opus-5-5", group: "claude", provider: "claude", model: "claude-opus-5-5", label: "Claude Opus 5.5", efforts: ["low", "medium", "high"] },
  { id: "claude:claude-sonnet-5-5", group: "claude", provider: "claude", model: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", efforts: ["low", "medium", "high"] },
  { id: "claude:haiku", group: "claude", provider: "claude", model: "haiku", label: "Claude Haiku 4.5", badge: "Éco", efforts: ["low", "medium"] },
];

const EFFORT_LABELS = { low: "Faible", medium: "Moyen", high: "Élevé", xhigh: "Extra" };

const LOAD_STRATEGIES = [
  {
    id: "smart_balance",
    title: "Équilibrage Intelligent",
    tag: "Auto 50/50",
    desc: "Répartit la charge 5 h entre ChatGPT et Claude, choisit des modèles agiles pour les sous-agents, et bascule en cas de saturation.",
  },
  {
    id: "handoff_preserve",
    title: "Puissance Max + Relais",
    tag: "GPT ↔ Claude",
    desc: "Maintient les modèles flagship et passe automatiquement la main à l'autre IA dès qu'une limite bloque.",
  },
  {
    id: "eco_upstream",
    title: "Économie Amont",
    tag: "−70 % Quota",
    desc: "Utilise d'emblée les modèles rapides et économes (Sonnet 5.6 / Haiku 4.5 et Sol / Reserve) pour préserver tes limites.",
  },
];

// Apple Squircle Card Geometry — Mathematically Guaranteed Zero Collision!
const CARD_W = 204;
const CARD_H = 62;
const GAP_X = 28;
const GAP_Y = 20;
const MARGIN_X = 44;
const MARGIN_TOP = 54;
const MARGIN_BOTTOM = 44;
const CENTER_CORRIDOR = 180;
const MID_ARENA_H = 128;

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
    .replace(/"/g, "&quot;");
}

function truncateText(s, maxLen) {
  const str = String(s ?? "");
  return str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str;
}

/**
 * MATHEMATICALLY ZERO-OVERLAP 3-ZONE SPATIAL ENGINE
 * - Zone 1 (Top-Left): GEMINI (1..2 cols)
 * - Open Vertical Corridor (180px wide)
 * - Zone 2 (Top-Right): CHATGPT (1..2 cols)
 * - Open Horizontal Mid-Arena (128px tall) — 100% clear routing plaza!
 * - Zone 3 (Bottom-Center): CLAUDE (1..3 cols, centered last row)
 * Dynamically sizes `svgW` and `svgH` so every card has >= 28px horizontal gap,
 * >= 20px vertical gap, and >= 44px outer margin!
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
    headers.push({ label: `CLAUDE · ${nA}`, x: svgW / 2, y: aTopY - 22 });
    bottomEnd = aTopY + aRows * CARD_H + (aRows - 1) * GAP_Y;
  }

  const svgH = Math.max(380, bottomEnd + MARGIN_BOTTOM);
  return { coords, headers, svgW, svgH, arenaCx, arenaCy };
}

/**
 * 2D Badge De-collision Pass: pushes any two edge pills apart so badges never overlap
 * each other or sit directly on top of a node card!
 */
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
    // Push away from sibling badges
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

const app = new App({ name: "Teammates", version: "9.0.0" }, {});

const state = {
  tab: "swarm", // "swarm" | "config" | "traces"
  graphMode: "constellation", // "constellation" | "hive"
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
  newAgentCluster: "claude",
  newAgentRole: "",
  newAgentModel: "auto",
  traceFilter: "all",
  tracesScrollTop: 0,
  canMessage: false,
  canUpdateContext: false,
  contextPinned: false,
  busy: false,
  pinging: false,
};

let pollTimeout = null;
let pollBackoffMs = 950;
let replayInterval = null;
let toastTimeout = null;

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

/**
 * ALWAYS returns the exact underlying model chosen for an agent — NEVER opaque "Auto" or "codex-auto"!
 */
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
  const explicit = w.assignedModel && w.assignedModel !== "auto" ? w.assignedModel : project?.tierModels?.[w.cluster]?.[tier];
  if (explicit && explicit !== "auto") {
    return { label: prettySlug(explicit), isAuto: false };
  }

  const strat = project?.loadStrategy || "smart_balance";
  const pressure = state.usageStats?.[w.cluster]?.pressure5hPct || 0;

  if (w.cluster === "chatgpt") {
    if (!w.isMaster || strat === "eco_upstream" || pressure >= 45) {
      return { label: defs.chatgpt?.workerLabel || "GPT-6.2-Sol", isAuto: true };
    }
    return { label: defs.chatgpt?.masterLabel || "GPT-6.3-Astra", isAuto: true };
  }
  if (w.cluster === "claude") {
    if (w.isJudge || (!w.isMaster && (strat === "eco_upstream" || pressure >= 35))) {
      return { label: defs.claude?.judgeLabel || "Claude Haiku 4.5", isAuto: true };
    }
    if (!w.isMaster || strat === "eco_upstream" || pressure >= 35) {
      return { label: defs.claude?.workerLabel || "Claude Sonnet 5.6", isAuto: true };
    }
    return { label: defs.claude?.masterLabel || "Claude Opus 5.6", isAuto: true };
  }
  return { label: w.isMaster ? defs.gemini?.masterLabel || "Gemini (Antigravity)" : defs.gemini?.workerLabel || "Gemini Helium", isAuto: true };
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
      if (p.tokens) w.lastTokens = p.tokens;
      if (p.actualModel) w.lastActualModel = p.actualModel;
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
      const prev = edgeMap.get(key) || {
        id: key,
        from: p.from,
        to: targetId,
        count: 0,
        score: null,
        kind: p.kind,
        lastSeq: p.seq,
        active: false,
      };
      prev.count += 1;
      if (p.kind === "relay" || p.kind === "verdict" || p.kind === "adapted" || !prev.kind) prev.kind = p.kind;
      prev.lastSeq = p.seq;
      if (typeof p.score === "number") prev.score = p.score;
      edgeMap.set(key, prev);
    }
  }

  if (isLive && run?.status === "running") {
    for (const [id, ns] of Object.entries(run.nodeStates || {})) {
      if (workers[id] && (ns.status === "working" || ns.status === "thinking" || ns.status === "adapting")) {
        workers[id].status = "working";
      } else if (workers[id] && ns.status === "relayed") {
        workers[id].status = "relayed";
      }
    }
    for (const ae of run.activeEdges || []) {
      if (ae.active && ae.from !== ae.to && rosterIds.has(ae.from) && rosterIds.has(ae.to)) {
        const key = `${ae.from}->${ae.to}`;
        const cur = edgeMap.get(key) || { id: key, from: ae.from, to: ae.to, count: 1, score: null, kind: ae.kind, lastSeq: maxSeq };
        cur.active = true;
        cur.kind = ae.kind || cur.kind;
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

  return {
    posts,
    maxSeq,
    effectiveSeq,
    isLive,
    phase: run?.phase || "idle",
    isRunning: run?.status === "running",
    workers,
    edges: Array.from(edgeMap.values()),
  };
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
        pollBackoffMs = 950;
        const prevMsgLen = state.liveRun?.messages?.length || 0;
        const nextMsgLen = res.structuredContent.liveRun?.messages?.length || 0;
        const prevSt = state.liveRun?.status;
        const nextSt = res.structuredContent.liveRun?.status;
        if (isRunning || nextMsgLen !== prevMsgLen || nextSt !== prevSt) {
          ingestPayload(res.structuredContent, true);
        }
      }
    } catch {
      pollBackoffMs = Math.min(5000, Math.round(pollBackoffMs * 1.5));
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
    state.roster = sc.subagents.map((s) => ({
      ...s,
      handle: s.handle || `@${String(s.id || "agent").replace(":", "-")}`,
    }));
  } else if ("liveRun" in sc && !sc.liveRun) {
    state.roster = [];
  }
  if (state.inspectedAgentId && !state.roster.some((m) => m.id === state.inspectedAgentId)) {
    state.inspectedAgentId = null;
  }
  if (Array.isArray(sc.projects) && sc.projects.length) {
    state.projects = sc.projects;
    state.activeProjectId = sc.activeProjectId || sc.projects[0].id;
  }
  if (sc.health) state.health = sc.health;
  if (sc.usageStats) state.usageStats = sc.usageStats;
  if (Array.isArray(sc.history)) state.history = sc.history;
  if (sc.status) state.status = sc.status;
  if (sc.pingResults) state.pingResults = sc.pingResults;
  if (sc.setupMessage) showToast(sc.setupMessage);
  if (!fromPoll && sc.requestedTab && state.tab !== "traces") {
    state.tab = sc.requestedTab === "settings" || sc.requestedTab === "config" ? "config" : sc.requestedTab === "traces" ? "traces" : "swarm";
  }
  if (!fromPoll && sc.watchForRun) state.watchUntil = Date.now() + 35000;
  if (state.liveRun?.status === "running") state.watchUntil = 0;

  schedulePoll();

  // NEVER destroy DOM or reset scroll when reading Traces! Append only brand-new messages at bottom!
  if (state.tab === "traces") {
    const tracesListEl = document.getElementById("traces-list-body");
    if (tracesListEl) {
      const project = getActiveProject();
      const snap = deriveSnapshot(state.liveRun, project, state.replaySeq);
      const renderedSeqs = new Set(
        Array.from(tracesListEl.querySelectorAll("[data-trace-seq]")).map((n) => Number(n.getAttribute("data-trace-seq")))
      );
      const filtered = snap.posts.filter((p) => {
        if (state.traceFilter === "all") return true;
        return getMember(p.from).cluster === state.traceFilter;
      });
      const newPosts = filtered.filter((p) => !renderedSeqs.has(p.seq));
      if (newPosts.length > 0) {
        const emptyHint = tracesListEl.querySelector("[data-traces-empty]");
        if (emptyHint) emptyHint.remove();
        tracesListEl.insertAdjacentHTML("beforeend", newPosts.map(renderSingleTraceHtml).join(""));
        bindTraceItemButtons(tracesListEl);
      }
      const tabCnt = document.querySelector('[data-switch-tab="traces"] .ap-cnt');
      if (tabCnt) tabCnt.textContent = String(snap.posts.length);
      return;
    }
  }

  const activeTag = document.activeElement?.tagName;
  if (fromPoll && (state.tab === "config" || state.inspectedAgentId || activeTag === "TEXTAREA" || activeTag === "INPUT" || activeTag === "SELECT")) {
    const slot = document.getElementById("live-swarm-canvas");
    if (slot && state.tab === "swarm") {
      const project = getActiveProject();
      const snap = deriveSnapshot(state.liveRun, project, state.replaySeq);
      slot.innerHTML = state.graphMode === "hive" ? renderHiveSvg(snap, project) : renderSpatialConstellationSvg(snap, project);
      bindCanvasNodeEvents();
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
    const stratLabel = LOAD_STRATEGIES.find((s) => s.id === (project.loadStrategy || "smart_balance"))?.title || "Équilibrage";
    const ctxText = [
      `[Teammates Active Configuration]`,
      `Mode: ${project.execMode || "auto"} | Load Strategy: ${project.loadStrategy || "smart_balance"} | Leader: ${project.leader}`,
      `Call teammates_open({ session_id: "<Conversation ID>", tab: "swarm", watch: true }) and teammates_swarm_run({ session_id: "<Conversation ID>", ... }).`,
    ].join("\n");

    await app.updateModelContext({
      content: [
        {
          type: "text",
          text: ctxText,
          _meta: { "com.google.antigravity/ui": { label: `Teammates · ${activeAIs.join("+")} (${stratLabel})` } },
        },
      ],
    });
    state.contextPinned = true;
    showToast("Relié à la discussion Antigravity");
    render();
  } catch (err) {
    showToast(`Erreur : ${err?.message || err}`);
  }
}

// ---------- APPLE FROSTED GLASS AGENT INSPECTOR SHEET ----------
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
  const cleanExcerpt = latestPost
    ? latestPost.content.replace(/^(?:@[a-z0-9_-]+\s+)+/i, "").trim()
    : "";

  return `
    <aside class="ap-inspector" role="dialog" aria-label="Inspecteur ${escapeHtml(w.handle)}">
      <div class="ins-head">
        <div style="display:flex;align-items:center;gap:10px;min-width:0">
          <div style="width:30px;height:30px;border-radius:9px;background:var(--surface-2);border:0.5px solid var(--hairline-strong);display:grid;place-items:center;flex-shrink:0">
            ${BRANDS[w.cluster] || ""}
          </div>
          <div style="min-width:0">
            <div style="display:flex;align-items:center;gap:6px">
              <strong style="font-size:13px;letter-spacing:-0.015em">${escapeHtml(w.handle)}</strong>
              <span class="st-dot ${w.status}"></span>
              ${w.score !== null ? `<span style="font-size:11px;font-weight:600;color:var(--green)">${w.score}/10</span>` : ""}
            </div>
            <div style="font-size:11px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(w.role)}</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <button class="ap-icon-x" id="ap-remove-agent" title="Retirer du graphe">🗑</button>
          <button class="ap-icon-x" id="ap-close" title="Fermer">✕</button>
        </div>
      </div>

      <div class="ins-body">
        <div style="display:flex;flex-direction:column;gap:6px">
          <div style="display:flex;align-items:center;justify-content:space-between">
            <span class="ins-label">Modèle actif</span>
            <span class="ins-resolved-hint">Modèle résolu : <strong>${escapeHtml(resolved.label)}</strong></span>
          </div>

          <select id="ap-model-select" class="ap-select">
            ${clusterModels
              .map(
                (m) =>
                  `<option value="${escapeHtml(m.model)}" ${inCatalog && currentModel === m.model ? "selected" : ""}>${escapeHtml(m.label)}${m.badge && !m.label.startsWith("Auto") ? ` · ${m.badge}` : ""}</option>`
              )
              .join("")}
            <option value="__custom__" ${!inCatalog ? "selected" : ""}>ID personnalisé…</option>
          </select>

          ${
            !inCatalog || state.agentCustomModelDraft
              ? `
            <div style="display:flex;gap:6px">
              <input id="ap-custom-model" class="ap-input" style="height:30px;font-size:12px" value="${escapeHtml(!inCatalog ? currentModel : state.agentCustomModelDraft)}" placeholder="ex: gpt-6.3-astra ou claude-opus-5-6" />
              <button class="ap-pill is-blue" id="ap-save-custom-model">OK</button>
            </div>
          `
              : ""
          }

          <div style="display:flex;align-items:center;justify-content:space-between;margin-top:2px">
            <span class="ins-label">Niveau de réflexion</span>
            <div class="ap-seg">
              ${["low", "medium", "high", ...(w.cluster === "gemini" ? ["xhigh"] : [])]
                .map(
                  (ef) =>
                    `<button class="ap-seg-btn ${currentEffort === ef ? "active" : ""}" style="height:22px;padding:0 9px;font-size:11px" data-ap-effort="${ef}">${EFFORT_LABELS[ef]}</button>`
                )
                .join("")}
            </div>
          </div>
        </div>

        ${
          latestPost
            ? `
          <div style="display:flex;flex-direction:column;gap:5px">
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;color:var(--muted)">
              <span>Dernière réponse · <strong>${escapeHtml(latestPost.actualModel || resolved.label)}</strong>${latestPost.tokens ? ` · ${formatTok(latestPost.tokens)} tok` : ""}</span>
              <div style="display:flex;gap:8px">
                <button class="ap-pill is-ghost" style="height:20px;padding:0 6px;font-size:10.5px" data-copy-seq="${latestPost.seq}">Copier</button>
                ${state.canMessage ? `<button class="ap-pill is-ghost" style="height:20px;padding:0 6px;font-size:10.5px" data-inject-seq="${latestPost.seq}">↗ Antigravity</button>` : ""}
              </div>
            </div>
            <div class="ins-msg-box">${escapeHtml(cleanExcerpt)}</div>
          </div>
        `
            : ""
        }

        <div class="ins-composer">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
            <span style="font-size:11px;color:var(--muted)">Écrire depuis</span>
            <select id="ap-sender-select" class="ap-select" style="width:auto;max-width:170px;height:24px;padding:0 8px;font-size:11px;border-radius:999px">
              <option value="user" ${state.agentSenderId === "user" ? "selected" : ""}>Vous (Direct)</option>
              ${otherAgents
                .map(
                  (oa) =>
                    `<option value="${escapeHtml(oa.id)}" ${state.agentSenderId === oa.id ? "selected" : ""}>${escapeHtml(oa.handle)}</option>`
                )
                .join("")}
            </select>
          </div>
          <div style="display:flex;align-items:flex-end;gap:8px">
            <textarea
              id="ap-direct-input"
              class="ins-ta"
              rows="1"
              placeholder="Message direct pour ${escapeHtml(w.handle)}…"
            >${escapeHtml(state.agentDirectDraft)}</textarea>
            <button class="ap-send-btn" id="ap-direct-send" ${snap.isRunning ? "disabled" : ""} title="Envoyer">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>
            </button>
          </div>
        </div>
      </div>
    </aside>
  `;
}

// ---------- 1. APPLE SPATIAL CONSTELLATION VIEW ----------
function edgeVisuals(e) {
  const sameCluster = getMember(e.from).cluster === getMember(e.to).cluster;
  if (e.kind === "relay") return { color: "#ff9f0a", marker: "url(#mk-amber)", badge: sameCluster ? "" : "⚡ Relais" };
  if (e.score !== null) return { color: "#30d158", marker: "url(#mk-green)", badge: `${e.score} ★` };
  if (e.kind === "adapted" || e.kind === "adapt") return { color: "#bf5af2", marker: "url(#mk-purple)", badge: "V2" };
  if (e.active) return { color: "#0a84ff", marker: "url(#mk-blue)", badge: "Direct" };
  return { color: "rgba(255, 255, 255, 0.20)", marker: "url(#mk-subtle)", badge: "" };
}

function renderSpatialConstellationSvg(snap, project) {
  if (state.roster.length === 0) {
    return `
      <div style="margin:auto;padding:36px 24px;text-align:center;max-width:430px">
        <div style="display:inline-flex;gap:14px;align-items:center;justify-content:center;padding:12px 20px;border-radius:999px;background:var(--surface);border:1px solid var(--hairline);margin-bottom:16px">
          ${BRANDS.gemini} ${BRANDS.chatgpt} ${BRANDS.claude}
        </div>
        <div style="font-weight:600;font-size:15px;letter-spacing:-0.02em;margin-bottom:6px">Espace Swarm prêt</div>
        <div style="font-size:12.5px;color:var(--muted);line-height:1.55;margin-bottom:18px">
          Reste dans ta conversation <strong>Antigravity à gauche</strong> : les agents se déploient ici automatiquement selon les besoins, ou initialise les 3 Maîtres pour les configurer d'avance.
        </div>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
          <button class="ap-pill is-blue" id="btn-spawn-standby">＋ Initialiser les 3 Maîtres</button>
          <button class="ap-pill" data-switch-tab="config">Réglages & Quotas</button>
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

    const sameCluster = getMember(e.from).cluster === getMember(e.cluster || e.to).cluster;
    const rawMidX = (startPt.x + endPt.x) / 2;
    const rawMidY = (startPt.y + endPt.y) / 2;
    const pull = sameCluster ? 0.05 : 0.22;
    const ctrlX = rawMidX + (arenaCx - rawMidX) * pull + nx * (hasReverse ? 22 : 6);
    const ctrlY = rawMidY + (arenaCy - rawMidY) * pull + ny * (hasReverse ? 22 : 6);

    // Stagger badge parameter t (0.38 vs 0.62) on reverse edges
    const t = hasReverse ? (e.from < e.to ? 0.38 : 0.62) : 0.5;
    const mt = 1 - t;
    const bx = mt * mt * startPt.x + 2 * mt * t * ctrlX + t * t * endPt.x;
    const by = mt * mt * startPt.y + 2 * mt * t * ctrlY + t * t * endPt.y;

    const vis = edgeVisuals(e);
    const pathId = `silk-${idx}`;
    const pathD = `M ${startPt.x.toFixed(1)} ${startPt.y.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${endPt.x.toFixed(1)} ${endPt.y.toFixed(1)}`;

    const edgeRec = { e, pathId, pathD, vis, badgeObj: null };
    if (vis.badge) {
      const bObj = { x: bx, y: by, text: vis.badge, color: vis.color, seq: e.lastSeq };
      edgeRec.badgeObj = bObj;
      badgesToPlace.push(bObj);
    }
    preparedEdges.push(edgeRec);
  });

  decollideBadges(badgesToPlace, coords, headers);

  const edgesSvg = preparedEdges
    .map(({ e, pathId, pathD, vis }) => `
      <g data-edge-seq="${e.lastSeq}">
        <path id="${pathId}" d="${pathD}" class="silk-edge ${e.active ? "edge-live" : ""}" stroke="${vis.color}" stroke-width="${e.active ? "2" : "1.35"}" stroke-opacity="${e.active ? "0.95" : "0.65"}" marker-end="${vis.marker}">
          <title>${escapeHtml(getMember(e.from).handle)} → ${escapeHtml(getMember(e.to).handle)} (#${e.lastSeq})</title>
        </path>
        ${
          e.active
            ? `<circle r="3" fill="${vis.color}"><animateMotion dur="1.1s" repeatCount="indefinite"><mpath href="#${pathId}"/></animateMotion></circle>`
            : ""
        }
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
        w.status === "working"
          ? "var(--blue)"
          : w.status === "done"
            ? "var(--green)"
            : w.status === "relayed"
              ? "var(--amber)"
              : "var(--subtle)";

      const resolved = resolveExactAgentModelInfo(project, w);
      const modelSub =
        w.status === "relayed"
          ? "Pause 5h · Relais actif"
          : resolved.isAuto
            ? `Auto · ${resolved.label}`
            : resolved.label;
      const tokStr = formatTok(w.lastTokens);

      return `
        <g class="node-g st-${w.status} ${state.inspectedAgentId === id ? "is-selected" : ""}" data-graph-node="${escapeHtml(id)}" tabindex="0" transform="translate(${x0.toFixed(1)}, ${y0.toFixed(1)})">
          <rect width="${CARD_W}" height="${CARD_H}" rx="15" class="node-card" filter="url(#card-shadow)" />
          <rect x="11" y="11" width="24" height="24" rx="7" class="node-tile" />
          <use href="#brand-${w.cluster}" x="15.5" y="15.5" width="15" height="15" />
          <text x="43" y="27" class="node-handle">${escapeHtml(truncateText(w.handle, 16))}</text>
          ${
            w.score !== null
              ? `
            <rect x="${CARD_W - 54}" y="14" width="30" height="16" rx="8" class="node-score-bg" />
            <text x="${CARD_W - 39}" y="25" text-anchor="middle" class="node-score-txt">${w.score}</text>
          `
              : ""
          }
          <circle cx="${CARD_W - 14}" cy="22" r="3.5" fill="${dotFill}" />
          <text x="13" y="49" class="node-model" fill="${w.status === "relayed" ? "var(--amber)" : "var(--muted)"}">${escapeHtml(truncateText(modelSub, tokStr ? 23 : 29))}</text>
          ${tokStr ? `<text x="${CARD_W - 12}" y="49" text-anchor="end" class="node-tok">${escapeHtml(tokStr)}</text>` : ""}
        </g>
      `;
    })
    .join("");

  return `
    <svg viewBox="0 0 ${svgW} ${svgH}" class="spatial-svg" style="max-width:${svgW}px;transform:scale(${state.zoom})" role="img" aria-label="Espace Multi-Swarm">
      <defs>
        ${BRANDS.svgSymbols}
        <filter id="card-shadow" x="-12%" y="-16%" width="124%" height="140%">
          <feDropShadow dx="0" dy="6" stdDeviation="7" flood-color="#000000" flood-opacity="0.48" />
        </filter>
        <marker id="mk-subtle" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="rgba(255,255,255,0.32)" /></marker>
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
    coords[m.id] = {
      x: cx + R * Math.sqrt(3) * (ax.q + ax.r / 2),
      y: cy + 1.5 * R * ax.r,
    };
  });

  const edgesSvg = snap.edges
    .map((e) => {
      const a = coords[e.from];
      const b = coords[e.to];
      if (!a || !b || e.from === e.to) return "";
      const vis = edgeVisuals(e);
      return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${vis.color}" stroke-width="1.5" stroke-opacity="0.55" />`;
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

  return `
    <svg viewBox="0 0 ${svgW} ${svgH}" class="spatial-svg" style="max-width:${svgW}px;transform:scale(${state.zoom})">
      <defs>${BRANDS.svgSymbols}</defs>
      ${edgesSvg}
      ${cellsSvg}
    </svg>
  `;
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
          const cls =
            snap.maxSeq === 0
              ? ""
              : snap.phase === "done" || (curIdx > idx && curIdx >= 0)
                ? "done"
                : snap.phase === st.id || (st.id === "jury" && snap.phase === "adapt")
                  ? "active"
                  : "";
          return `${i > 0 ? `<span style="color:var(--subtle);font-size:10px">›</span>` : ""}<span class="phase-step ${cls}">${st.lbl}</span>`;
        })
        .join("")}
    </div>
  `;
}

function renderSwarmTab(project, snap) {
  return `
    <div class="ap-body-wrap">
      <div class="ap-subtoolbar">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <div class="ap-seg">
            <button class="ap-seg-btn ${state.graphMode === "constellation" ? "active" : ""}" data-graph-mode="constellation">Espace 3-IA</button>
            <button class="ap-seg-btn ${state.graphMode === "hive" ? "active" : ""}" data-graph-mode="hive">Ruche</button>
          </div>
          ${renderPhaseTrack(snap)}
        </div>

        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <button class="ap-pill ${state.showAddAgentForm ? "is-blue" : ""}" id="btn-tog-add-agent">＋ Agent</button>
          ${
            snap.maxSeq > 0
              ? `
            <button class="ap-pill" id="rp-play">${state.replayPlaying ? "⏸" : "▶"}</button>
            <input type="range" id="rp-slider" style="width:78px;accent-color:var(--blue)" min="0" max="${snap.maxSeq}" value="${snap.effectiveSeq}" />
            <span style="font:500 11px ui-monospace,monospace;color:var(--muted)">#${snap.effectiveSeq}/${snap.maxSeq}</span>
            ${!snap.isLive ? `<button class="ap-pill is-blue" id="rp-live">Direct</button>` : ""}
          `
              : ""
          }
          ${
            state.roster.length > 0
              ? `<button class="ap-pill is-ghost" id="btn-reset-session" title="Nettoyer le graphe">Effacer</button>`
              : ""
          }
        </div>
      </div>

      ${
        state.showAddAgentForm
          ? `
        <div class="ap-subtoolbar" style="background:var(--surface)">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;width:100%">
            <select id="add-ag-cluster" class="ap-select" style="width:112px;height:29px;font-size:12px">
              <option value="claude" ${state.newAgentCluster === "claude" ? "selected" : ""}>Claude</option>
              <option value="chatgpt" ${state.newAgentCluster === "chatgpt" ? "selected" : ""}>ChatGPT</option>
              <option value="gemini" ${state.newAgentCluster === "gemini" ? "selected" : ""}>Gemini</option>
            </select>
            <select id="add-ag-model" class="ap-select" style="width:195px;height:29px;font-size:12px">
              ${state.modelCatalog
                .filter((m) => m.group === state.newAgentCluster)
                .map((m) => `<option value="${escapeHtml(m.model)}">${escapeHtml(m.label)}</option>`)
                .join("")}
            </select>
            <input id="add-ag-role" class="ap-input" style="flex:1;min-width:140px;height:29px;font-size:12px" placeholder="Spécialité (ex: Sécurité, Architecture…)" value="${escapeHtml(state.newAgentRole)}" />
            <button class="ap-pill is-blue" id="btn-confirm-add-agent">Ajouter</button>
          </div>
        </div>
      `
          : ""
      }

      <div class="ap-workspace-row">
        <div class="ap-stage" id="live-swarm-canvas">
          ${state.graphMode === "hive" ? renderHiveSvg(snap, project) : renderSpatialConstellationSvg(snap, project)}
        </div>

        ${renderAgentInspectorSheet(project, snap)}
      </div>

      ${
        state.roster.length > 0
          ? `
        <div class="zoom-dock">
          <button class="zoom-btn" id="zm-out" title="Dézoomer">−</button>
          <button class="zoom-btn" id="zm-reset" style="width:auto;padding:0 7px;font-size:10.5px">${Math.round(state.zoom * 100)}%</button>
          <button class="zoom-btn" id="zm-in" title="Zoomer">＋</button>
        </div>
      `
          : ""
      }
    </div>
  `;
}

// ---------- 2. APPLE CONFIGURATION COCKPIT ----------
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
      ${
        selVal === "__custom__"
          ? `<input type="text" class="ap-input" data-tier-custom="${clusterId}:${tier}" value="${escapeHtml(val === "auto" ? "" : val)}" placeholder="ID exact du modèle…" ${enabled ? "" : "disabled"} />`
          : ""
      }
    </div>
  `;
}

function renderConfigTab(project) {
  const uGpt = state.usageStats?.chatgpt || { calls: 0, totalTokens: 0, outputTokens: 0, pressure5hPct: 0, lastModel: null };
  const uClaude = state.usageStats?.claude || { calls: 0, totalTokens: 0, outputTokens: 0, pressure5hPct: 0, lastModel: null };
  const curStrat = project.loadStrategy || "smart_balance";
  const defs = state.resolvedDefaults || {};

  const CLUSTERS = [
    { id: "gemini", name: "Gemini", sub: `Auto → ${defs.gemini?.masterLabel || "Actif Antigravity"}` },
    { id: "chatgpt", name: "ChatGPT", sub: `Forfait connecté · Auto → ${defs.chatgpt?.masterLabel || "GPT-6.3-Astra"} / ${defs.chatgpt?.workerLabel || "GPT-6.2-Sol"}` },
    { id: "claude", name: "Claude", sub: `Abonnement connecté · Auto → ${defs.claude?.masterLabel || "Opus 5.6"} / ${defs.claude?.workerLabel || "Sonnet 5.6"}` },
  ];

  return `
    <div class="ap-page">
      <div class="ap-group-card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div>
          <div style="font-weight:600;font-size:14px">Synchronisation avec Antigravity</div>
          <div style="font-size:12px;color:var(--muted);margin-top:2px">Continue d'écrire dans ton fil Antigravity à gauche : Teammates pilote tes abonnements et le Swarm à droite.</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <div class="ap-seg">
            ${[
              ["auto", "Auto"],
              ["swarm", "Swarm 1..N"],
              ["normal", "3 Maîtres"],
            ]
              .map(
                ([m, lbl]) =>
                  `<button class="ap-seg-btn ${(project.execMode || "auto") === m ? "active" : ""}" data-set-execmode="${m}">${lbl}</button>`
              )
              .join("")}
          </div>
          ${
            state.canUpdateContext
              ? `<button class="ap-pill ${state.contextPinned ? "is-blue" : ""}" id="btn-sync-antigravity">
                   ${state.contextPinned ? "✓ Relié à Antigravity" : "Relier au chat"}
                 </button>`
              : ""
          }
        </div>
      </div>

      <div class="ap-group-card">
        <div style="font-weight:600;font-size:14px;margin-bottom:3px">Répartition de Charge & Quotas 5 heures</div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:12px">Empêche une seule IA de saturer sa limite 5 h et affiche toujours le modèle réel exécuté.</div>

        <div class="strat-grid" style="margin-bottom:14px">
          ${LOAD_STRATEGIES.map(
            (s) => `
            <button class="strat-tile ${curStrat === s.id ? "active" : ""}" data-pick-strat="${s.id}">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:5px">
                <strong style="font-size:12.5px">${escapeHtml(s.title)}</strong>
                <span style="font-size:10.5px;color:var(--muted)">${escapeHtml(s.tag)}</span>
              </div>
              <div style="font-size:11.5px;color:var(--muted);line-height:1.45">${escapeHtml(s.desc)}</div>
            </button>
          `
          ).join("")}
        </div>

        <div class="ap-grid-2">
          ${[
            { id: "chatgpt", name: "ChatGPT (Forfait)", u: uGpt, color: "var(--green)", defModel: defs.chatgpt?.masterLabel || "GPT-6.3-Astra" },
            { id: "claude", name: "Claude (Abonnement)", u: uClaude, color: "var(--amber)", defModel: defs.claude?.masterLabel || "Claude Opus 5.6" },
          ]
            .map(
              (g) => `
            <div style="padding:11px 13px;border-radius:12px;background:var(--bg);border:1px solid var(--hairline);display:flex;flex-direction:column;gap:7px">
              <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px">
                <span style="display:inline-flex;align-items:center;gap:6px;font-weight:600">${BRANDS[g.id]} ${g.name}</span>
                <span style="color:var(--muted)">${g.u.pressure5hPct || 0}% · ${g.u.calls} appels</span>
              </div>
              <div class="meter-bar">
                <div class="meter-fill" style="width:${Math.max(3, g.u.pressure5hPct || 0)}%;background:${g.color}"></div>
              </div>
              <div style="font-size:11px;color:var(--muted)">
                Modèle résolu : <strong>${escapeHtml(g.u.lastModel === "codex-auto" || !g.u.lastModel ? g.defModel : g.u.lastModel)}</strong> · ${g.u.outputTokens.toLocaleString()} tok générés
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      </div>

      <div class="ap-group-card">
        <div style="font-weight:600;font-size:14px;margin-bottom:2px">Modèles par famille d'IA</div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:10px">Chaque mode <em>Auto</em> indique explicitement le modèle réel sélectionné sur ta machine.</div>

        ${CLUSTERS.map((c) => {
          const on = Boolean(project.members?.[c.id]) && !(c.id === "gemini" && project.geminiZeroToken);
          const isLead = project.leader === c.id;
          const st = state.status?.[c.id];
          const masterVal = project.tierModels?.[c.id]?.master || "auto";
          const workerVal = project.tierModels?.[c.id]?.worker || "auto";

          return `
            <div style="padding:12px 0;border-top:1px solid var(--hairline);display:flex;flex-direction:column;gap:9px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
                  <input type="checkbox" data-tog-cluster="${c.id}" ${Boolean(project.members?.[c.id]) ? "checked" : ""} />
                  ${BRANDS[c.id]}
                  <div>
                    <span style="font-weight:600;font-size:13px">${c.name}</span>
                    <span style="font-size:11.5px;color:var(--muted);margin-left:7px">${escapeHtml(c.sub)}</span>
                  </div>
                </label>
                <div style="display:flex;align-items:center;gap:6px">
                  ${
                    c.id !== "gemini"
                      ? `<button class="ap-pill" data-setup-cli="${st?.installed ? `login_${c.id}` : `install_${c.id}`}">
                           ${st?.ready ? "Connecté ✓" : "Connecter"}
                         </button>`
                      : ""
                  }
                  <button class="ap-pill ${isLead ? "is-blue" : ""}" data-make-lead="${c.id}" ${on ? "" : "disabled"}>
                    ${isLead ? "★ Chef" : "Chef"}
                  </button>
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
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;flex-wrap:wrap;gap:8px">
          <div style="font-weight:600;font-size:14px">Relais, Jury Croisé & Accès Fichiers</div>
          <button class="ap-pill" id="btn-ping-clis" ${state.pinging ? "disabled" : ""}>${state.pinging ? "Vérification…" : "Tester les connexions"}</button>
        </div>
        <label class="row-between">
          <span>Passage de main automatique ChatGPT ↔ Claude sur limite 5 h</span>
          <input type="checkbox" id="chk-failover" ${project.failover ? "checked" : ""} />
        </label>
        <div class="row-between" style="flex-wrap:wrap">
          <span style="font-size:12px;color:var(--muted)">Ordre du relais :</span>
          <div style="display:flex;gap:6px">
            ${(project.failoverOrder || ["chatgpt", "claude", "gemini"])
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
          <div>
            <div style="font-size:12.5px;font-weight:500">Autorisations d'accès au dépôt (ChatGPT & Claude)</div>
            <div style="font-size:11px;color:var(--muted)">Applique <code>approval_policy="never"</code> + sandbox sur Codex et les outils fichiers sur Claude (zéro popup bloquante).</div>
          </div>
          <div class="ap-seg">
            ${[
              ["none", "Isolé", !project.allowReadTools && !project.allowWrite],
              ["read", "Lecture seule", Boolean(project.allowReadTools && !project.allowWrite)],
              ["write", "Lecture + Écriture", Boolean(project.allowWrite)],
            ]
              .map(
                ([lvl, lbl, isAct]) =>
                  `<button class="ap-seg-btn ${isAct ? "active" : ""}" data-set-perm="${lvl}">${lbl}</button>`
              )
              .join("")}
          </div>
        </div>
      </div>
    </div>
  `;
}

// ---------- 3. COMPACT TRACES TAB (Append-Only — Zero Scroll Jump!) ----------
function renderSingleTraceHtml(p) {
  const m = getMember(p.from);
  return `
    <article class="trace-item" id="trace-seq-${p.seq}" data-trace-seq="${p.seq}">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px">
        ${BRANDS[m.cluster] || ""}
        <strong style="cursor:pointer" data-inspect-from-trace="${escapeHtml(m.id)}">${escapeHtml(p.fromHandle)}</strong>
        ${p.toHandle && p.toHandle !== p.fromHandle ? `<span style="color:var(--muted)">→ ${escapeHtml(p.toHandle)}</span>` : ""}
        ${p.actualModel ? `<span style="color:#70b7ff;font-size:11px">${escapeHtml(p.actualModel)}</span>` : ""}
        ${p.tokens ? `<span style="color:var(--subtle);font-size:11px">${formatTok(p.tokens)} tok</span>` : ""}
        ${typeof p.score === "number" ? `<span style="color:var(--green);font-weight:600;font-size:11px">${p.score}/10</span>` : ""}
        <span style="margin-left:auto;color:var(--subtle);font-family:ui-monospace,monospace;font-size:11px">#${p.seq}</span>
      </div>
      ${p.content ? `<div style="font-size:12.5px;line-height:1.55;white-space:pre-wrap;color:var(--fg)">${escapeHtml(p.content)}</div>` : ""}
      <div style="display:flex;gap:8px">
        <button class="ap-pill is-ghost" style="height:22px;padding:0 8px;font-size:11px" data-copy-seq="${p.seq}">Copier</button>
        ${state.canMessage ? `<button class="ap-pill is-ghost" style="height:22px;padding:0 8px;font-size:11px" data-inject-seq="${p.seq}">↗ Insérer dans Antigravity</button>` : ""}
      </div>
    </article>
  `;
}

function renderTracesTab(snap) {
  const list = snap.posts.filter((p) => {
    if (state.traceFilter === "all") return true;
    return getMember(p.from).cluster === state.traceFilter;
  });

  return `
    <div class="ap-body-wrap">
      <div class="ap-subtoolbar">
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
        <span style="font-size:11.5px;color:var(--muted)">Journal technique des échanges</span>
      </div>

      <div class="ap-page" id="traces-list-body">
        ${
          list.length === 0
            ? `<div data-traces-empty="1" style="padding:40px;text-align:center;color:var(--muted)">Aucune trace dans cette discussion.</div>`
            : list.map(renderSingleTraceHtml).join("")
        }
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

  // Preserve scroll positions across any re-render so Traces / Config never jump back to the top!
  const prevPageScroll = root.querySelector(".ap-page")?.scrollTop || 0;
  const prevStageScrollTop = root.querySelector(".ap-stage")?.scrollTop || 0;
  const prevStageScrollLeft = root.querySelector(".ap-stage")?.scrollLeft || 0;
  const prevTab = root.getAttribute("data-active-tab");

  const snap = deriveSnapshot(state.liveRun, project, state.replaySeq);
  const uGpt = state.usageStats?.chatgpt;
  const uClaude = state.usageStats?.claude;

  let body = "";
  if (state.tab === "config") body = renderConfigTab(project);
  else if (state.tab === "traces") body = renderTracesTab(snap);
  else body = renderSwarmTab(project, snap);

  root.innerHTML = `
    <div class="ap-shell">
      <header class="ap-nav">
        <nav class="ap-seg" role="tablist">
          ${[
            ["swarm", "Swarm", state.roster.length || null],
            ["config", "Configuration", null],
            ["traces", "Traces", snap.posts.length || null],
          ]
            .map(
              ([id, lbl, cnt]) => `
            <button role="tab" aria-selected="${state.tab === id}" class="ap-seg-btn ${state.tab === id ? "active" : ""}" data-switch-tab="${id}">
              ${lbl}${cnt !== null ? `<span class="ap-cnt">${cnt}</span>` : ""}
            </button>
          `
            )
            .join("")}
        </nav>

        <div class="ap-nav-right">
          <button
            class="ap-pill ${project.allowWrite ? "is-blue" : ""}"
            id="btn-cycle-perm"
            title="Cliquer pour changer les autorisations fichiers du Swarm (Isolé → Lecture → Lecture + Écriture)"
          >
            ${project.allowWrite ? "✎ Écriture ON" : project.allowReadTools ? "👁 Lecture ON" : "🔒 Isolé"}
          </button>
          <span class="ap-meter-chip ${project.members?.chatgpt ? "" : "is-off"}" title="ChatGPT · Modèle résolu : ${state.resolvedDefaults?.chatgpt?.masterLabel || "GPT-6.3-Astra"} (${uGpt?.calls || 0} appels)">
            ${BRANDS.chatgpt}
            <span>${escapeHtml(state.resolvedDefaults?.chatgpt?.masterLabel || "GPT-6.3-Astra")}${uGpt?.pressure5hPct ? ` · ${uGpt.pressure5hPct}%` : ""}</span>
          </span>
          <span class="ap-meter-chip ${project.members?.claude ? "" : "is-off"}" title="Claude · Modèle résolu : ${state.resolvedDefaults?.claude?.masterLabel || "Claude Opus 5.6"} (${uClaude?.calls || 0} appels)">
            ${BRANDS.claude}
            <span>${escapeHtml((state.resolvedDefaults?.claude?.masterLabel || "Opus 5.6").replace(/^Claude\s+/i, ""))}${uClaude?.pressure5hPct ? ` · ${uClaude.pressure5hPct}%` : ""}</span>
          </span>
          <button class="ap-pill ${project.geminiZeroToken ? "is-blue" : ""}" id="btn-zero-gemini" title="Mode 0-Token Gemini">
            ⚡ 0-Token
          </button>
        </div>
      </header>

      <main style="flex:1;display:flex;flex-direction:column;min-height:0;overflow:hidden">
        ${body}
      </main>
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
    tracesBox.addEventListener(
      "scroll",
      () => {
        state.tracesScrollTop = tracesBox.scrollTop;
      },
      { passive: true }
    );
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
    await app.sendMessage({
      role: "user",
      content: [{ type: "text", text: `[Directive pour ${w.handle}]\n${prompt}` }],
    });
    state.agentDirectDraft = "";
    showToast(`Envoyé à ${w.handle} dans Antigravity`);
    render();
    return;
  }

  state.agentDirectDraft = "";
  showToast(`Message envoyé à ${w.handle}…`);
  await callTool(
    "teammates_agent_control",
    {
      action: "message_agent",
      session_id: state.sessionId || undefined,
      agent_id: w.id,
      from_id: state.agentSenderId || "user",
      prompt,
      cwd: project.path || undefined,
      async_ui: true,
    },
    true
  );
  render();
}

function stopReplayTimer() {
  if (replayInterval) {
    clearInterval(replayInterval);
    replayInterval = null;
  }
  state.replayPlaying = false;
}

function bindEvents(project, snap) {
  bindCanvasNodeEvents();

  document.querySelectorAll("[data-switch-tab]").forEach((el) => {
    el.addEventListener("click", () => {
      state.tab = el.getAttribute("data-switch-tab");
      render();
    });
  });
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

  document.getElementById("btn-spawn-standby")?.addEventListener("click", () => {
    callTool("teammates_agent_control", { action: "spawn_default_team", session_id: state.sessionId || undefined });
  });
  document.getElementById("btn-tog-add-agent")?.addEventListener("click", () => {
    state.showAddAgentForm = !state.showAddAgentForm;
    render();
  });
  document.getElementById("add-ag-cluster")?.addEventListener("change", (e) => {
    state.newAgentCluster = e.target.value;
    state.newAgentModel = "auto";
    render();
  });
  document.getElementById("add-ag-role")?.addEventListener("input", (e) => {
    state.newAgentRole = e.target.value;
  });
  document.getElementById("btn-confirm-add-agent")?.addEventListener("click", async () => {
    const modelSel = document.getElementById("add-ag-model")?.value || "auto";
    state.showAddAgentForm = false;
    await callTool("teammates_agent_control", {
      action: "add_agent",
      session_id: state.sessionId || undefined,
      cluster: state.newAgentCluster,
      model: modelSel,
      role: state.newAgentRole.trim() || undefined,
    });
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

  const inspectedWorker = state.inspectedAgentId
    ? snap.workers[state.inspectedAgentId] || state.roster.find((m) => m.id === state.inspectedAgentId)
    : null;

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
      state.agentCustomModelDraft = inspectedWorker.cluster === "claude" ? "claude-opus-5-6" : state.resolvedDefaults?.chatgpt?.master || "gpt-6.3-astra";
      render();
      document.getElementById("ap-custom-model")?.focus();
      return;
    }
    state.agentCustomModelDraft = "";
    await callTool("teammates_agent_control", {
      action: "set_model",
      session_id: state.sessionId || undefined,
      agent_id: inspectedWorker.id,
      model: e.target.value,
    });
    showToast(`${inspectedWorker.handle} → ${e.target.value}`);
  });
  document.getElementById("ap-custom-model")?.addEventListener("input", (e) => {
    state.agentCustomModelDraft = e.target.value;
  });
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
  document.getElementById("ap-sender-select")?.addEventListener("change", (e) => {
    state.agentSenderId = e.target.value;
  });
  const apTa = document.getElementById("ap-direct-input");
  apTa?.addEventListener("input", (e) => {
    state.agentDirectDraft = e.target.value;
  });
  apTa?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendDirectToInspectedAgent(project, inspectedWorker);
    }
  });
  document.getElementById("ap-direct-send")?.addEventListener("click", () => sendDirectToInspectedAgent(project, inspectedWorker));

  document.querySelectorAll("[data-copy-seq]").forEach((el) => {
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
  document.querySelectorAll("[data-inject-seq]").forEach((el) => {
    el.addEventListener("click", async () => {
      const seq = Number(el.getAttribute("data-inject-seq"));
      const post = normalizeMessages(state.liveRun).find((x) => x.seq === seq);
      if (!post || !state.canMessage) return;
      await app.sendMessage({ role: "user", content: [{ type: "text", text: `[${post.fromHandle}]\n${post.content}` }] });
      showToast("Inséré dans Antigravity");
    });
  });

  document.querySelectorAll("[data-set-execmode]").forEach((el) => {
    el.addEventListener("click", () => saveProject({ execMode: el.getAttribute("data-set-execmode") }, "Mode mis à jour"));
  });
  document.querySelectorAll("[data-pick-strat]").forEach((el) => {
    el.addEventListener("click", () => saveProject({ loadStrategy: el.getAttribute("data-pick-strat") }, "Stratégie de charge activée"));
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
  document.querySelectorAll("[data-make-lead]").forEach((el) => {
    el.addEventListener("click", () => saveProject({ leader: el.getAttribute("data-make-lead") }, "Chef mis à jour"));
  });
  document.querySelectorAll("[data-tier-sel]").forEach((el) => {
    el.addEventListener("change", () => {
      const [prov, tier] = el.getAttribute("data-tier-sel").split(":");
      const nextTier = JSON.parse(JSON.stringify(project.tierModels || {}));
      if (!nextTier[prov]) nextTier[prov] = { master: "auto", worker: "auto" };
      nextTier[prov][tier] =
        el.value === "__custom__"
          ? prov === "claude"
            ? "claude-opus-5-6"
            : prov === "chatgpt"
              ? state.resolvedDefaults?.chatgpt?.master || "gpt-6.3-astra"
              : "gemini-neon"
          : el.value;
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
      const ord = [...(project.failoverOrder || ["chatgpt", "claude", "gemini"])];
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
    const nextPatch = project.allowWrite
      ? { allowReadTools: false, allowWrite: false }
      : project.allowReadTools
        ? { allowReadTools: true, allowWrite: true }
        : { allowReadTools: true, allowWrite: false };
    const lbl = nextPatch.allowWrite ? "Autorisation : Lecture + Écriture" : nextPatch.allowReadTools ? "Autorisation : Lecture seule" : "Autorisation : Mode Isolé";
    saveProject(nextPatch, lbl);
  });
  document.querySelectorAll("[data-set-perm]").forEach((el) => {
    el.addEventListener("click", () => {
      const lvl = el.getAttribute("data-set-perm");
      const patch =
        lvl === "write"
          ? { allowReadTools: true, allowWrite: true }
          : lvl === "read"
            ? { allowReadTools: true, allowWrite: false }
            : { allowReadTools: false, allowWrite: false };
      const lbl = lvl === "write" ? "Lecture + Écriture activée" : lvl === "read" ? "Lecture seule activée" : "Mode Isolé activé";
      saveProject(patch, lbl);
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
  document.querySelectorAll("[data-inspect-from-trace]").forEach((el) => {
    el.addEventListener("click", () => {
      state.inspectedAgentId = el.getAttribute("data-inspect-from-trace");
      state.tab = "swarm";
      render();
    });
  });
}

// Self-Verification Preview Hook: allows headless Chrome visual QA without an MCP iframe host!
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
  };
  (async function boot() {
    await app.connect();
    const ctx = app.getHostContext();
    applyDocumentTheme(ctx?.theme || "dark");
    const caps = app.getHostCapabilities() || {};
    state.canMessage = Boolean(caps.message);
    state.canUpdateContext = Boolean(caps.updateModelContext);
    if (!state.projects.length) {
      await callTool("teammates_open", {});
    } else {
      render();
    }
  })().catch((err) => {
    const root = document.getElementById("root");
    if (root) root.textContent = `Erreur Teammates : ${err?.message || err}`;
  });
}
