#!/usr/bin/env node
/**
 * Teammates MCP Server + Antigravity Studio App (v4.0.0)
 *
 * Inter-AI Multi-Swarm Mesh for Gemini (Antigravity), ChatGPT (Codex CLI),
 * and Claude (Claude Code CLI) using connected subscriptions (zero API keys).
 *
 * Capabilities:
 * - 3 AI Swarm Clusters × 3 Specialized Sub-Agents (9 nodes) with live directed edges
 * - Automatic Task Domain Detection & Dynamic Competence Matrix (auto-routing to strongest AI)
 * - Cross-Swarm Peer Jury (structured scoring /10 + strengths/flaws) & Automatic Adaptation Loop
 * - Automatic Token/Quota Failover with cooldown memory & mid-swarm relay
 * - Per-project Shared Memory (ADR / conventions) + live Git/Workspace snapshot injection
 * - Real-time UI streaming via `teammates_swarm_state`
 */

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, "..");

const SERVER_NAME = "teammates";
const SERVER_VERSION = "9.1.0";
const DEFAULT_TIMEOUT_SEC = 110;
const QUOTA_COOLDOWN_MS = 15 * 60 * 1000;
const STATUS_CACHE_TTL_MS = 15 * 1000;
const MAX_HISTORY = 30;
const IS_WIN = process.platform === "win32";
const APP_URI = "ui://teammates/swarm-v9-1.html";
const APP_HTML_PATH = path.join(PLUGIN_ROOT, "ui", "app.html");

const ALL_AGENTS = ["gemini", "chatgpt", "claude"];
const VALID_MODES = ["multiswarm", "panel", "leader_review", "pipeline", "relay"];
const VALID_EXEC_MODES = ["auto", "swarm", "normal", "direct"];
const VALID_EFFORTS = ["low", "medium", "high", "xhigh"];
const VALID_LOAD_STRATEGIES = ["smart_balance", "handoff_preserve", "eco_upstream"];
const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;

function discoverLocalCliModels() {
  const home = os.homedir();
  let codexDefault = "gpt-5.4";
  let codexFast = "gpt-5.4-mini";
  const codexModels = [];

  try {
    const cfgPath = path.join(home, ".codex", "config.toml");
    if (fs.existsSync(cfgPath)) {
      const cfgRaw = fs.readFileSync(cfgPath, "utf8");
      const m = cfgRaw.match(/^\s*model\s*=\s*"([^"]+)"/m);
      if (m && m[1]) codexDefault = m[1].trim();
    }
  } catch {
    // ignore
  }

  try {
    const cachePath = path.join(home, ".codex", "models_cache.json");
    if (fs.existsSync(cachePath)) {
      const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8"));
      if (Array.isArray(parsed?.models)) {
        for (const item of parsed.models) {
          const slug = String(item?.slug || "").trim();
          if (!slug || slug === "codex-auto-review") continue;
          const display = String(item?.display_name || slug).trim();
          const desc = String(item?.description || "").trim();
          const isFast = /sol|reserve|luna|mini|fast/i.test(slug);
          codexModels.push({
            id: `chatgpt:${slug}`,
            group: "chatgpt",
            provider: "chatgpt",
            model: slug,
            label: display,
            badge: slug === codexDefault ? "Défaut" : isFast ? "Agile" : "",
            efforts: ["low", "medium", "high"],
            desc,
          });
        }
      }
    }
  } catch {
    // ignore
  }

  if (codexModels.length > 0) {
    if (!codexModels.some((m) => m.model === codexDefault)) {
      codexDefault = codexModels[0].model;
    }
    const fastCandidate = codexModels.find((m) => /6\.2-sol|reserve|6\.1-sol|luna|mini/i.test(m.model));
    codexFast = fastCandidate ? fastCandidate.model : codexModels[Math.min(1, codexModels.length - 1)].model;
  }

  const codexDefaultLabel = codexModels.find((m) => m.model === codexDefault)?.label || codexDefault;
  const codexFastLabel = codexModels.find((m) => m.model === codexFast)?.label || codexFast;

  const fallbackChatGpt =
    codexModels.length > 0
      ? codexModels
      : [
          { id: "chatgpt:gpt-5.4", group: "chatgpt", provider: "chatgpt", model: "gpt-5.4", label: "GPT-5.4", badge: "Défaut", efforts: ["low", "medium", "high"], desc: "Modèle principal OpenAI" },
          { id: "chatgpt:gpt-5.3-codex", group: "chatgpt", provider: "chatgpt", model: "gpt-5.3-codex", label: "GPT-5.3 Codex", badge: "Code", efforts: ["low", "medium", "high"], desc: "Ingénierie logicielle" },
          { id: "chatgpt:gpt-5.4-mini", group: "chatgpt", provider: "chatgpt", model: "gpt-5.4-mini", label: "GPT-5.4 Mini", badge: "Agile", efforts: ["low", "medium"], desc: "Rapide & économe" },
          { id: "chatgpt:o3", group: "chatgpt", provider: "chatgpt", model: "o3", label: "OpenAI o3", badge: "Reasoning", efforts: ["medium", "high"], desc: "Raisonnement profond" },
        ];

  const catalog = [
    // Gemini Models
    { id: "gemini:auto", group: "gemini", provider: "gemini", model: "auto", label: "Auto → Modèle actif Antigravity", badge: "Auto", efforts: ["low", "medium", "high", "xhigh"], desc: "Suit le modèle sélectionné à gauche" },
    { id: "gemini:gemini-neon", group: "gemini", provider: "gemini", model: "gemini-neon", label: "Gemini Neon", badge: "Flagship", efforts: ["low", "medium", "high", "xhigh"], desc: "Raisonnement profond Antigravity" },
    { id: "gemini:gemini-carbon", group: "gemini", provider: "gemini", model: "gemini-carbon", label: "Gemini Carbon", badge: "", efforts: ["low", "medium", "high"], desc: "Modèle frontier équilibré" },
    { id: "gemini:gemini-helium", group: "gemini", provider: "gemini", model: "gemini-helium", label: "Gemini Helium", badge: "Agile", efforts: ["low", "medium", "high", "xhigh"], desc: "Haute vitesse & sous-agents" },
    { id: "gemini:gemini-hydrogen", group: "gemini", provider: "gemini", model: "gemini-hydrogen", label: "Gemini Hydrogen", badge: "Éco", efforts: ["low", "medium", "high", "xhigh"], desc: "Léger & économe" },
    { id: "gemini:orchestrator", group: "gemini", provider: "gemini", model: "orchestrator", label: "Orchestrator (Neon)", badge: "Plan+Exec", efforts: ["high"], desc: "Planificateur Neon + Exécuteur" },
    // ChatGPT Models (Dynamic from ~/.codex/models_cache.json!)
    {
      id: "chatgpt:auto",
      group: "chatgpt",
      provider: "chatgpt",
      model: "auto",
      label: `Auto → ${codexDefaultLabel} / ${codexFastLabel}`,
      badge: "Auto",
      efforts: ["low", "medium", "high"],
      desc: `Maître : ${codexDefaultLabel} · Swarm : ${codexFastLabel}`,
    },
    ...fallbackChatGpt,
    // Claude Models
    { id: "claude:auto", group: "claude", provider: "claude", model: "auto", label: "Auto → Opus 5.6 / Sonnet 5.6", badge: "Auto", efforts: ["low", "medium", "high"], desc: "Maître : Opus 5.6 (ou Sonnet en Éco) · Swarm : Sonnet 5.6" },
    { id: "claude:claude-opus-5-6", group: "claude", provider: "claude", model: "claude-opus-5-6", label: "Claude Opus 5.6", badge: "Flagship", efforts: ["low", "medium", "high"], desc: "Plus puissant modèle Anthropic" },
    { id: "claude:claude-sonnet-5-6", group: "claude", provider: "claude", model: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", badge: "Équilibré", efforts: ["low", "medium", "high"], desc: "Idéal code & économie quota 5h" },
    { id: "claude:claude-opus-5-5", group: "claude", provider: "claude", model: "claude-opus-5-5", label: "Claude Opus 5.5", badge: "", efforts: ["low", "medium", "high"], desc: "Génération Opus 5.5" },
    { id: "claude:claude-sonnet-5-5", group: "claude", provider: "claude", model: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", badge: "", efforts: ["low", "medium", "high"], desc: "Génération Sonnet 5.5" },
    { id: "claude:claude-opus-4-6", group: "claude", provider: "claude", model: "claude-opus-4-6", label: "Claude Opus 4.6", badge: "", efforts: ["low", "medium", "high"], desc: "Génération Opus 4.6" },
    { id: "claude:claude-sonnet-4-6", group: "claude", provider: "claude", model: "claude-sonnet-4-6", label: "Claude Sonnet 4.6", badge: "", efforts: ["low", "medium", "high"], desc: "Génération Sonnet 4.6" },
    { id: "claude:haiku", group: "claude", provider: "claude", model: "haiku", label: "Claude Haiku 4.5", badge: "Éco", efforts: ["low", "medium"], desc: "Ultra-rapide & très économe" },
  ];

  return {
    catalog,
    resolvedDefaults: {
      chatgpt: {
        master: codexDefault,
        masterLabel: codexDefaultLabel,
        worker: codexFast,
        workerLabel: codexFastLabel,
      },
      claude: {
        master: "claude-opus-5-6",
        masterLabel: "Claude Opus 5.6",
        masterEco: "claude-sonnet-5-6",
        masterEcoLabel: "Claude Sonnet 5.6",
        worker: "claude-sonnet-5-6",
        workerLabel: "Claude Sonnet 5.6",
        judge: "haiku",
        judgeLabel: "Claude Haiku 4.5",
      },
      gemini: {
        master: "gemini-auto",
        masterLabel: "Gemini Actif",
        worker: "gemini-helium",
        workerLabel: "Gemini Helium",
      },
    },
  };
}

let CLI_DISCOVERY = discoverLocalCliModels();
let MODEL_CATALOG = CLI_DISCOVERY.catalog;

const AGENT_LABELS = {
  gemini: "Gemini",
  chatgpt: "ChatGPT",
  claude: "Claude",
};

const DOMAINS = [
  { id: "architecture", label: "Architecture & Système" },
  { id: "implementation", label: "Code & Refactoring" },
  { id: "security", label: "Sécurité & Fiabilité" },
  { id: "algorithms", label: "Algo & Performance" },
  { id: "frontend_ux", label: "Interface & UX" },
  { id: "debugging", label: "Debug & Vérification" },
];

const DEFAULT_SKILL_MATRIX = {
  gemini: {
    architecture: 91,
    implementation: 87,
    security: 86,
    algorithms: 89,
    frontend_ux: 92,
    debugging: 88,
  },
  chatgpt: {
    architecture: 89,
    implementation: 88,
    security: 85,
    algorithms: 93,
    frontend_ux: 87,
    debugging: 90,
  },
  claude: {
    architecture: 90,
    implementation: 94,
    security: 93,
    algorithms: 88,
    frontend_ux: 90,
    debugging: 91,
  },
};

const SUBAGENTS = [
  // Gemini Cluster
  {
    id: "gemini:orchestrator",
    handle: "@gemini-master",
    cluster: "gemini",
    tier: "master",
    isMaster: true,
    modelLabel: "Gemini Master (Auto)",
    name: "Gemini Master",
    role: "Maître d'Essaim & Synthèse",
    domains: ["architecture", "frontend_ux"],
  },
  {
    id: "gemini:architect",
    handle: "@gemini-arch",
    cluster: "gemini",
    tier: "worker",
    modelLabel: "Gemini Swarm",
    name: "System Architect",
    role: "Swarm · Architecture & Workspace",
    domains: ["architecture", "implementation"],
  },
  {
    id: "gemini:verifier",
    handle: "@gemini-verifier",
    cluster: "gemini",
    tier: "worker",
    modelLabel: "Gemini Swarm",
    name: "Verifier",
    role: "Swarm · Juge Cohérence",
    domains: ["debugging", "security"],
    isJudge: true,
  },
  // ChatGPT Cluster
  {
    id: "chatgpt:strategist",
    handle: "@gpt-master",
    cluster: "chatgpt",
    tier: "master",
    isMaster: true,
    modelLabel: "ChatGPT Master",
    name: "ChatGPT Master",
    role: "Maître d'Essaim · Stratégie & Algo",
    domains: ["algorithms", "architecture"],
  },
  {
    id: "chatgpt:builder",
    handle: "@gpt-builder",
    cluster: "chatgpt",
    tier: "worker",
    modelLabel: "ChatGPT Swarm",
    name: "Builder",
    role: "Swarm · Implémentation Full-Stack",
    domains: ["implementation", "frontend_ux"],
  },
  {
    id: "chatgpt:critic",
    handle: "@gpt-critic",
    cluster: "chatgpt",
    tier: "worker",
    modelLabel: "ChatGPT Swarm",
    name: "Red-Team Critic",
    role: "Swarm · Juge Critique & Perf",
    domains: ["debugging", "security"],
    isJudge: true,
  },
  // Claude Cluster
  {
    id: "claude:craftsman",
    handle: "@claude-master",
    cluster: "claude",
    tier: "master",
    isMaster: true,
    modelLabel: "Claude Master",
    name: "Claude Master",
    role: "Maître d'Essaim · Architecture & Code",
    domains: ["implementation", "architecture"],
  },
  {
    id: "claude:security",
    handle: "@claude-sec",
    cluster: "claude",
    tier: "worker",
    modelLabel: "Claude Swarm",
    name: "Security Worker",
    role: "Swarm · Audit Sécurité & Fiabilité",
    domains: ["security", "debugging"],
  },
  {
    id: "claude:judge",
    handle: "@claude-judge",
    cluster: "claude",
    tier: "worker",
    modelLabel: "Claude Swarm",
    name: "Quality Judge",
    role: "Swarm · Juge Qualité & Rigueur",
    domains: ["architecture", "algorithms"],
    isJudge: true,
  },
];

const SPECIALTY_POOL = {
  gemini: [
    { slug: "master", name: "Gemini Master", role: "Direction & Architecture Globale", domain: "architecture", isMaster: true },
    { slug: "ui", name: "UI & UX Designer", role: "Interface, Ergonomie & Flux", domain: "frontend_ux" },
    { slug: "sys", name: "System Integrator", role: "Intégration Workspace & Modules", domain: "architecture" },
    { slug: "data", name: "Data & State Flow", role: "Modèle de données & État", domain: "algorithms" },
    { slug: "verifier", name: "Spec Verifier", role: "Cohérence & Vérification", domain: "debugging", isJudge: true },
    { slug: "dx", name: "DX & Structure", role: "Clarté API & Maintenabilité", domain: "implementation" },
  ],
  chatgpt: [
    { slug: "master", name: "ChatGPT Master", role: "Stratégie, Algo & Conception", domain: "algorithms", isMaster: true },
    { slug: "builder", name: "Full-Stack Builder", role: "Implémentation & Logique Métier", domain: "implementation" },
    { slug: "perf", name: "Perf & Scale", role: "Optimisation, Latence & Concurrence", domain: "algorithms" },
    { slug: "ux", name: "UX Challenger", role: "Alternatives Produit & Cas d'usage", domain: "frontend_ux" },
    { slug: "critic", name: "Red-Team Critic", role: "Juge Critique & Cas Limites", domain: "debugging", isJudge: true },
    { slug: "qa", name: "Test Strategist", role: "Scénarios de Test & Résilience", domain: "debugging" },
  ],
  claude: [
    { slug: "master", name: "Claude Master", role: "Architecture Code & Rigueur", domain: "implementation", isMaster: true },
    { slug: "craft", name: "Code Craftsman", role: "Implémentation Propre & Refactoring", domain: "implementation" },
    { slug: "sec", name: "Security Auditor", role: "Sécurité, Auth & Robustesse", domain: "security" },
    { slug: "api", name: "API & Contracts", role: "Typage, Schémas & Contrats", domain: "architecture" },
    { slug: "judge", name: "Quality Judge", role: "Juge Qualité & Maintenabilité", domain: "security", isJudge: true },
    { slug: "edge", name: "Failure Analyst", role: "Gestion d'erreurs & Invariants", domain: "debugging" },
  ],
};

function parseExplicitCounts(promptText) {
  const wordToNum = { un: 1, une: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5, six: 6, sept: 7, huit: 8 };
  const t = String(promptText || "").toLowerCase();
  const counts = {};
  const patterns = [
    ["gemini", /\b(\d+|un|une|deux|trois|quatre|cinq|six|sept|huit|one|two|three|four|five)\s+(?:agents?\s+|swarms?\s+|workers?\s+)?gemini\b/i],
    ["chatgpt", /\b(\d+|un|une|deux|trois|quatre|cinq|six|sept|huit|one|two|three|four|five)\s+(?:agents?\s+|swarms?\s+|workers?\s+)?(?:chatgpt|gpt|codex)\b/i],
    ["claude", /\b(\d+|un|une|deux|trois|quatre|cinq|six|sept|huit|one|two|three|four|five)\s+(?:agents?\s+|swarms?\s+|workers?\s+)?claude\b/i],
  ];
  let foundAny = false;
  for (const [cluster, rx] of patterns) {
    const m = t.match(rx);
    if (m) {
      const raw = m[1].toLowerCase();
      const n = wordToNum[raw] ?? Number(raw);
      if (Number.isFinite(n) && n >= 0 && n <= 8) {
        counts[cluster] = n;
        foundAny = true;
      }
    }
  }
  return foundAny ? counts : null;
}

function makeWorkerDef(cluster, spec, idx, customPatch = {}) {
  const prefix = cluster === "chatgpt" ? "gpt" : cluster;
  const pool = SPECIALTY_POOL[cluster];
  const baseSlug = customPatch.slug || spec.slug || `w${idx + 1}`;
  const suffix = idx >= pool.length ? `-${idx + 1}` : "";
  const rawHandle = customPatch.handle
    ? (customPatch.handle.startsWith("@") ? customPatch.handle : `@${customPatch.handle}`).toLowerCase().replace(/[^@a-z0-9_-]/g, "-")
    : `@${prefix}-${baseSlug}${suffix}`;
  const id = `${cluster}:${rawHandle.slice(1)}`;
  const isMaster = Boolean(customPatch.isMaster ?? (idx === 0 && spec.isMaster));
  const isJudge = Boolean(customPatch.isJudge ?? (!isMaster && spec.isJudge));
  return {
    id,
    handle: rawHandle,
    cluster,
    tier: isMaster ? "master" : "worker",
    isMaster,
    isJudge,
    name: customPatch.name || spec.name,
    role: customPatch.role || spec.role,
    domains: [customPatch.domain || spec.domain || "implementation"],
    task: customPatch.task || "",
    view: customPatch.view || "",
  };
}

function planDynamicRoster({ prompt, project, store, resolvedExecMode, requestedWorkers, geminiView, effectiveLeader }) {
  const activeClusters = ALL_AGENTS.filter(
    (a) => project.members[a] && !(a === "gemini" && project.geminiZeroToken)
  );
  if (activeClusters.length === 0) activeClusters.push("gemini");

  // 1. Explicit LLM-planned dynamic workers array (e.g., 5 Gemini + 2 GPT + 1 Claude, or 5 Claude + 4 GPT + 1 Gemini)
  if (Array.isArray(requestedWorkers) && requestedWorkers.length > 0) {
    const usedHandles = new Set();
    const out = [];
    for (let i = 0; i < Math.min(20, requestedWorkers.length); i++) {
      const rw = requestedWorkers[i] || {};
      const cluster = ALL_AGENTS.includes(rw.cluster) && activeClusters.includes(rw.cluster) ? rw.cluster : activeClusters[0];
      const pool = SPECIALTY_POOL[cluster];
      const spec = pool[i % pool.length];
      const w = makeWorkerDef(cluster, spec, i, {
        handle: rw.handle,
        name: rw.name,
        role: rw.role,
        isMaster: rw.tier === "master" || rw.isMaster,
        isJudge: rw.isJudge,
        task: rw.task,
        view: rw.view,
      });
      if (usedHandles.has(w.handle)) {
        w.handle = `${w.handle}-${i + 1}`;
        w.id = `${cluster}:${w.handle.slice(1)}`;
      }
      usedHandles.add(w.handle);
      out.push(w);
    }
    if (!out.some((w) => w.isMaster)) {
      out[0].isMaster = true;
      out[0].tier = "master";
    }
    return out;
  }

  // 2. Natural-language count detection in prompt (e.g. "5 claude 4 gpt et 1 gemini")
  const explicitCounts = parseExplicitCounts(prompt);
  if (explicitCounts) {
    const out = [];
    const usedHandles = new Set();
    for (const cluster of activeClusters) {
      const n = explicitCounts[cluster] ?? (cluster === effectiveLeader ? 1 : 0);
      const pool = SPECIALTY_POOL[cluster];
      for (let i = 0; i < n; i++) {
        const wantJudge = project.autoJudge && n >= 2 && i === n - 1 && cluster !== "gemini";
        const nonJudges = pool.filter((p) => !p.isJudge);
        const spec = wantJudge ? pool.find((p) => p.isJudge) || pool[0] : nonJudges[i % nonJudges.length];
        const w = makeWorkerDef(cluster, spec, i, {
          isMaster: i === 0,
          isJudge: wantJudge,
          task: `${spec.role} (volet ${i + 1}/${n} pour ${AGENT_LABELS[cluster]})`,
          view: cluster === "gemini" && i === 0 ? geminiView : "",
        });
        if (usedHandles.has(w.handle)) {
          w.handle = `${w.handle}-${i + 1}`;
          w.id = `${cluster}:${w.handle.slice(1)}`;
        }
        usedHandles.add(w.handle);
        out.push(w);
      }
    }
    if (out.length > 0) return out;
  }

  // 3. NORMAL mode: strictly 1 Master per active AI (2 or 3 total, lean & direct)
  if (resolvedExecMode === "normal") {
    return activeClusters.map((cluster) =>
      makeWorkerDef(cluster, SPECIALTY_POOL[cluster][0], 0, {
        isMaster: true,
        isJudge: false,
        view: cluster === "gemini" ? geminiView : "",
      })
    );
  }

  // 4. SWARM mode: Elastic facet-based spawning weighted by Competence Matrix!
  const t = String(prompt || "");
  const detectedFacets = [];
  if (/architect|structure|design|schema|plugin|module|system|plan/i.test(t))
    detectedFacets.push({ domain: "architecture", focus: "Architecture système, découpage modulaire et contrats" });
  if (/code|implement|build|create|write|feature|fonction|script|backend|api/i.test(t))
    detectedFacets.push({ domain: "implementation", focus: "Implémentation concrète, propreté du code et cas nominaux" });
  if (/secur|sécur|auth|token|permission|xss|inject|robust|audit|fiabil/i.test(t))
    detectedFacets.push({ domain: "security", focus: "Audit sécurité, permissions, validation des entrées et résilience" });
  if (/algo|perf|latenc|fast|optim|scale|concurren|parallel|cache|data/i.test(t))
    detectedFacets.push({ domain: "algorithms", focus: "Algorithmes, complexité, performance et concurrence" });
  if (/ui|ux|interface|css|style|layout|theme|visuel|frontend|composant|ecran/i.test(t))
    detectedFacets.push({ domain: "frontend_ux", focus: "Interface utilisateur, cohérence visuelle et réactivité" });
  if (/bug|fix|erreur|test|verif|debug|crash|edge|limite/i.test(t))
    detectedFacets.push({ domain: "debugging", focus: "Cas limites, diagnostic de bugs et vérification" });

  if (detectedFacets.length === 0) {
    detectedFacets.push(
      { domain: "architecture", focus: "Conception et structure de la solution" },
      { domain: "implementation", focus: "Implémentation technique et robustesse" }
    );
  }

  const out = [];
  const usedHandles = new Set();
  const countByCluster = { gemini: 0, chatgpt: 0, claude: 0 };
  const addW = (w) => {
    if (usedHandles.has(w.handle)) {
      w.handle = `${w.handle}-${out.length + 1}`;
      w.id = `${w.cluster}:${w.handle.slice(1)}`;
    }
    usedHandles.add(w.handle);
    out.push(w);
    countByCluster[w.cluster]++;
  };

  if (activeClusters.includes(effectiveLeader)) {
    addW(
      makeWorkerDef(effectiveLeader, SPECIALTY_POOL[effectiveLeader][0], 0, {
        isMaster: true,
        isJudge: false,
        task: "Direction technique et architecture globale",
        view: effectiveLeader === "gemini" ? geminiView : "",
      })
    );
  }

  if (activeClusters.includes("gemini") && countByCluster.gemini === 0 && geminiView) {
    addW(makeWorkerDef("gemini", SPECIALTY_POOL.gemini[0], 0, { isMaster: true, view: geminiView }));
  }

  const cliClusters = activeClusters.filter((c) => c !== "gemini");
  for (const facet of detectedFacets) {
    const ranked = rankClustersForDomain(project, store, facet.domain).filter((r) => cliClusters.includes(r.agent));
    const winner = ranked[0]?.agent || cliClusters[0];
    if (!winner) continue;
    const idx = countByCluster[winner];
    const nonJudges = SPECIALTY_POOL[winner].filter((p) => !p.isJudge);
    const spec = nonJudges.find((p) => p.domain === facet.domain && !usedHandles.has(`@${winner === "chatgpt" ? "gpt" : winner}-${p.slug}`)) || nonJudges[idx % nonJudges.length];
    addW(
      makeWorkerDef(winner, spec, idx, {
        isMaster: idx === 0,
        isJudge: false,
        domain: facet.domain,
        task: facet.focus,
      })
    );
  }

  for (const cli of cliClusters) {
    if (countByCluster[cli] === 0) {
      addW(
        makeWorkerDef(cli, SPECIALTY_POOL[cli][0], 0, {
          isMaster: true,
          isJudge: false,
          task: "Contre-proposition technique et alternatives",
        })
      );
    }
  }

  if (project.autoJudge && cliClusters.length >= 1) {
    for (const cli of cliClusters) {
      const judgeSpec = SPECIALTY_POOL[cli].find((p) => p.isJudge);
      if (judgeSpec) {
        addW(makeWorkerDef(cli, judgeSpec, countByCluster[cli], { isMaster: false, isJudge: true }));
      }
    }
  }

  return out;
}

async function runPool(items, concurrency, workerFn) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await workerFn(items[i], i);
    }
  });
  await Promise.all(runners);
  return results;
}

const DEFAULT_ROLES = {
  gemini: "Orchestrateur & Architecte Système",
  chatgpt: "Stratège Algo & Red-Team Critique",
  claude: "Artisan Code & Auditeur Sécurité",
};

function resolveDataDir() {
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith("--data-dir=")) {
      const val = arg.slice("--data-dir=".length).trim();
      if (val && !val.includes("${PLUGIN_DATA}")) return val;
    }
  }
  return path.join(PLUGIN_ROOT, "data");
}

const DATA_DIR = resolveDataDir();
const CONFIG_FILE = path.join(DATA_DIR, "projects.json");
const RUNS_DIR = path.join(DATA_DIR, "runs");
const ACTIVE_SESSION_FILE = path.join(DATA_DIR, "active_session.json");

function saveActiveSessionPointer(sessionId, cwd = "") {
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

function resolveEffectiveSessionId(explicitSessionId) {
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

let cachedStatus = null;
let cachedStatusAt = 0;

function logErr(...args) {
  process.stderr.write(`[teammates] ${args.join(" ")}\n`);
}

function sendJson(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function normalizePathKey(p) {
  if (!p) return "";
  return path.resolve(p).replace(/\\/g, "/").toLowerCase().replace(/\/+$/, "");
}

function cloneDefaultMatrix() {
  return JSON.parse(JSON.stringify(DEFAULT_SKILL_MATRIX));
}

function sanitizeSkillMatrix(raw) {
  const out = cloneDefaultMatrix();
  if (!raw || typeof raw !== "object") return out;
  for (const agent of ALL_AGENTS) {
    if (!raw[agent] || typeof raw[agent] !== "object") continue;
    for (const d of DOMAINS) {
      const v = Number(raw[agent][d.id]);
      if (Number.isFinite(v)) {
        out[agent][d.id] = Math.max(35, Math.min(99, Math.round(v)));
      }
    }
  }
  return out;
}

function sanitizeTierModels(rawTier, legacyModels) {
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

function defaultProject(name = "Global", projectPath = "") {
  return {
    id: crypto.randomUUID(),
    name,
    path: projectPath,
    members: { gemini: true, chatgpt: true, claude: true },
    leader: "gemini",
    geminiZeroToken: false,
    execMode: "auto", // "auto" | "swarm" | "normal"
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
    loadStrategy: "smart_balance", // "smart_balance" | "handoff_preserve" | "eco_upstream"
    failover: true,
    failoverOrder: ["claude", "chatgpt", "gemini"],
    crossReview: true,
    allowReadTools: false,
    allowWrite: false,
    instructions: "",
    memory: [
      {
        id: crypto.randomUUID(),
        title: "Standard Qualité",
        tag: "convention",
        content: "Privilégier un code lisible, typé, modulaire et vérifié par revue croisée.",
        createdAt: new Date().toISOString(),
      },
    ],
    skillMatrix: cloneDefaultMatrix(),
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeProject(proj, existing = null) {
  const base = existing || defaultProject(proj.name || "Nouveau projet", proj.path || "");
  const members = {
    gemini: proj.members?.gemini ?? base.members?.gemini ?? true,
    chatgpt: proj.members?.chatgpt ?? base.members?.chatgpt ?? true,
    claude: proj.members?.claude ?? base.members?.claude ?? true,
  };
  if (!members.gemini && !members.chatgpt && !members.claude) {
    members.gemini = true;
  }
  const activeMembers = ALL_AGENTS.filter((a) => members[a]);
  let leader = ALL_AGENTS.includes(proj.leader) ? proj.leader : base.leader;
  if (!members[leader]) leader = activeMembers[0];

  const rawOrder = Array.isArray(proj.failoverOrder)
    ? proj.failoverOrder
    : base.failoverOrder || ["claude", "chatgpt", "gemini"];
  const failoverOrder = [
    ...rawOrder.filter((a) => ALL_AGENTS.includes(a)),
    ...ALL_AGENTS.filter((a) => !rawOrder.includes(a)),
  ];

  const mode = VALID_MODES.includes(proj.mode)
    ? proj.mode
    : VALID_MODES.includes(base.mode)
      ? base.mode
      : "multiswarm";

  const effort = VALID_EFFORTS.includes(proj.effort)
    ? proj.effort
    : VALID_EFFORTS.includes(base.effort)
      ? base.effort
      : "medium";

  const thresholdRaw = Number(proj.qualityThreshold ?? base.qualityThreshold ?? 8.0);
  const qualityThreshold = Number.isFinite(thresholdRaw)
    ? Math.max(5.0, Math.min(9.8, Math.round(thresholdRaw * 10) / 10))
    : 8.0;

  const memorySrc = Array.isArray(proj.memory)
    ? proj.memory
    : Array.isArray(base.memory)
      ? base.memory
      : [];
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

  const execMode = VALID_EXEC_MODES.includes(proj.execMode)
    ? proj.execMode
    : VALID_EXEC_MODES.includes(base.execMode)
      ? base.execMode
      : "auto";

  let cleanName = String(proj.name ?? base.name ?? "Global").trim() || "Global";
  let cleanPath = String(proj.path ?? base.path ?? "").trim();
  // Migrate legacy hardcoded "chocapic" default profile to clean "Global" profile
  if (cleanName.toLowerCase() === "chocapic") {
    cleanName = "Global";
    cleanPath = "";
  }

  return {
    id: existing?.id || proj.id || crypto.randomUUID(),
    name: cleanName,
    path: cleanPath,
    members,
    leader,
    geminiZeroToken:
      typeof proj.geminiZeroToken === "boolean" ? proj.geminiZeroToken : (base.geminiZeroToken ?? false),
    execMode,
    mode,
    autoAssign: typeof proj.autoAssign === "boolean" ? proj.autoAssign : (base.autoAssign ?? true),
    autoJudge: typeof proj.autoJudge === "boolean" ? proj.autoJudge : (base.autoJudge ?? true),
    autoAdapt: typeof proj.autoAdapt === "boolean" ? proj.autoAdapt : (base.autoAdapt ?? true),
    qualityThreshold,
    includeWorkspaceContext:
      typeof proj.includeWorkspaceContext === "boolean"
        ? proj.includeWorkspaceContext
        : (base.includeWorkspaceContext ?? true),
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
        : base.selectedTarget || {
            id: "team:auto",
            group: "team",
            provider: "team",
            model: "auto",
            label: "Teammates Auto",
            effort,
          },
    effort,
    loadStrategy: VALID_LOAD_STRATEGIES.includes(proj.loadStrategy)
      ? proj.loadStrategy
      : VALID_LOAD_STRATEGIES.includes(base.loadStrategy)
        ? base.loadStrategy
        : "smart_balance",
    failover: typeof proj.failover === "boolean" ? proj.failover : (base.failover ?? true),
    failoverOrder,
    crossReview: typeof proj.crossReview === "boolean" ? proj.crossReview : (base.crossReview ?? true),
    allowReadTools:
      typeof proj.allowReadTools === "boolean" ? proj.allowReadTools : (base.allowReadTools ?? false),
    allowWrite: typeof proj.allowWrite === "boolean" ? proj.allowWrite : (base.allowWrite ?? false),
    instructions: String(proj.instructions ?? base.instructions ?? "").trim(),
    memory,
    skillMatrix: sanitizeSkillMatrix(proj.skillMatrix ?? base.skillMatrix),
    updatedAt: new Date().toISOString(),
  };
}

function defaultHealth() {
  return {
    gemini: { status: "ok", until: null, reason: null, updatedAt: null },
    chatgpt: { status: "ok", until: null, reason: null, updatedAt: null },
    claude: { status: "ok", until: null, reason: null, updatedAt: null },
  };
}

function defaultUsageStats() {
  return {
    chatgpt: { calls: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, lastModel: null, lastCallAt: null, events5h: [], window5hUnits: 0, pressure5hPct: 0 },
    claude: { calls: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, lastModel: null, lastCallAt: null, events5h: [], window5hUnits: 0, pressure5hPct: 0 },
  };
}

function estimateQuotaWeight(modelName) {
  const m = String(modelName || "").toLowerCase();
  if (m.includes("opus") || m === "o3") return 3.4;
  if (m.includes("mini") || m.includes("haiku")) return 0.35;
  if (m.includes("codex")) return 0.75;
  return 1.0;
}

function normalizeUsageStats(raw) {
  const base = defaultUsageStats();
  if (!raw || typeof raw !== "object") return base;
  const cutoff = Date.now() - FIVE_HOURS_MS;
  for (const k of ["chatgpt", "claude"]) {
    const s = raw[k];
    if (!s || typeof s !== "object") continue;
    const events5h = Array.isArray(s.events5h)
      ? s.events5h.filter((e) => e && Number(e.ts) > cutoff).slice(-120)
      : [];
    const units = Math.round(events5h.reduce((acc, e) => acc + (Number(e.units) || 1), 0) * 10) / 10;
    base[k] = {
      calls: Number(s.calls) || 0,
      inputTokens: Number(s.inputTokens) || 0,
      outputTokens: Number(s.outputTokens) || 0,
      cachedTokens: Number(s.cachedTokens) || 0,
      totalTokens: Number(s.totalTokens) || 0,
      lastModel: s.lastModel || null,
      lastCallAt: s.lastCallAt || null,
      events5h,
      window5hUnits: units,
      pressure5hPct: Math.min(100, Math.round(units * 4.5)),
    };
  }
  return base;
}

function recordCliUsage(provider, usage) {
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
  const weight = estimateQuotaWeight(usage.actualModel);
  entry.events5h.push({ ts: Date.now(), units: weight, out: Number(usage.outputTokens) || 0 });
  store.usageStats = normalizeUsageStats(store.usageStats);
  saveStore(store);
}

function normalizeHealth(raw) {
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

function atomicWriteJson(filePath, dataObj) {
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

function loadStore() {
  const exists = fs.existsSync(CONFIG_FILE);
  if (exists) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
        if (parsed && Array.isArray(parsed.projects) && parsed.projects.length > 0) {
          const hadLegacyChocapic = parsed.projects.some((p) => String(p?.name || "").toLowerCase() === "chocapic");
          const projects = parsed.projects.map((p) => sanitizeProject(p, p));
          const activeId = projects.some((p) => p.id === parsed.activeProjectId)
            ? parsed.activeProjectId
            : projects[0].id;
          const out = {
            activeProjectId: activeId,
            projects,
            health: normalizeHealth(parsed.health),
            usageStats: normalizeUsageStats(parsed.usageStats),
            history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY) : [],
          };
          if (hadLegacyChocapic) saveStore(out);
          return out;
        }
      } catch (err) {
        if (attempt === 1) logErr("Transient read error on projects.json (preserving disk file):", err.message);
      }
    }
    // Never overwrite an existing projects.json on transient parse failure (@claude-master audit fix)
    const memFallback = defaultProject();
    return {
      activeProjectId: memFallback.id,
      projects: [memFallback],
      health: defaultHealth(),
      usageStats: defaultUsageStats(),
      history: [],
    };
  }
  const initial = defaultProject();
  const store = {
    activeProjectId: initial.id,
    projects: [initial],
    health: defaultHealth(),
    usageStats: defaultUsageStats(),
    history: [],
  };
  saveStore(store);
  return store;
}

function saveStore(store) {
  try {
    atomicWriteJson(CONFIG_FILE, store);
  } catch (err) {
    logErr("Failed to save projects.json:", err.message);
  }
}

// Per-Discussion Live Run Persistence (each conversation has its own isolated Swarm Board & Graph)
function sanitizeSessionId(rawId) {
  const clean = String(rawId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 72);
  return clean || null;
}

function getRunFilePath(sessionId) {
  const sid = sanitizeSessionId(sessionId) || "default";
  return path.join(RUNS_DIR, `${sid}.json`);
}

function loadLiveRun(sessionId) {
  if (!sessionId) return null;
  try {
    const fp = getRunFilePath(sessionId);
    if (fs.existsSync(fp)) {
      const parsed = JSON.parse(fs.readFileSync(fp, "utf8"));
      // Transparently replace legacy opaque "codex-auto" with the real resolved Codex model!
      const realCodex = CLI_DISCOVERY.resolvedDefaults.chatgpt.master;
      if (Array.isArray(parsed?.messages)) {
        for (const msg of parsed.messages) {
          if (msg && msg.actualModel === "codex-auto") msg.actualModel = realCodex;
        }
      }
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function getLockFilePath(sessionId) {
  const sid = sanitizeSessionId(sessionId) || "default";
  return path.join(RUNS_DIR, `${sid}.lock`);
}

function isSessionLeaseAlive(sessionId, maxAgeMs = 40000) {
  try {
    const lp = getLockFilePath(sessionId);
    if (!fs.existsSync(lp)) return false;
    const st = fs.statSync(lp);
    return Date.now() - st.mtimeMs < maxAgeMs;
  } catch {
    return false;
  }
}

function acquireSessionLease(sessionId, ownerId) {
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

function saveLiveRun(run) {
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

function deleteLiveRun(sessionId) {
  if (!sessionId) return;
  for (const fp of [getRunFilePath(sessionId), getLockFilePath(sessionId)]) {
    try {
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    } catch {
      // ignore
    }
  }
}

function listRunSessions() {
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
      .slice(0, 12);
  } catch {
    return [];
  }
}

function getHandle(nodeId, run = null) {
  const fromRun = run?.roster?.find((s) => s.id === nodeId);
  if (fromRun) return fromRun.handle;
  const fromStatic = SUBAGENTS.find((s) => s.id === nodeId);
  if (fromStatic) return fromStatic.handle;
  const slug = String(nodeId || "coord").includes(":") ? String(nodeId).split(":")[1] : String(nodeId || "coord");
  return slug.startsWith("@") ? slug : `@${slug}`;
}

function createOrResumeSwarmRun(project, prompt, detectedDomains, sessionId, resetBoard = false, plannedRoster = []) {
  const sid = sanitizeSessionId(sessionId) || `disc-${crypto.randomUUID().slice(0, 8)}`;
  const prev = !resetBoard ? loadLiveRun(sid) : null;
  if (prev && Array.isArray(prev.messages) && prev.messages.length > 0 && plannedRoster.length > 0) {
    // Replace active visual roster cleanly with THIS mission's team (prevents stale nodes from piling up!)
    prev.status = "running";
    prev.phase = "triage";
    prev.prompt = prompt;
    prev.detectedDomains = detectedDomains;
    prev.roster = plannedRoster;
    const freshStates = {};
    for (const w of plannedRoster) {
      freshStates[w.id] = prev.nodeStates?.[w.id] || { status: "waiting", lastScore: null, taskLabel: w.role, postsCount: 0 };
    }
    prev.nodeStates = freshStates;
    prev.activeEdges = [];
    if (prev.plan?.goal) {
      prev.plan.goal.title = String(prompt || prev.plan.goal.title).replace(/\s+/g, " ").trim().slice(0, 72);
    }
    saveLiveRun(prev);
    return prev;
  }

  const roster = plannedRoster;
  const nodeStates = {};
  for (const sa of roster) {
    nodeStates[sa.id] = {
      status: "waiting",
      lastScore: null,
      taskLabel: sa.role,
      postsCount: 0,
    };
  }
  const shortTitle = String(prompt || "Multi-Swarm Mission")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 72);

  const triageWorkers = roster.filter((w) => w.isMaster).map((w) => w.id);
  const buildWorkers = roster.filter((w) => !w.isJudge && (!w.isMaster || w.cluster !== "gemini")).map((w) => w.id);
  const juryWorkers = roster.filter((w) => w.isJudge).map((w) => w.id);

  const run = {
    runId: crypto.randomUUID(),
    sessionId: sid,
    projectId: project.id,
    projectName: project.name,
    prompt,
    detectedDomains,
    leader: project.leader,
    roster,
    status: "running",
    phase: "triage",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    plan: {
      goal: {
        title: shortTitle,
        line: `${roster.length} agents déployés sur mesure (${detectedDomains.join(" + ")}) · Jury (${project.qualityThreshold}/10).`,
      },
      threads: [
        {
          id: "t-triage",
          title: "Triage & Coordination",
          goal: "Analyser la demande et répartir dynamiquement les sous-tâches.",
          workers: triageWorkers,
          status: "working",
        },
        {
          id: "t-build",
          title: "Exécution Parallèle sur Mesure",
          goal: "Travaux spécialisés par les agents déployés pour cette mission.",
          workers: buildWorkers,
          status: "waiting",
        },
        ...(juryWorkers.length > 0
          ? [
              {
                id: "t-jury",
                title: "Jury Croisé & Auto-Adaptation",
                goal: `Évaluation croisée (seuil ${project.qualityThreshold}/10) et révision V2 automatique.`,
                workers: juryWorkers,
                status: "waiting",
              },
            ]
          : []),
      ],
    },
    nodeStates,
    usageStats: defaultUsageStats(),
    activeEdges: [],
    messages: [],
    finalSynthesis: "",
  };
  saveLiveRun(run);
  return run;
}

function updatePlanThread(run, threadId, status, workers = null) {
  const th = run.plan?.threads?.find((t) => t.id === threadId);
  if (th) {
    th.status = status;
    if (Array.isArray(workers) && workers.length > 0) th.workers = workers;
  }
}

function pushRunEvent(
  run,
  {
    phase,
    from,
    to,
    mentions = [],
    refSeq = null,
    kind,
    title,
    content,
    score = null,
    verdict = null,
    elapsedMs = null,
    usage = null,
    activateEdge = false,
  }
) {
  if (phase) run.phase = phase;
  if (usage && from) {
    const cluster = String(from).split(":")[0];
    if (cluster === "chatgpt" || cluster === "claude") {
      run.usageStats = normalizeUsageStats(run.usageStats);
      const u = run.usageStats[cluster];
      u.calls += 1;
      u.inputTokens += Number(usage.inputTokens) || 0;
      u.outputTokens += Number(usage.outputTokens) || 0;
      u.cachedTokens += Number(usage.cachedTokens) || 0;
      u.totalTokens += Number(usage.totalTokens) || 0;
      if (usage.actualModel) u.lastModel = usage.actualModel;
      u.lastCallAt = new Date().toISOString();
    }
  }
  const targets = Array.from(new Set([to, ...mentions].filter(Boolean)));
  for (const target of targets) {
    const edgeId = from && target ? `${from}->${target}` : null;
    if (!edgeId || from === target) continue;
    const existing = run.activeEdges.find((e) => e.id === edgeId);
    if (existing) {
      existing.kind = kind || existing.kind;
      existing.label = title || existing.label;
      existing.active = activateEdge;
      existing.weight = (existing.weight || 1) + (content ? 1 : 0);
      if (score !== null) existing.lastScore = score;
      existing.updatedAt = Date.now();
    } else {
      run.activeEdges.push({
        id: edgeId,
        from,
        to: target,
        kind: kind || "message",
        label: title || "",
        active: activateEdge,
        weight: 1,
        lastScore: score,
        updatedAt: Date.now(),
      });
    }
  }
  if (content || title) {
    const seq = run.messages.length + 1;
    if (from && run.nodeStates[from]) {
      run.nodeStates[from].postsCount = (run.nodeStates[from].postsCount || 0) + 1;
    }
    const mentionHandles = targets.filter((t) => t !== from).map((t) => getHandle(t, run));
    run.messages.push({
      id: crypto.randomUUID(),
      seq,
      refSeq,
      timestamp: new Date().toISOString(),
      phase: run.phase,
      from,
      fromHandle: getHandle(from, run),
      to,
      toHandle: to ? getHandle(to, run) : null,
      mentions: mentionHandles,
      kind: kind || "message",
      title: title || "",
      content: content || "",
      score,
      verdict,
      elapsedMs,
      tokens: usage?.totalTokens || null,
      outputTokens: usage?.outputTokens || null,
      actualModel: usage?.actualModel || null,
    });
    saveLiveRun(run);
    return seq;
  }
  saveLiveRun(run);
  return null;
}

function setNodeStatus(run, nodeId, status, extra = {}) {
  if (!run.nodeStates[nodeId]) return;
  run.nodeStates[nodeId] = { ...run.nodeStates[nodeId], status, ...extra };
  saveLiveRun(run);
}

function deactivateEdges(run, predicate) {
  for (const e of run.activeEdges) {
    if (!predicate || predicate(e)) e.active = false;
  }
  saveLiveRun(run);
}

function markAgentQuotaLimited(agent, reason) {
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

function markAgentHealthy(agent) {
  if (!ALL_AGENTS.includes(agent)) return;
  const store = loadStore();
  if (store.health[agent]?.status !== "ok") {
    store.health[agent] = { status: "ok", until: null, reason: null, updatedAt: new Date().toISOString() };
    saveStore(store);
  }
}

function isAgentInCooldown(store, agent) {
  const entry = store.health?.[agent];
  if (!entry || entry.status !== "quota_limited") return false;
  const untilMs = entry.until ? Date.parse(entry.until) : 0;
  return untilMs > Date.now();
}

function updateSkillRating(projectId, agent, domainId, scoreOut10) {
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

function recordHistory(entry) {
  const store = loadStore();
  store.history.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...entry,
  });
  store.history = store.history.slice(0, MAX_HISTORY);
  saveStore(store);
}

function resolveProjectForCwd(store, cwd) {
  if (cwd) {
    const key = normalizePathKey(cwd);
    const matched = store.projects.find((p) => p.path && normalizePathKey(p.path) === key);
    if (matched) return matched;
  }
  return store.projects.find((p) => p.id === store.activeProjectId) || store.projects[0];
}

// Workspace Context Snapshot (Git + Top-level files)
function buildWorkspaceSnapshot(cwd) {
  if (!cwd || !fs.existsSync(cwd)) return "";
  const parts = [];
  try {
    const entries = fs
      .readdirSync(cwd, { withFileTypes: true })
      .filter((e) => !e.name.startsWith(".") && e.name !== "node_modules" && e.name !== "dist" && e.name !== "target")
      .slice(0, 28)
      .map((e) => (e.isDirectory() ? `${e.name}/` : e.name));
    if (entries.length > 0) {
      parts.push(`Workspace files (${cwd}): ${entries.join(", ")}`);
    }
  } catch {
    // ignore
  }
  try {
    const gitStatus = spawnSync("git", ["status", "--short"], {
      cwd,
      encoding: "utf8",
      timeout: 2500,
      windowsHide: true,
    });
    if (gitStatus.status === 0 && gitStatus.stdout.trim()) {
      parts.push(`Git status:\n${gitStatus.stdout.trim().split(/\r?\n/).slice(0, 15).join("\n")}`);
    }
  } catch {
    // ignore
  }
  return parts.join("\n");
}

// Domain Detection & Smart Sub-Agent Selection
function detectTaskDomains(promptText) {
  const t = String(promptText || "").toLowerCase();
  const scores = {
    architecture: 1,
    implementation: 2,
    security: 1,
    algorithms: 1,
    frontend_ux: 1,
    debugging: 1,
  };

  if (/architect|structure|design|pattern|schema|system|microservice|plugin|api|module|plan/i.test(t))
    scores.architecture += 4;
  if (/code|implement|create|build|write|refactor|feature|ajout|fonction|script|typescript|python|node/i.test(t))
    scores.implementation += 4;
  if (/secur|sécur|auth|token|vuln|permission|xss|csrf|inject|fiabil|robust|audit|safe/i.test(t))
    scores.security += 5;
  if (/algo|optim|perf|latenc|fast|complexit|scale|cache|concurren|parallel|data/i.test(t))
    scores.algorithms += 4;
  if (/ui|ux|interface|css|style|design|layout|theme|thème|bouton|panneau|visuel|frontend|react|html/i.test(t))
    scores.frontend_ux += 5;
  if (/bug|fix|erreur|error|crash|test|verif|vérif|debug|cassé|issue|fail/i.test(t))
    scores.debugging += 5;

  return Object.entries(scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([id]) => id);
}

function pickSubAgentForCluster(cluster, primaryDomain, secondaryDomain, wantJudge = false) {
  const candidates = SUBAGENTS.filter((s) => s.cluster === cluster);
  if (wantJudge) {
    return candidates.find((s) => s.isJudge) || candidates[candidates.length - 1];
  }
  const nonJudges = candidates.filter((s) => !s.isJudge);
  const exact = nonJudges.find((s) => s.domains[0] === primaryDomain);
  if (exact) return exact;
  const partial = nonJudges.find(
    (s) => s.domains.includes(primaryDomain) || (secondaryDomain && s.domains.includes(secondaryDomain))
  );
  return partial || nonJudges[0];
}

function rankClustersForDomain(project, store, domainId) {
  const stats = normalizeUsageStats(store?.usageStats);
  const strat = project?.loadStrategy || "smart_balance";
  return ALL_AGENTS.filter((a) => project.members[a])
    .map((a) => {
      const base = project.skillMatrix?.[a]?.[domainId] ?? DEFAULT_SKILL_MATRIX[a][domainId];
      const cooldownPenalty = isAgentInCooldown(store, a) ? 55 : 0;
      // Dynamic 5h load-balancing penalty: automatically shifts tasks to the fresher AI (e.g. ChatGPT when Claude has worked heavily)
      const units5h = stats[a]?.window5hUnits || 0;
      const loadPenalty = strat === "handoff_preserve" ? 0 : Math.min(28, Math.round(units5h * 1.5));
      return { agent: a, rating: base - cooldownPenalty - loadPenalty, rawRating: base, pressure5hPct: stats[a]?.pressure5hPct || 0 };
    })
    .sort((a, b) => b.rating - a.rating);
}

function fileExists(p) {
  try {
    return Boolean(p) && fs.existsSync(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function findInPath(command) {
  const finder = IS_WIN ? "where.exe" : "which";
  const res = spawnSync(finder, [command], { encoding: "utf8", windowsHide: true });
  if (res.status === 0 && res.stdout) {
    const lines = res.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (IS_WIN) {
      const exe = lines.find((l) => /\.exe$/i.test(l) && fileExists(l));
      if (exe) return exe;
      const cmd = lines.find((l) => /\.(cmd|bat)$/i.test(l) && fileExists(l));
      if (cmd) return cmd;
    }
    const valid = lines.find((l) => fileExists(l));
    if (valid) return valid;
  }
  return null;
}

function resolveBinary(which) {
  const envKey = which === "claude" ? "CLAUDE_BIN" : "CODEX_BIN";
  if (process.env[envKey] && fileExists(process.env[envKey])) {
    return process.env[envKey];
  }

  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
  // Prefer direct native binaries (.exe) first on Windows so cmd.exe never drops empty args
  const nativeFirst =
    which === "claude"
      ? IS_WIN
        ? [path.join(home, ".local", "bin", "claude.exe"), path.join(appData, "npm", "claude.exe")]
        : [path.join(home, ".local", "bin", "claude")]
      : IS_WIN
        ? [path.join(home, ".local", "bin", "codex.exe")]
        : [path.join(home, ".local", "bin", "codex")];

  for (const candidate of nativeFirst) {
    if (fileExists(candidate)) return candidate;
  }

  const fromPath = findInPath(which);
  if (fromPath) return fromPath;

  const fallbacks =
    which === "claude"
      ? IS_WIN
        ? [path.join(appData, "npm", "claude.cmd")]
        : ["/usr/local/bin/claude", "/opt/homebrew/bin/claude"]
      : IS_WIN
        ? [path.join(appData, "npm", "codex.cmd")]
        : ["/usr/local/bin/codex", "/opt/homebrew/bin/codex"];

  for (const candidate of fallbacks) {
    if (fileExists(candidate)) return candidate;
  }
  return null;
}

function buildSubscriptionEnv() {
  const env = { ...process.env };
  delete env.OPENAI_API_KEY;
  delete env.ANTHROPIC_API_KEY;
  return env;
}

function spawnCli(binPath, args, { input = "", cwd, timeoutSec = DEFAULT_TIMEOUT_SEC } = {}) {
  return new Promise((resolve) => {
    const start = Date.now();
    const isCmdShim = IS_WIN && /\.(cmd|bat)$/i.test(binPath);
    const command = isCmdShim ? process.env.ComSpec || "cmd.exe" : binPath;
    const finalArgs = isCmdShim ? ["/d", "/s", "/c", binPath, ...args] : args;

    const child = spawn(command, finalArgs, {
      cwd: cwd && fs.existsSync(cwd) ? cwd : undefined,
      env: buildSubscriptionEnv(),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGTERM");
      } catch {
        // ignore
      }
      setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          // ignore
        }
      }, 3000);
    }, Math.max(5, timeoutSec) * 1000);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({
        ok: false,
        code: -1,
        stdout,
        stderr: `${stderr}\n${err.message}`.trim(),
        elapsedMs: Date.now() - start,
        timedOut,
      });
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        ok: !timedOut && code === 0,
        code: code ?? -1,
        stdout,
        stderr,
        elapsedMs: Date.now() - start,
        timedOut,
      });
    });

    if (input) {
      child.stdin.write(input, "utf8");
    }
    child.stdin.end();
  });
}

function stripCodexWarnings(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("WARNING:"))
    .join("\n")
    .trim();
}

async function getVersion(binPath) {
  if (!binPath) return null;
  const res = await spawnCli(binPath, ["--version"], { timeoutSec: 12 });
  const clean = stripCodexWarnings(res.stdout || res.stderr);
  const lines = clean.split(/\r?\n/).filter(Boolean);
  return lines[lines.length - 1] || (res.ok ? "installed" : null);
}

async function checkCodexAuth(binPath) {
  if (!binPath) return { loggedIn: false, label: "Non installé" };
  const res = await spawnCli(binPath, ["login", "status"], { timeoutSec: 12 });
  const clean = stripCodexWarnings(res.stdout || res.stderr);
  if (/logged in/i.test(clean)) {
    return { loggedIn: true, label: clean };
  }
  return { loggedIn: false, label: clean || "Non connecté (`codex login`)" };
}

async function checkClaudeAuth(binPath) {
  if (!binPath) return { loggedIn: false, label: "Non installé" };
  const res = await spawnCli(binPath, ["auth", "status"], { timeoutSec: 12 });
  const raw = (res.stdout || "").trim();
  try {
    const data = JSON.parse(raw);
    if (data && data.loggedIn) {
      const plan = data.subscriptionType ? ` (${data.subscriptionType})` : "";
      const method = data.authMethod || "claude.ai";
      return { loggedIn: true, label: `Connecté · ${method}${plan}` };
    }
  } catch {
    if (/logged\s*in/i.test(raw)) {
      return { loggedIn: true, label: "Connecté" };
    }
  }
  return { loggedIn: false, label: "Non connecté (`claude auth login`)" };
}

function classifyError(text, timedOut = false) {
  if (timedOut) return "timeout";
  if (/not logged in|please run \/login|auth login|unauthorized|sign in|authentication/i.test(text)) {
    return "auth";
  }
  if (
    /rate[\s_-]?limit|usage[\s_-]?limit|quota|429|too many requests|limit reached|\d+[\s-]?hour limit|hit your (?:[\w-]+\s+)*limit|resets \d|out of (tokens|credits|usage)|credit balance|exhausted|overloaded|capacity|try again (later|in \d)|token limit|insufficient_quota/i.test(
      text
    )
  ) {
    return "quota";
  }
  return "other";
}

function formatMemoryBlock(project) {
  if (!project?.memory || project.memory.length === 0) return "";
  const items = project.memory
    .slice(0, 12)
    .map((m) => `- [${m.tag}] ${m.title}: ${m.content}`)
    .join("\n");
  return `Shared Project Memory (${project.name}):\n${items}`;
}

function formatPrompt(prompt, context, roleHeader = "") {
  const parts = [];
  if (roleHeader) parts.push(roleHeader);
  if (context && context.trim()) parts.push(`Context:\n${context.trim()}`);
  parts.push(`Mission:\n${prompt.trim()}`);
  return parts.join("\n\n");
}

function buildRoleHeader(agent, project, subAgent = null) {
  if (!project) return "";
  const active = ALL_AGENTS.filter((a) => project.members[a]).map(
    (a) => `${AGENT_LABELS[a]} (${project.roles?.[a] || DEFAULT_ROLES[a]})`
  );
  const isLeader = project.leader === agent;
  const subTitle = subAgent ? `${subAgent.name} — ${subAgent.role}` : project.roles?.[agent] || DEFAULT_ROLES[agent];
  const lines = [
    `[Teammates Multi-Swarm | Project: ${project.name} | Leader: ${AGENT_LABELS[project.leader]}]`,
    `[Active Clusters: ${active.join(" | ")}]`,
    `You are operating as sub-agent "${subTitle}" inside the ${AGENT_LABELS[agent]} swarm.`,
    isLeader
      ? "Your cluster directs overall architectural coherence. Be decisive, structured, and concrete."
      : `Collaborate with high precision alongside ${AGENT_LABELS[project.leader]}'s cluster. Deliver high-signal engineering work.`,
  ];
  if (project.instructions) {
    lines.push(`Project Instructions:\n${project.instructions}`);
  }
  const mem = formatMemoryBlock(project);
  if (mem) lines.push(mem);
  return lines.join("\n");
}

function resolveTierModel(cluster, tier, project, agentOverride = null, store = null) {
  const isMaster = tier === "master";
  const isJudge = Boolean(agentOverride?.isJudge);
  const strat = project?.loadStrategy || "smart_balance";
  const stats = normalizeUsageStats(store?.usageStats);
  const pressure = stats[cluster]?.pressure5hPct || 0;
  const defs = CLI_DISCOVERY.resolvedDefaults;

  const overrideModel = String(agentOverride?.assignedModel || "").trim();
  const overrideEffort = String(agentOverride?.assignedEffort || "").trim();
  const raw = overrideModel && overrideModel !== "auto"
    ? overrideModel
    : String(project?.tierModels?.[cluster]?.[isMaster ? "master" : "worker"] || "auto").trim();

  if (raw && raw !== "auto") {
    const eff = VALID_EFFORTS.includes(overrideEffort) ? overrideEffort : isMaster ? "high" : project?.effort || "medium";
    const catItem = MODEL_CATALOG.find((m) => m.model === raw);
    return {
      model: cluster === "gemini" ? undefined : raw,
      displayModel: catItem?.label || raw,
      effort: eff,
      badge: catItem?.label || raw,
      isAuto: false,
    };
  }

  // Always expose the EXACT underlying model chosen behind Auto!
  if (cluster === "claude") {
    if (strat === "eco_upstream" || pressure >= 35) {
      return isMaster
        ? { model: defs.claude.masterEco, displayModel: defs.claude.masterEcoLabel, effort: "medium", badge: `Auto · ${defs.claude.masterEcoLabel}`, isAuto: true }
        : { model: defs.claude.judge, displayModel: defs.claude.judgeLabel, effort: "low", badge: `Auto · ${defs.claude.judgeLabel}`, isAuto: true };
    }
    if (strat === "smart_balance") {
      if (isJudge || !isMaster) {
        const m = isJudge ? defs.claude.judge : defs.claude.worker;
        const lbl = isJudge ? defs.claude.judgeLabel : defs.claude.workerLabel;
        return { model: m, displayModel: lbl, effort: "medium", badge: `Auto · ${lbl}`, isAuto: true };
      }
      return { model: defs.claude.master, displayModel: defs.claude.masterLabel, effort: "medium", badge: `Auto · ${defs.claude.masterLabel}`, isAuto: true };
    }
    return isMaster
      ? { model: defs.claude.master, displayModel: defs.claude.masterLabel, effort: "high", badge: `Auto · ${defs.claude.masterLabel}`, isAuto: true }
      : { model: defs.claude.worker, displayModel: defs.claude.workerLabel, effort: "medium", badge: `Auto · ${defs.claude.workerLabel}`, isAuto: true };
  }

  if (cluster === "chatgpt") {
    if (strat === "eco_upstream" || pressure >= 45) {
      return isMaster
        ? { model: defs.chatgpt.worker, displayModel: defs.chatgpt.workerLabel, effort: "medium", badge: `Auto · ${defs.chatgpt.workerLabel}`, isAuto: true }
        : { model: defs.chatgpt.worker, displayModel: defs.chatgpt.workerLabel, effort: "low", badge: `Auto · ${defs.chatgpt.workerLabel}`, isAuto: true };
    }
    return isMaster
      ? { model: defs.chatgpt.master, displayModel: defs.chatgpt.masterLabel, effort: strat === "smart_balance" ? "medium" : "high", badge: `Auto · ${defs.chatgpt.masterLabel}`, isAuto: true }
      : { model: defs.chatgpt.worker, displayModel: defs.chatgpt.workerLabel, effort: "low", badge: `Auto · ${defs.chatgpt.workerLabel}`, isAuto: true };
  }

  return {
    model: undefined,
    displayModel: defs.gemini.masterLabel,
    effort: VALID_EFFORTS.includes(overrideEffort) ? overrideEffort : project?.effort || "medium",
    badge: `Auto · ${defs.gemini.masterLabel}`,
    isAuto: true,
  };
}

function decideExecMode(project, prompt, overrideExecMode = null) {
  const pref = VALID_EXEC_MODES.includes(overrideExecMode)
    ? overrideExecMode
    : VALID_EXEC_MODES.includes(project?.execMode)
      ? project.execMode
      : "auto";
  if (pref === "swarm" || pref === "normal") return pref;
  const t = String(prompt || "");
  if (
    t.length > 220 ||
    /swarm|architect|secur|sécur|audit|refactor|complet|complexe|système|multi|jury|critique|analyse/i.test(t)
  ) {
    return "swarm";
  }
  return "normal";
}

function isModelUnsupportedError(errText) {
  return /model[\s"'`:_-].*(not[\s_-]?found|invalid|not[\s_-]?supported|unavailable|does not exist|no access|unknown)|invalid[\s_-]?model|not_found_error/i.test(
    String(errText || "")
  );
}

async function askClaude({
  prompt,
  context,
  roleHeader,
  cwd,
  model,
  effort,
  allowTools = false,
  allowWrite = false,
  timeoutSec = DEFAULT_TIMEOUT_SEC,
  _retriedDefault = false,
}) {
  const bin = resolveBinary("claude");
  if (!bin) {
    return {
      ok: false,
      provider: "claude",
      errorKind: "missing",
      error: "Claude Code CLI (`claude`) non installé (`npm install -g @anthropic-ai/claude-code`).",
    };
  }

  const isCmdShim = IS_WIN && /\.(cmd|bat)$/i.test(bin);
  const permMode = allowWrite ? "acceptEdits" : "plan";
  const args = ["-p", "--output-format", "json", "--no-session-persistence", "--permission-mode", permMode];
  if (allowWrite && cwd && fs.existsSync(cwd)) {
    args.push("--tools", "Read,Edit,Write,Glob,Grep");
  } else if (allowTools && cwd && fs.existsSync(cwd)) {
    args.push("--tools", "Read,Glob,Grep");
  } else if (!isCmdShim) {
    args.push("--tools", "");
  }
  if (model) args.push("--model", model);
  if (effort) args.push("--effort", effort === "xhigh" ? "high" : effort);

  const fullPrompt = formatPrompt(prompt, context, roleHeader);
  const res = await spawnCli(bin, args, { input: fullPrompt, cwd, timeoutSec });

  const rawOut = res.stdout.trim();
  let answer = rawOut;
  let parsedJson = null;
  let usage = null;
  if (rawOut.startsWith("{")) {
    try {
      parsedJson = JSON.parse(rawOut);
      if (typeof parsedJson.result === "string") answer = parsedJson.result.trim();
      const u = parsedJson.usage || {};
      const inTok = Number(u.input_tokens) || 0;
      const cacheTok = (Number(u.cache_creation_input_tokens) || 0) + (Number(u.cache_read_input_tokens) || 0);
      const outTok = Number(u.output_tokens) || 0;
      const actualModel = Object.keys(parsedJson.modelUsage || {})[0] || model || "claude-auto";
      usage = {
        inputTokens: inTok,
        cachedTokens: cacheTok,
        outputTokens: outTok,
        totalTokens: inTok + cacheTok + outTok,
        actualModel,
      };
    } catch {
      // fallback to raw stdout
    }
  }

  if (!res.ok || parsedJson?.is_error) {
    const errDetail = (parsedJson?.result || res.stderr || res.stdout || "").trim();
    if (model && !_retriedDefault && isModelUnsupportedError(errDetail)) {
      const retry = await askClaude({
        prompt,
        context,
        roleHeader,
        cwd,
        model: undefined,
        effort,
        allowTools,
        allowWrite,
        timeoutSec,
        _retriedDefault: true,
      });
      if (retry.ok) {
        retry.modelFallbackFrom = model;
      }
      return retry;
    }
    const errorKind = classifyError(errDetail, res.timedOut);
    if (errorKind === "quota") markAgentQuotaLimited("claude", errDetail);
    return {
      ok: false,
      provider: "claude",
      errorKind,
      elapsedMs: res.elapsedMs,
      error: res.timedOut
        ? `Claude a dépassé le délai (${timeoutSec}s).`
        : errorKind === "auth"
          ? `Claude non connecté (\`claude auth login\`). ${errDetail}`
          : errorKind === "quota"
            ? `Claude en limite de quota : ${errDetail}`
            : `Claude CLI erreur (${res.code}) : ${errDetail || "Inconnue"}`,
    };
  }

  if (!usage) {
    const estIn = Math.ceil(fullPrompt.length / 4);
    const estOut = Math.ceil(answer.length / 4);
    usage = { inputTokens: estIn, cachedTokens: 0, outputTokens: estOut, totalTokens: estIn + estOut, actualModel: model || "claude-auto" };
  }
  recordCliUsage("claude", usage);
  markAgentHealthy("claude");
  return {
    ok: true,
    provider: "claude",
    text: answer || "(Réponse vide de Claude)",
    elapsedMs: res.elapsedMs,
    usage,
  };
}

async function askChatGPT({
  prompt,
  context,
  roleHeader,
  cwd,
  model,
  effort,
  allowWrite = false,
  timeoutSec = DEFAULT_TIMEOUT_SEC,
  _retriedDefault = false,
}) {
  const bin = resolveBinary("codex");
  if (!bin) {
    return {
      ok: false,
      provider: "chatgpt",
      errorKind: "missing",
      error: "OpenAI Codex CLI (`codex`) non installé (`npm install -g @openai/codex`).",
    };
  }

  const outFile = path.join(os.tmpdir(), `teammates-codex-${crypto.randomUUID()}.txt`);
  const sandboxMode = allowWrite ? "workspace-write" : "read-only";
  const args = [
    "exec",
    "--skip-git-repo-check",
    "--sandbox",
    sandboxMode,
    "-c",
    'approval_policy="never"',
    "--approvals-reviewer",
    "auto-review",
    "--color",
    "never",
    "--json",
    "-o",
    outFile,
  ];
  if (model) args.push("-m", model);
  if (effort) args.push("--effort", effort === "xhigh" ? "high" : effort);
  if (cwd && fs.existsSync(cwd)) args.push("-C", cwd);
  args.push("-");

  const fullPrompt = formatPrompt(prompt, context, roleHeader);
  const res = await spawnCli(bin, args, { input: fullPrompt, cwd, timeoutSec });

  let answer = "";
  try {
    if (fs.existsSync(outFile)) {
      answer = fs.readFileSync(outFile, "utf8").trim();
    }
  } catch {
    // ignore
  } finally {
    try {
      if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
    } catch {
      // ignore
    }
  }

  let usage = null;
  let jsonMsgText = "";
  for (const line of String(res.stdout || "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      const ev = JSON.parse(trimmed);
      if (ev.type === "item.completed" && ev.item?.type === "agent_message" && ev.item?.text) {
        jsonMsgText = String(ev.item.text).trim();
      } else if (ev.type === "turn.completed" && ev.usage) {
        const inTok = Number(ev.usage.input_tokens) || 0;
        const cacheTok = Number(ev.usage.cached_input_tokens) || 0;
        const outTok = (Number(ev.usage.output_tokens) || 0) + (Number(ev.usage.reasoning_output_tokens) || 0);
        usage = {
          inputTokens: Math.max(0, inTok - cacheTok),
          cachedTokens: cacheTok,
          outputTokens: outTok,
          totalTokens: inTok + outTok,
          actualModel: model || CLI_DISCOVERY.resolvedDefaults.chatgpt.master,
        };
      }
    } catch {
      // ignore non-JSON line
    }
  }

  if (!answer) {
    answer = jsonMsgText || stripCodexWarnings(res.stdout);
  }

  if (!res.ok && !answer) {
    const errDetail = stripCodexWarnings(res.stderr || res.stdout);
    if (model && !_retriedDefault && isModelUnsupportedError(errDetail)) {
      const retry = await askChatGPT({
        prompt,
        context,
        roleHeader,
        cwd,
        model: undefined,
        effort,
        allowWrite,
        timeoutSec,
        _retriedDefault: true,
      });
      if (retry.ok) {
        retry.modelFallbackFrom = model;
      }
      return retry;
    }
    const errorKind = classifyError(errDetail, res.timedOut);
    if (errorKind === "quota") markAgentQuotaLimited("chatgpt", errDetail);
    return {
      ok: false,
      provider: "chatgpt",
      errorKind,
      elapsedMs: res.elapsedMs,
      error: res.timedOut
        ? `ChatGPT (Codex) a dépassé le délai (${timeoutSec}s).`
        : errorKind === "auth"
          ? `ChatGPT non connecté (\`codex login\`). ${errDetail}`
          : errorKind === "quota"
            ? `ChatGPT en limite de quota : ${errDetail}`
            : `Codex CLI erreur (${res.code}) : ${errDetail || "Inconnue"}`,
    };
  }

  if (!usage) {
    const estIn = Math.ceil(fullPrompt.length / 4);
    const estOut = Math.ceil(answer.length / 4);
    usage = { inputTokens: estIn, cachedTokens: 0, outputTokens: estOut, totalTokens: estIn + estOut, actualModel: model || CLI_DISCOVERY.resolvedDefaults.chatgpt.master };
  }
  recordCliUsage("chatgpt", usage);
  markAgentHealthy("chatgpt");
  return {
    ok: true,
    provider: "chatgpt",
    text: answer || "(Réponse vide de ChatGPT)",
    elapsedMs: res.elapsedMs,
    usage,
  };
}

function runSingleCli(provider, opts) {
  if (provider === "claude") return askClaude(opts);
  if (provider === "chatgpt") return askChatGPT(opts);
  return Promise.resolve({ ok: false, provider, errorKind: "other", error: `Unknown CLI provider: ${provider}` });
}

function parseJuryVerdict(rawText, threshold = 8.0) {
  const text = String(rawText || "").trim();
  // Try extracting last JSON object containing "score"
  const jsonMatches = text.match(/\{[\s\S]*?"score"\s*:\s*[\d.]+[\s\S]*?\}/g);
  if (jsonMatches && jsonMatches.length > 0) {
    const candidate = jsonMatches[jsonMatches.length - 1];
    try {
      const parsed = JSON.parse(candidate);
      const score = Math.max(1, Math.min(10, Number(parsed.score) || 7.5));
      const verdict = score >= threshold && parsed.verdict !== "ADAPT" ? "APPROVED" : "ADAPT";
      return {
        score: Math.round(score * 10) / 10,
        verdict,
        strengths: String(parsed.strengths || "").trim(),
        flaws: String(parsed.flaws || "").trim(),
        directive: String(parsed.directive || "").trim(),
        cleanSummary: [
          `**Note : ${Math.round(score * 10) / 10}/10** (${verdict === "APPROVED" ? "VALIDÉ" : "ADAPTATION REQUISE"})`,
          parsed.strengths ? `- **Points forts** : ${parsed.strengths}` : "",
          parsed.flaws ? `- **Points à corriger** : ${parsed.flaws}` : "",
          parsed.directive ? `- **Directive d'adaptation** : ${parsed.directive}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      };
    } catch {
      // fall through
    }
  }
  const numMatch = text.match(/(\d+(?:\.\d+)?)\s*\/\s*10/);
  const score = numMatch ? Math.max(1, Math.min(10, Number(numMatch[1]))) : 8.0;
  const verdict = score >= threshold ? "APPROVED" : "ADAPT";
  return {
    score: Math.round(score * 10) / 10,
    verdict,
    strengths: "",
    flaws: verdict === "ADAPT" ? text.slice(0, 300) : "",
    directive: verdict === "ADAPT" ? "Corriger les faiblesses soulevées par le pair." : "",
    cleanSummary: text,
  };
}

/**
 * Core Multi-Swarm Execution Engine
 * Orchestrates sub-agents across Gemini, ChatGPT, and Claude clusters,
 * recording real-time graph edges, peer jury evaluations, and auto-adaptations.
 */
function detectTargetedSubAgent(promptText, candidates = SUBAGENTS) {
  const text = String(promptText || "").trim();
  if (/(^|\s)@all\b/i.test(text)) return null;
  const pool = [...candidates, ...SUBAGENTS];
  const seen = new Set();
  const mentioned = [];
  for (const sa of pool) {
    if (seen.has(sa.handle)) continue;
    seen.add(sa.handle);
    const escaped = sa.handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(^|\\s)${escaped}\\b`, "i").test(text)) {
      mentioned.push(sa);
    }
  }
  const cliMentioned = mentioned.filter((s) => s.cluster !== "gemini");
  const distinctClusters = new Set(cliMentioned.map((s) => s.cluster));
  return cliMentioned.length === 1 && distinctClusters.size === 1 ? cliMentioned[0] : null;
}

function buildPriorBoardDigest(run) {
  if (!run || !Array.isArray(run.messages) || run.messages.length === 0) return "";
  const recent = run.messages
    .filter((m) => m.content && ["deliverable", "adapted", "final", "verdict", "proposal"].includes(m.kind))
    .slice(-4);
  if (recent.length === 0) return "";
  return (
    "Historique récent du Swarm dans cette discussion :\n" +
    recent.map((m) => `[#${m.seq} ${m.fromHandle}]: ${String(m.content).slice(0, 420)}`).join("\n---\n")
  );
}

async function executeMultiSwarmMission({
  project,
  prompt,
  context = "",
  geminiView = "",
  requestedWorkers = null,
  cwd,
  sessionId = null,
  resetBoard = false,
  execModeOverride = null,
  timeoutSec = DEFAULT_TIMEOUT_SEC,
  existingRun = null,
  isBackground = false,
}) {
  const sidLock = sanitizeSessionId(sessionId || existingRun?.sessionId) || `disc-${crypto.randomUUID().slice(0, 8)}`;
  const ownerTag = crypto.randomUUID().slice(0, 8);
  const releaseLease = acquireSessionLease(sidLock, ownerTag);
  if (!releaseLease && !resetBoard) {
    const current = loadLiveRun(sidLock);
    if (current) {
      return {
        run: current,
        reportText: `Mission déjà en cours sur la session \`${sidLock}\` (bail actif inter-processus).`,
        allCliFailed: false,
      };
    }
  }
  let keepLeaseForBgAdapt = false;
  try {
  const startAll = Date.now();
  const store = loadStore();
  const effectiveCwd = cwd || (project?.path && fs.existsSync(project.path) ? project.path : undefined);
  const [primaryDomain, secondaryDomain] = detectTaskDomains(prompt);
  const resolvedExecMode = decideExecMode(project, prompt, execModeOverride);

  const geminiZero = Boolean(project.geminiZeroToken) || !project.members.gemini || (!geminiView && !Array.isArray(requestedWorkers) && project.leader === "gemini");
  const promotedCliLeader =
    project.failoverOrder.find((a) => a !== "gemini" && project.members[a] && !isAgentInCooldown(store, a)) ||
    project.failoverOrder.find((a) => a !== "gemini" && project.members[a]) ||
    "claude";
  const effectiveLeader = project.leader === "gemini" && geminiZero ? promotedCliLeader : project.leader;

  const prevRun = !resetBoard ? existingRun || loadLiveRun(sessionId) : null;
  const targetedFromPrev = detectTargetedSubAgent(prompt, prevRun?.roster || []);

  const plannedRoster = targetedFromPrev
    ? [
        makeWorkerDef(effectiveLeader, SPECIALTY_POOL[effectiveLeader][0], 0, { isMaster: true }),
        targetedFromPrev,
      ]
    : planDynamicRoster({
        prompt,
        project,
        store,
        resolvedExecMode,
        requestedWorkers,
        geminiView,
        effectiveLeader,
      });

  const priorDigestPreview = !resetBoard ? buildPriorBoardDigest(prevRun) : "";
  const run =
    existingRun ||
    createOrResumeSwarmRun(project, prompt, [primaryDomain, secondaryDomain], sessionId, resetBoard, plannedRoster);
  run.execMode = resolvedExecMode;

  const wsSnapshot = project.includeWorkspaceContext ? buildWorkspaceSnapshot(effectiveCwd) : "";
  const fullContext = [wsSnapshot, priorDigestPreview, context].filter(Boolean).join("\n\n");

  const rankingPrimary = rankClustersForDomain(project, store, primaryDomain);
  const domainLead = project.autoAssign && rankingPrimary[0] ? rankingPrimary[0].agent : effectiveLeader;

  const roster = run.roster || plannedRoster;
  const coordNode =
    roster.find((s) => s.cluster === effectiveLeader && s.isMaster) ||
    roster.find((s) => s.isMaster) ||
    roster[0];
  setNodeStatus(run, coordNode.id, "working", { taskLabel: `Mode ${resolvedExecMode.toUpperCase()} · Triage` });

  if (targetedFromPrev && project.members[targetedFromPrev.cluster]) {
    const targetedSa = roster.find((s) => s.handle === targetedFromPrev.handle) || targetedFromPrev;
    const reqSeq = pushRunEvent(run, {
      phase: "execute",
      from: coordNode.id,
      to: targetedSa.id,
      mentions: [targetedSa.id],
      kind: "assign",
      title: `Appel ciblé ${targetedSa.handle}`,
      content: `${targetedSa.handle} — Intervention ciblée sur le Board (0 token sur les agents au repos).`,
      activateEdge: true,
    });
    const tier = targetedSa.isMaster ? "master" : "worker";
    const tierCfg = resolveTierModel(targetedSa.cluster, tier, project);
    setNodeStatus(run, targetedSa.id, "working", { taskLabel: `${tierCfg.badge} · Réponse ciblée` });
    let tRes = await runSingleCli(targetedSa.cluster, {
      prompt,
      context: fullContext,
      roleHeader: buildRoleHeader(targetedSa.cluster, project, targetedSa),
      cwd: effectiveCwd,
      model: tierCfg.model,
      effort: tierCfg.effort,
      allowTools: project.allowReadTools && !targetedSa.isJudge,
      allowWrite: project.allowWrite,
      timeoutSec,
    });
    deactivateEdges(run);
    setNodeStatus(run, targetedSa.id, "waiting", { taskLabel: "Waiting on board" });
    setNodeStatus(run, coordNode.id, "waiting", { taskLabel: "Waiting on board" });
    if (tRes.ok) {
      pushRunEvent(run, {
        phase: "done",
        from: targetedSa.id,
        to: coordNode.id,
        mentions: [coordNode.id],
        refSeq: reqSeq,
        kind: "deliverable",
        title: `Réponse de ${targetedSa.handle} (re: #${reqSeq})`,
        content: tRes.text,
        elapsedMs: tRes.elapsedMs,
        usage: tRes.usage,
      });
    }
    run.phase = "done";
    run.status = tRes.ok ? "completed" : "failed";
    run.finishedAt = new Date().toISOString();
    run.finalSynthesis = tRes.ok ? tRes.text : tRes.error;
    saveLiveRun(run);
    return { run, reportText: run.finalSynthesis, allCliFailed: !tRes.ok };
  }

  // Partition dynamic roster for THIS mission
  const geminiWorkers = plannedRoster.filter((w) => w.cluster === "gemini");
  const cliExecWorkers = plannedRoster.filter((w) => w.cluster !== "gemini" && !w.isJudge);
  const cliJudgeWorkers = plannedRoster.filter((w) => w.cluster !== "gemini" && w.isJudge);

  const countSummary = ALL_AGENTS.map((a) => {
    const n = plannedRoster.filter((w) => w.cluster === a).length;
    return n > 0 ? `${n} ${AGENT_LABELS[a]}` : null;
  })
    .filter(Boolean)
    .join(" + ");

  const domainLabel1 = DOMAINS.find((d) => d.id === primaryDomain)?.label || primaryDomain;
  const domainLabel2 = DOMAINS.find((d) => d.id === secondaryDomain)?.label || secondaryDomain;
  const relayLeadNote =
    project.leader === "gemini" && effectiveLeader !== "gemini"
      ? ` ⚡ **Direction autonome (0 token Gemini)** : **${coordNode.handle}** prend la direction.`
      : "";

  const allTargets = cliExecWorkers.map((w) => w.id);
  const triageSeq = pushRunEvent(run, {
    phase: "triage",
    from: coordNode.id,
    to: allTargets[0] || coordNode.id,
    mentions: allTargets,
    kind: "assign",
    title: `Déploiement sur mesure : ${countSummary} (${plannedRoster.length} agents)`,
    content: `${allTargets.map((id) => getHandle(id, run)).join(" ")} — Domaines : **${domainLabel1}** · **${domainLabel2}**. Équipe déployée dynamiquement : **${countSummary}**.${relayLeadNote}`,
    activateEdge: true,
  });

  // Post all Gemini worker views (supports 1..N Gemini workers!)
  const geminiNotes = [];
  let lastGeminiSeq = null;
  for (const gw of geminiWorkers) {
    const vText = (gw.view || (gw === geminiWorkers[0] ? geminiView : "") || "").trim();
    if (vText) {
      setNodeStatus(run, gw.id, "waiting", { taskLabel: gw.role });
      lastGeminiSeq = pushRunEvent(run, {
        phase: "execute",
        from: gw.id,
        to: allTargets[0] || coordNode.id,
        mentions: allTargets.slice(0, 3),
        refSeq: triageSeq,
        kind: "proposal",
        title: `${gw.handle} (${gw.name}) — ${gw.role}`,
        content: vText,
      });
      geminiNotes.push(`[${gw.handle} — ${gw.role}]:\n${vText}`);
    } else {
      setNodeStatus(run, gw.id, "waiting", { taskLabel: gw.role });
    }
  }
  updatePlanThread(run, "t-triage", "done");

  const findOrSpawnRelayPartner = (failedCluster, failedWorker) => {
    const altCluster = failedCluster === "claude" ? "chatgpt" : "claude";
    if (!project.members[altCluster] || isAgentInCooldown(store, altCluster)) return null;
    let partner = run.roster.find((x) => x.cluster === altCluster && !x.isJudge && x.id.includes("relais"));
    if (!partner) {
      const prefix = altCluster === "chatgpt" ? "gpt" : "claude";
      partner = {
        id: `${altCluster}:${prefix}-relais`,
        handle: `@${prefix}-relais`,
        cluster: altCluster,
        tier: failedWorker.isMaster ? "master" : "worker",
        isMaster: false,
        isJudge: Boolean(failedWorker.isJudge),
        name: `${AGENT_LABELS[altCluster]} Relais`,
        role: `Relais auto de ${failedWorker.handle}`,
        domains: failedWorker.domains || [primaryDomain],
      };
      run.roster.push(partner);
      run.nodeStates[partner.id] = { status: "waiting", lastScore: null, taskLabel: partner.role, postsCount: 0 };
      saveLiveRun(run);
    }
    return partner;
  };

  const callClusterSubAgent = async (cluster, subAgent, taskPrompt, extraCtx = "", tierOverride = null, allowRelayHandoff = true) => {
    let res;
    if (project.failover && isAgentInCooldown(store, cluster)) {
      setNodeStatus(run, subAgent.id, "relayed", { taskLabel: "Quota cooldown → Relais" });
      res = {
        ok: false,
        provider: cluster,
        errorKind: "quota_cooldown",
        error: store.health[cluster]?.reason || "Pause quota active",
      };
    } else {
      const tier = tierOverride || (subAgent.isMaster || resolvedExecMode === "normal" ? "master" : "worker");
      const tierCfg = resolveTierModel(cluster, tier, project, subAgent, store);
      setNodeStatus(run, subAgent.id, "working", { taskLabel: `${tierCfg.badge} · ${subAgent.role}` });
      res = await runSingleCli(cluster, {
        prompt: taskPrompt,
        context: [fullContext, extraCtx].filter(Boolean).join("\n\n"),
        roleHeader: buildRoleHeader(cluster, project, subAgent),
        cwd: effectiveCwd,
        model: tierCfg.model,
        effort: tierCfg.effort,
        allowTools: project.allowReadTools && !subAgent.isJudge,
        allowWrite: Boolean(project.allowWrite && !subAgent.isJudge),
        timeoutSec,
      });
      res.tierBadge = res.modelFallbackFrom
        ? `${tierCfg.badge} (repli ${res.modelFallbackFrom})`
        : tierCfg.badge;
      setNodeStatus(
        run,
        subAgent.id,
        res.ok ? "waiting" : res.errorKind === "quota" ? "relayed" : "error",
        { taskLabel: res.ok ? res.tierBadge : "Relais activé" }
      );
    }

    // TRUE LIVE BATON HAND-OFF ("passer la main à un agent GPT / Claude"): re-executes immediately on sibling AI!
    if (!res.ok && allowRelayHandoff && project.failover && ["quota", "quota_cooldown", "timeout"].includes(res.errorKind)) {
      const relayPartner = findOrSpawnRelayPartner(cluster, subAgent);
      if (relayPartner) {
        relayedFrom.add(cluster);
        pushRunEvent(run, {
          phase: run.phase,
          from: subAgent.id,
          to: relayPartner.id,
          mentions: [relayPartner.id],
          kind: "relay",
          title: `⚡ Passage de main : ${subAgent.handle} → ${relayPartner.handle}`,
          content: `${relayPartner.handle} prend automatiquement le relais de ${subAgent.handle} (${res.error}).`,
          activateEdge: true,
        });
        const handoffRes = await callClusterSubAgent(
          relayPartner.cluster,
          relayPartner,
          taskPrompt,
          extraCtx,
          tierOverride,
          false
        );
        deactivateEdges(run, (e) => e.from === subAgent.id && e.to === relayPartner.id);
        if (handoffRes.ok) {
          handoffRes.relayedByWorker = relayPartner;
          handoffRes.relayedFromHandle = subAgent.handle;
          return handoffRes;
        }
      }
    }
    return res;
  };

  // PHASE 2: Bounded Parallel Execution across all N spawned CLI specialists!
  run.phase = "execute";
  updatePlanThread(run, "t-build", "working");
  setNodeStatus(run, coordNode.id, "waiting", { taskLabel: "Monitoring board" });

  for (const w of cliExecWorkers) {
    pushRunEvent(run, {
      phase: "execute",
      from: coordNode.id,
      to: w.id,
      kind: "dispatch",
      title: "",
      content: "",
      activateEdge: true,
    });
  }

  const geminiCtxNote = geminiNotes.length > 0 ? `Contributions Essaim Gemini :\n${geminiNotes.join("\n\n")}` : "";
  const relayedFrom = new Set();

  const workRecords = await runPool(cliExecWorkers, 3, async (w) => {
    const focusLine = w.task ? `Périmètre précis qui t'est attribué : ${w.task}.` : `Focus : ${w.role}.`;
    const wPrompt = `${prompt.trim()}\n\n[${w.handle} (${w.name}) — ${focusLine} Sois concret, dense et sans redondance inutile.]`;
    const res = await callClusterSubAgent(w.cluster, w, wPrompt, geminiCtxNote);
    const effectiveWorker = res.relayedByWorker || w;
    const peerJudge = cliJudgeWorkers.find((j) => j.cluster !== effectiveWorker.cluster) || cliJudgeWorkers[0] || coordNode;
    let seq = null;
    if (res.ok) {
      const relayTag = res.relayedFromHandle ? ` (⚡ Relais de ${res.relayedFromHandle})` : "";
      seq = pushRunEvent(run, {
        phase: "execute",
        from: effectiveWorker.id,
        to: peerJudge.id,
        mentions: [peerJudge.id],
        refSeq: lastGeminiSeq || triageSeq,
        kind: "deliverable",
        title: `${effectiveWorker.handle} [${res.tierBadge}]${relayTag} — ${w.role}`,
        content: `${peerJudge.handle} ${res.text}`,
        elapsedMs: res.elapsedMs,
        usage: res.usage,
      });
    } else {
      if (res.errorKind?.startsWith("quota")) relayedFrom.add(w.cluster);
      pushRunEvent(run, {
        phase: "execute",
        from: w.id,
        to: coordNode.id,
        mentions: [coordNode.id],
        refSeq: triageSeq,
        kind: "relay",
        title: `⚡ Échec sans relais disponible depuis ${w.handle}`,
        content: `${coordNode.handle} ${res.error}`,
      });
    }
    return { worker: effectiveWorker, res, seq, verdict: null, verdictSeq: null, judge: peerJudge };
  });

  deactivateEdges(run);
  updatePlanThread(run, "t-build", "done");

  // PHASE 3: Cross-Swarm Peer Jury across spawned Judges
  const okRecords = workRecords.filter((r) => r.res.ok);
  if (resolvedExecMode === "swarm" && project.autoJudge && cliJudgeWorkers.length > 0 && okRecords.length > 0) {
    run.phase = "jury";
    updatePlanThread(run, "t-jury", "working");

    // Each Judge evaluates the primary deliverable(s) of the opposing cluster!
    const juryTargets = [];
    for (const cluster of ["chatgpt", "claude"]) {
      const clusterRecs = okRecords.filter((r) => r.worker.cluster === cluster);
      if (clusterRecs.length === 0) continue;
      const crossJudge = cliJudgeWorkers.find((j) => j.cluster !== cluster) || cliJudgeWorkers[0];
      if (!crossJudge) continue;
      // Evaluate the lead/first deliverable (and up to 2 per cluster to stay crisp)
      for (const rec of clusterRecs.slice(0, 2)) {
        juryTargets.push({ rec, judge: crossJudge });
      }
    }

    await runPool(juryTargets, 2, async ({ rec, judge }) => {
      pushRunEvent(run, {
        phase: "jury",
        from: judge.id,
        to: rec.worker.id,
        kind: "judge",
        title: "",
        content: "",
        activateEdge: true,
      });
      const jPrompt = [
        `Tu es ${judge.handle} (${judge.name}) de l'essaim ${AGENT_LABELS[judge.cluster]}. Évalue rigoureusement le post #${rec.seq} produit par ${rec.worker.handle} (${rec.worker.role}).`,
        `Demande initiale :\n${prompt.trim()}`,
        `\nLivrable de ${rec.worker.handle} (#${rec.seq}) :\n${rec.res.text}`,
        `\nRéponds de façon concise puis termine OBLIGATOIREMENT par une ligne JSON valide :`,
        `{"score": 8.5, "verdict": "APPROVED", "strengths": "...", "flaws": "...", "directive": "..."}`,
        `(mets "verdict": "ADAPT" si score < ${project.qualityThreshold} ou s'il manque un point critique).`,
      ].join("\n");

      const jRes = await callClusterSubAgent(judge.cluster, judge, jPrompt);
      if (jRes.ok) {
        const v = parseJuryVerdict(jRes.text, project.qualityThreshold);
        rec.verdict = v;
        rec.judge = judge;
        setNodeStatus(run, rec.worker.id, v.verdict === "ADAPT" ? "working" : "waiting", { lastScore: v.score });
        updateSkillRating(project.id, rec.worker.cluster, rec.worker.domains?.[0] || primaryDomain, v.score);
        rec.verdictSeq = pushRunEvent(run, {
          phase: "jury",
          from: judge.id,
          to: rec.worker.id,
          mentions: [rec.worker.id, coordNode.id],
          refSeq: rec.seq,
          kind: "verdict",
          title: `Verdict ${judge.handle} sur #${rec.seq} (${rec.worker.handle}) : ${v.score}/10`,
          content: `${rec.worker.handle} ${coordNode.handle} (re: #${rec.seq})\n${v.cleanSummary}`,
          score: v.score,
          verdict: v.verdict,
          elapsedMs: jRes.elapsedMs,
          usage: jRes.usage,
        });
      }
    });
    deactivateEdges(run);
  }

  // PHASE 4: Automatic Self-Adaptation V2 (offloads to background if sync tool deadline >100s approaches!)
  const runAdaptItems = async (items) => {
    run.phase = "adapt";
    await runPool(items, 2, async (rec) => {
      pushRunEvent(run, {
        phase: "adapt",
        from: rec.worker.id,
        to: rec.judge.id,
        kind: "adapt",
        title: "",
        content: "",
        activateEdge: true,
      });
      const adaptPrompt = [
        `Ton livrable #${rec.seq} a reçu ${rec.verdict.score}/10 par ${rec.judge.handle} (#${rec.verdictSeq}).`,
        `Faiblesses : ${rec.verdict.flaws}`,
        `Directive : ${rec.verdict.directive}`,
        `\nDemande :\n${prompt.trim()}`,
        `\nTon livrable V1 :\n${rec.res.text}`,
        `\nProduis directement la version V2 corrigée et concise.`,
      ].join("\n");
      const aRes = await callClusterSubAgent(rec.worker.cluster, rec.worker, adaptPrompt);
      if (aRes.ok) {
        rec.res = { ...aRes, adapted: true };
        pushRunEvent(run, {
          phase: "adapt",
          from: rec.worker.id,
          to: coordNode.id,
          mentions: [rec.judge.id, coordNode.id],
          refSeq: rec.verdictSeq,
          kind: "adapted",
          title: `V2 Auto-Adaptée par ${rec.worker.handle} (re: #${rec.verdictSeq})`,
          content: `${rec.judge.handle} ${coordNode.handle} ${aRes.text}`,
          elapsedMs: aRes.elapsedMs,
          usage: aRes.usage,
        });
      }
    });
    deactivateEdges(run);
    updatePlanThread(run, "t-jury", "done");
  };

  let deferredBgAdapt = false;
  if (resolvedExecMode === "swarm" && project.autoAdapt) {
    const toAdapt = okRecords.filter((r) => r.verdict?.verdict === "ADAPT");
    if (toAdapt.length > 0) {
      if (!isBackground && Date.now() - startAll > 95000) {
        // Return V1 + Jury immediately before Antigravity's 180s MCP tool timeout, while V2 finishes live on the Board!
        deferredBgAdapt = true;
        keepLeaseForBgAdapt = true;
        void runAdaptItems(toAdapt)
          .finally(() => {
            run.phase = "done";
            run.status = "completed";
            run.finishedAt = new Date().toISOString();
            setNodeStatus(run, coordNode.id, "waiting", { taskLabel: "Waiting on board" });
            deactivateEdges(run);
            saveLiveRun(run);
            if (releaseLease) releaseLease();
          });
      } else {
        await runAdaptItems(toAdapt);
      }
    } else {
      updatePlanThread(run, "t-jury", "done");
    }
  } else {
    updatePlanThread(run, "t-jury", "done");
  }

  // PHASE 5: Final Convergence
  run.phase = "converge";
  const allCliFailed = cliExecWorkers.length > 0 && okRecords.length === 0;
  let finalSynthesis = "";

  if (!allCliFailed && effectiveLeader !== "gemini" && okRecords.length >= 2) {
    const leadNode =
      roster.find((s) => s.cluster === effectiveLeader && s.isMaster) ||
      okRecords[0].worker;
    pushRunEvent(run, {
      phase: "converge",
      from: leadNode.id,
      to: coordNode.id,
      kind: "converge",
      title: "",
      content: "",
      activateEdge: true,
    });
    const digestBlocks = okRecords
      .map(
        (r) =>
          `### ${r.worker.handle} (${r.worker.role})${r.res.adapted ? " [V2 adaptée]" : ""}${r.verdict ? ` [${r.verdict.score}/10]` : ""} :\n${r.res.text}`
      )
      .join("\n\n");
    const synthPrompt = [
      `En tant que Chef d'équipe (${leadNode.handle}), fusionne les travaux de l'équipe (${countSummary}) en une réponse finale unique, cohérente et actionnable.`,
      `Demande : ${prompt.trim()}`,
      `\nTravaux des spécialistes :\n${digestBlocks}`,
      geminiCtxNote ? `\n${geminiCtxNote}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const synthRes = await callClusterSubAgent(leadNode.cluster, leadNode, synthPrompt, "", "master");
    deactivateEdges(run);
    if (synthRes.ok) {
      finalSynthesis = synthRes.text;
      pushRunEvent(run, {
        phase: "converge",
        from: leadNode.id,
        to: coordNode.id,
        kind: "final",
        title: `Synthèse finale par ${leadNode.handle} [${synthRes.tierBadge || "Master"}]`,
        content: finalSynthesis,
        elapsedMs: synthRes.elapsedMs,
        usage: synthRes.usage,
      });
    }
  }

  const report = [
    `> **Teammates (${resolvedExecMode.toUpperCase()})** · Équipe déployée sur mesure : **${countSummary}** (${plannedRoster.length} agents) · Domaines : \`${primaryDomain}\`, \`${secondaryDomain}\``,
  ];
  if (relayedFrom.size > 0 && project.failover) {
    report.push(`> ⚡ **Relais quota activé** depuis : ${Array.from(relayedFrom).map((a) => AGENT_LABELS[a]).join(", ")}.`);
  }
  for (const gw of geminiWorkers) {
    const vText = (gw.view || (gw === geminiWorkers[0] ? geminiView : "") || "").trim();
    if (vText) report.push("", `## ${gw.handle} — ${gw.role}`, vText);
  }
  for (const r of workRecords) {
    const sc = r.verdict ? ` · Jury : **${r.verdict.score}/10** (${r.verdict.verdict})` : "";
    const ad = r.res.adapted ? " · **V2 Auto-Adaptée**" : "";
    report.push("", `## ${r.worker.handle} (${r.worker.role})${sc}${ad}`, r.res.ok ? r.res.text : `⚠️ ${r.res.error}`);
  }
  if (finalSynthesis) {
    report.push("", `## Synthèse Unifiée (${AGENT_LABELS[effectiveLeader]})`, finalSynthesis);
  }

  const fullReportText = report.join("\n");
  if (!deferredBgAdapt) {
    run.phase = "done";
    run.status = allCliFailed && !(project.failover && !geminiZero) ? "failed" : "completed";
    run.finishedAt = new Date().toISOString();
    setNodeStatus(run, coordNode.id, "waiting", { taskLabel: "Waiting on board" });
    deactivateEdges(run);
  }
  run.finalSynthesis = finalSynthesis || fullReportText;
  saveLiveRun(run);

  const participants = Array.from(
    new Set([
      ...(geminiWorkers.length > 0 && !geminiZero ? ["gemini"] : []),
      ...okRecords.map((r) => r.worker.cluster),
    ])
  );

  const avgScore = (cl) => {
    const scored = okRecords.filter((r) => r.worker.cluster === cl && r.verdict);
    if (!scored.length) return null;
    return Math.round((scored.reduce((s, r) => s + r.verdict.score, 0) / scored.length) * 10) / 10;
  };

  recordHistory({
    projectName: project.name,
    mode: resolvedExecMode,
    domains: [primaryDomain, secondaryDomain],
    electedLead: domainLead,
    rosterCount: plannedRoster.length,
    promptPreview: prompt.slice(0, 100),
    participants,
    scores: { chatgpt: avgScore("chatgpt"), claude: avgScore("claude") },
    adapted: okRecords.some((r) => r.res.adapted),
    leader: effectiveLeader,
    relayedFrom: Array.from(relayedFrom),
    relayedTo: relayedFrom.size > 0 ? participants[0] || "gemini" : null,
    durationMs: Date.now() - startAll,
    ok: run.status === "completed",
  });

  return { run, reportText: fullReportText, allCliFailed };
  } finally {
    if (!keepLeaseForBgAdapt && releaseLease) releaseLease();
  }
}

function maybeAutoResumeStaleRun(liveRun, store) {
  if (!liveRun || liveRun.status !== "running") return liveRun;
  const sid = sanitizeSessionId(liveRun.sessionId);
  if (!sid || isSessionLeaseAlive(sid, 40000)) return liveRun;
  const lastTs = Date.parse(liveRun.updatedAt || liveRun.startedAt || "");
  if (!lastTs || Date.now() - lastTs < 45000) return liveRun;
  if (liveRun.autoResumedCount >= 2) {
    liveRun.status = "completed";
    liveRun.phase = "done";
    saveLiveRun(liveRun);
    return liveRun;
  }
  liveRun.autoResumedCount = (liveRun.autoResumedCount || 0) + 1;
  const project = store.projects.find((p) => p.id === liveRun.projectId) || store.projects[0];
  const coordId = liveRun.roster?.[0]?.id || "claude:claude-master";
  pushRunEvent(liveRun, {
    phase: "execute",
    from: coordId,
    to: coordId,
    kind: "relay",
    title: "⚡ Reprise automatique de la mission après coupure (bail expiré)",
    content: "Teammates a détecté l'expiration du bail d'exécution et reprend automatiquement le relais avec les agents actifs.",
  });
  void executeMultiSwarmMission({
    project: { ...project, geminiZeroToken: true },
    prompt: liveRun.prompt || "Poursuis et finalise la mission en cours.",
    context: buildPriorBoardDigest(liveRun),
    sessionId: sid,
    resetBoard: false,
    existingRun: liveRun,
    isBackground: true,
  }).catch(() => {
    liveRun.status = "failed";
    saveLiveRun(liveRun);
  });
  return liveRun;
}

async function getStatusSnapshot(force = false) {
  if (!force && cachedStatus && Date.now() - cachedStatusAt < STATUS_CACHE_TTL_MS) {
    return cachedStatus;
  }
  const codexBin = resolveBinary("codex");
  const claudeBin = resolveBinary("claude");
  const [codexVer, claudeVer, codexAuth, claudeAuth] = await Promise.all([
    getVersion(codexBin),
    getVersion(claudeBin),
    checkCodexAuth(codexBin),
    checkClaudeAuth(claudeBin),
  ]);

  cachedStatus = {
    gemini: {
      installed: true,
      loggedIn: true,
      authLabel: "Natif Antigravity",
      version: "Built-in",
      ready: true,
    },
    chatgpt: {
      installed: Boolean(codexBin),
      loggedIn: codexAuth.loggedIn,
      authLabel: codexAuth.label,
      version: codexVer,
      path: codexBin,
      ready: Boolean(codexBin) && codexAuth.loggedIn,
    },
    claude: {
      installed: Boolean(claudeBin),
      loggedIn: claudeAuth.loggedIn,
      authLabel: claudeAuth.label,
      version: claudeVer,
      path: claudeBin,
      ready: Boolean(claudeBin) && claudeAuth.loggedIn,
    },
  };
  cachedStatusAt = Date.now();
  return cachedStatus;
}

async function executeDirectModelTurn({
  project,
  prompt,
  context = "",
  directTarget,
  cwd,
  sessionId = null,
  resetBoard = false,
  timeoutSec = DEFAULT_TIMEOUT_SEC,
}) {
  const provider = directTarget?.provider === "chatgpt" ? "chatgpt" : "claude";
  const rawModel = String(directTarget?.model || "auto").trim();
  const modelArg = !rawModel || rawModel === "auto" ? undefined : rawModel;
  const effortArg = VALID_EFFORTS.includes(directTarget?.effort) ? directTarget.effort : project?.effort || "medium";
  const label = directTarget?.label || `${AGENT_LABELS[provider]} (${rawModel})`;
  const sid = resolveEffectiveSessionId(sessionId);
  const effectiveCwd = cwd || (project?.path && fs.existsSync(project.path) ? project.path : undefined);
  const handle = `@${provider === "chatgpt" ? "gpt" : "claude"}-${(rawModel || "auto").replace(/[^a-z0-9]+/gi, "-").toLowerCase().slice(0, 16)}`;
  const workerDef = {
    id: `${provider}:${handle.slice(1)}`,
    handle,
    cluster: provider,
    tier: "master",
    isMaster: true,
    isJudge: false,
    name: label,
    role: `Session directe · Effort ${effortArg}`,
    domains: detectTaskDomains(prompt),
  };

  const prev = !resetBoard ? loadLiveRun(sid) : null;
  const priorDigest = !resetBoard ? buildPriorBoardDigest(prev) : "";
  const wsSnapshot = project.includeWorkspaceContext ? buildWorkspaceSnapshot(effectiveCwd) : "";
  const fullContext = [wsSnapshot, priorDigest, context].filter(Boolean).join("\n\n");

  const run = createOrResumeSwarmRun(project, prompt, workerDef.domains, sid, resetBoard, [workerDef]);
  run.execMode = "direct";
  if (run.plan?.goal) {
    run.plan.goal.title = String(prompt).replace(/\s+/g, " ").trim().slice(0, 72);
    run.plan.goal.line = `Discussion directe sur abonnement ${AGENT_LABELS[provider]} · ${label} (${effortArg}) · 0 token Gemini.`;
  }

  const reqSeq = pushRunEvent(run, {
    phase: "execute",
    from: workerDef.id,
    to: workerDef.id,
    kind: "user_prompt",
    title: `Demande → ${label}`,
    content: prompt,
  });

  setNodeStatus(run, workerDef.id, "working", { taskLabel: `${label} · ${effortArg}` });
  const res = await runSingleCli(provider, {
    prompt,
    context: fullContext,
    roleHeader: `[Direct Model Session via Teammates | Model: ${label} | Project: ${project.name}]\nAnswer directly, thoroughly, and cleanly in the user's language.`,
    cwd: effectiveCwd,
    model: modelArg,
    effort: effortArg,
    allowTools: project.allowReadTools,
    allowWrite: project.allowWrite,
    timeoutSec,
  });

  setNodeStatus(run, workerDef.id, res.ok ? "waiting" : "error", {
    taskLabel: res.ok ? "Prêt sur le Board" : "Erreur CLI",
  });

  if (res.ok) {
    pushRunEvent(run, {
      phase: "done",
      from: workerDef.id,
      to: workerDef.id,
      refSeq: reqSeq,
      kind: "deliverable",
      title: `${label}${res.modelFallbackFrom ? ` (repli depuis ${res.modelFallbackFrom})` : ""}`,
      content: res.text,
      elapsedMs: res.elapsedMs,
      usage: res.usage,
    });
  } else {
    pushRunEvent(run, {
      phase: "done",
      from: workerDef.id,
      to: workerDef.id,
      refSeq: reqSeq,
      kind: "error",
      title: `Erreur ${label}`,
      content: res.error,
    });
  }

  run.phase = "done";
  run.status = res.ok ? "completed" : "failed";
  run.finishedAt = new Date().toISOString();
  run.finalSynthesis = res.ok ? res.text : res.error;
  saveLiveRun(run);
  return { run, reportText: run.finalSynthesis, allCliFailed: !res.ok };
}

function launchOnboardingTerminal(action) {
  const cmds = {
    login_chatgpt: "codex login",
    login_claude: "claude auth login",
    install_chatgpt: "npm install -g @openai/codex && codex login",
    install_claude: "npm install -g @anthropic-ai/claude-code && claude auth login",
  };
  const cmdStr = cmds[action];
  if (!cmdStr) return { ok: false, message: `Action inconnue : ${action}` };

  try {
    if (IS_WIN) {
      const child = spawn("cmd.exe", ["/c", "start", "Teammates CLI Auth", "cmd.exe", "/k", cmdStr], {
        detached: true,
        stdio: "ignore",
        windowsHide: false,
      });
      child.unref();
    } else if (process.platform === "darwin") {
      const appleScript = `tell application "Terminal" to do script "${cmdStr.replace(/"/g, '\\"')}"\ntell application "Terminal" to activate`;
      const child = spawn("osascript", ["-e", appleScript], { detached: true, stdio: "ignore" });
      child.unref();
    } else {
      const terms = ["x-terminal-emulator", "gnome-terminal", "konsole", "xterm"];
      const term = terms.find((t) => findInPath(t));
      if (term) {
        const flag = term === "gnome-terminal" ? "--" : "-e";
        const child = spawn(term, [flag, "sh", "-c", `${cmdStr}; exec sh`], { detached: true, stdio: "ignore" });
        child.unref();
      } else {
        return { ok: false, command: cmdStr, message: `Exécute dans ton terminal : ${cmdStr}` };
      }
    }
    cachedStatus = null;
    return { ok: true, command: cmdStr, message: `Terminal ouvert pour « ${cmdStr} ». Termine la connexion dans ton navigateur puis clique sur Rafraîchir ↻.` };
  } catch (err) {
    return { ok: false, command: cmdStr, message: `Lance dans ton terminal : ${cmdStr} (${err.message})` };
  }
}

async function buildUiState(forceStatus = false, sessionId = null) {
  if (forceStatus) {
    CLI_DISCOVERY = discoverLocalCliModels();
    MODEL_CATALOG = CLI_DISCOVERY.catalog;
  }
  const store = loadStore();
  const status = await getStatusSnapshot(forceStatus);
  const sid = resolveEffectiveSessionId(sessionId);
  const liveRun = maybeAutoResumeStaleRun(loadLiveRun(sid), store);
  return {
    version: SERVER_VERSION,
    sessionId: sid,
    recentSessions: listRunSessions(),
    modelCatalog: MODEL_CATALOG,
    resolvedDefaults: CLI_DISCOVERY.resolvedDefaults,
    subagents: liveRun && Array.isArray(liveRun.roster) ? liveRun.roster : [],
    domains: DOMAINS,
    activeProjectId: store.activeProjectId,
    projects: store.projects,
    health: store.health,
    usageStats: normalizeUsageStats(store.usageStats),
    history: store.history,
    liveRun,
    status,
  };
}

const TOOLS = [
  {
    name: "teammates_open",
    title: "Teammates",
    description:
      "Open or focus the Teammates Swarm panel beside the active conversation (right side pane / aux_pane). ALWAYS pass session_id=<Conversation ID>, watch=true, and tab='board' when launching a Swarm so each conversation displays its own dynamic Swarm side-by-side.",
    inputSchema: {
      type: "object",
      properties: {
        session_id: {
          type: "string",
          description: "Current Antigravity Conversation ID so this discussion gets its own isolated Swarm Board & Graph.",
        },
        cwd: { type: "string", description: "Optional project directory to focus." },
        tab: {
          type: "string",
          enum: ["swarm", "config", "traces", "overview", "board", "members", "graph", "settings"],
          description: "Which view to open ('swarm' for live Triangular Constellation, 'config' for 100% Configuration).",
        },
        watch: {
          type: "boolean",
          description: "Set true when starting a Swarm run so the right pane immediately polls and streams live progress.",
        },
      },
    },
    _meta: {
      ui: { resourceUri: APP_URI },
      "com.google.antigravity/ui": {
        entrypoints: [
          { type: "aux_pane", title: "Teammates", hideFloatingComposer: true },
          { type: "global", title: "Teammates" },
        ],
      },
    },
  },
  {
    name: "teammates_swarm_run",
    description:
      "Launch an Inter-AI Swarm (or Normal direct team) mission scoped to this conversation (`session_id`). Supports targeted `@handle` single-agent wake-ups, automatic Master vs Swarm-Worker model selection, Peer Jury (/10), Auto-Adaptation, and automatic Zero-Gemini-Token leadership failover.",
    inputSchema: {
      type: "object",
      properties: {
        session_id: {
          type: "string",
          description: "Current Antigravity Conversation ID so this conversation's Swarm stays isolated from other discussions.",
        },
        prompt: { type: "string", description: "The mission, engineering task, or `@handle` targeted question." },
        context: { type: "string", description: "Optional self-contained background context or code snippets." },
        gemini_view: {
          type: "string",
          description: "Gemini's own architectural proposal/analysis (leave empty if running autonomously without Gemini tokens).",
        },
        workers: {
          type: "array",
          description:
            "Optional custom dynamic Swarm roster (any ratio of Gemini, ChatGPT, and Claude workers, e.g., 5 Gemini + 2 GPT + 1 Claude or 5 Claude + 4 GPT + 1 Gemini). Omit to let Teammates auto-scale the roster based on task facets.",
          items: {
            type: "object",
            properties: {
              cluster: { type: "string", enum: ["gemini", "chatgpt", "claude"] },
              handle: { type: "string", description: "e.g. '@claude-auth' or '@gpt-perf'" },
              name: { type: "string" },
              role: { type: "string" },
              tier: { type: "string", enum: ["master", "worker"] },
              isJudge: { type: "boolean" },
              task: { type: "string", description: "Focused sub-task assigned to this CLI worker." },
              view: { type: "string", description: "For Gemini workers: Gemini's contribution for this sub-role." },
            },
            required: ["cluster", "role"],
          },
        },
        exec_mode: {
          type: "string",
          enum: ["auto", "swarm", "normal", "direct"],
          description: "Optional execution mode override ('auto', 'swarm', 'normal', or 'direct').",
        },
        direct_target: {
          type: "object",
          description: "When chatting directly 1-on-1 with a specific ChatGPT or Claude subscription model.",
          properties: {
            provider: { type: "string", enum: ["chatgpt", "claude"] },
            model: { type: "string" },
            effort: { type: "string", enum: ["low", "medium", "high", "xhigh"] },
            label: { type: "string" },
          },
        },
        reset_board: {
          type: "boolean",
          description: "If true, clear previous posts in this discussion before starting; default false appends to the discussion's Board.",
        },
        cwd: { type: "string", description: "Optional project folder path." },
        async_ui: {
          type: "boolean",
          description: "Used by the UI app to start in background and stream live node/edge updates via teammates_swarm_state.",
        },
        timeout_sec: { type: "number", description: "Per-step timeout in seconds (default 180)." },
      },
      required: ["prompt"],
    },
  },
  {
    name: "teammates_agent_control",
    description:
      "Interactive live control over individual Swarm agents in the current discussion: change a specific agent's model & thinking effort, add/remove specialist agents dynamically, or send a direct message from yourself or from another agent (e.g. `@gemini-lead -> @claude-master`) straight to a clicked agent.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["set_model", "add_agent", "remove_agent", "message_agent", "spawn_default_team"],
          description: "Agent control operation.",
        },
        session_id: { type: "string" },
        agent_id: { type: "string", description: "Target agent ID (e.g. 'claude:claude-master')." },
        from_id: { type: "string", description: "Sender agent ID (e.g. 'gemini:gemini-master') or 'user'." },
        cluster: { type: "string", enum: ["gemini", "chatgpt", "claude"] },
        name: { type: "string" },
        role: { type: "string" },
        is_judge: { type: "boolean" },
        model: { type: "string" },
        effort: { type: "string", enum: ["low", "medium", "high", "xhigh"] },
        prompt: { type: "string", description: "Direct message or instruction for `message_agent`." },
        cwd: { type: "string" },
        async_ui: { type: "boolean" },
      },
      required: ["action"],
    },
    _meta: {
      ui: { visibility: ["app", "model"] },
    },
  },
  {
    name: "teammates_setup_cli",
    description:
      "Turnkey onboarding helper for connecting ChatGPT (`codex login`) and Claude (`claude auth login`) subscriptions or installing missing CLIs in one click.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["login_chatgpt", "login_claude", "install_chatgpt", "install_claude", "refresh_status"],
          description: "Onboarding action to trigger.",
        },
        session_id: { type: "string" },
      },
      required: ["action"],
    },
    _meta: {
      ui: { visibility: ["app", "model"] },
    },
  },
  {
    name: "teammates_swarm_state",
    description: "Read the live Multi-Swarm graph state, active sub-agent edges, messages, and jury verdicts for a specific conversation session.",
    inputSchema: {
      type: "object",
      properties: {
        session_id: { type: "string", description: "Conversation session ID to read or clear." },
        clear: { type: "boolean", description: "Clear this discussion's live run board." },
      },
    },
    _meta: {
      ui: { visibility: ["app", "model"] },
    },
  },
  {
    name: "teammates_project_config",
    description:
      "Manage per-project Teammates settings, shared project memory (ADR), competence matrix ratings, presets, quota cooldowns, and history.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "get",
            "save",
            "set_active",
            "delete",
            "duplicate",
            "reset_quota",
            "reset_skills",
            "add_memory",
            "delete_memory",
            "clear_history",
          ],
          description: "Configuration action to run.",
        },
        project_id: { type: "string" },
        agent: { type: "string", enum: ["all", "chatgpt", "claude"] },
        cwd: { type: "string" },
        memory_item: {
          type: "object",
          properties: {
            title: { type: "string" },
            tag: { type: "string" },
            content: { type: "string" },
          },
        },
        memory_id: { type: "string" },
        project: { type: "object" },
      },
    },
  },
  {
    name: "teammates_status",
    description:
      "Check real subscription login status, CLI versions, quota health, and competence matrix for Gemini, ChatGPT, and Claude.",
    inputSchema: {
      type: "object",
      properties: {
        force_refresh: { type: "boolean" },
      },
    },
  },
  {
    name: "teammates_ping",
    description: "Run a live end-to-end subscription connectivity ping to ChatGPT and/or Claude.",
    inputSchema: {
      type: "object",
      properties: {
        target: { type: "string", enum: ["all", "chatgpt", "claude"] },
      },
    },
  },
  {
    name: "teammates_ask",
    description:
      "Ask a single teammate ('chatgpt', 'claude', or 'auto' picked by domain competence + failover order) with automatic token failover.",
    inputSchema: {
      type: "object",
      properties: {
        teammate: { type: "string", enum: ["chatgpt", "claude", "auto"] },
        prompt: { type: "string" },
        context: { type: "string" },
        cwd: { type: "string" },
        model: { type: "string" },
        effort: { type: "string", enum: ["low", "medium", "high"] },
        fallback: { type: "boolean" },
        allow_read_tools: { type: "boolean" },
        allow_write: { type: "boolean" },
        timeout_sec: { type: "number" },
      },
      required: ["teammate", "prompt"],
    },
  },
  {
    name: "teammates_panel",
    description:
      "Run a team session in the project's configured mode ('multiswarm', 'panel', 'leader_review', 'pipeline', or 'relay'). Defaults to 'multiswarm' when configured.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string" },
        context: { type: "string" },
        gemini_view: { type: "string" },
        mode: { type: "string", enum: ["multiswarm", "panel", "leader_review", "pipeline", "relay"] },
        cross_review: { type: "boolean" },
        cwd: { type: "string" },
        chatgpt_model: { type: "string" },
        claude_model: { type: "string" },
        timeout_sec: { type: "number" },
      },
      required: ["prompt"],
    },
  },
];

async function handleToolCall(name, args = {}) {
  if (name === "teammates_open") {
    const store = loadStore();
    if (args.cwd) {
      const matched = resolveProjectForCwd(store, args.cwd);
      if (matched && matched.id !== store.activeProjectId) {
        store.activeProjectId = matched.id;
        saveStore(store);
      }
    }
    const uiState = await buildUiState(false, args.session_id);
    if (args.tab) uiState.requestedTab = args.tab;
    if (args.watch) uiState.watchForRun = true;
    const active = uiState.projects.find((p) => p.id === uiState.activeProjectId) || uiState.projects[0];
    const activeMembers = ALL_AGENTS.filter((a) => active.members[a]).map((a) => AGENT_LABELS[a]);
    return {
      content: [
        {
          type: "text",
          text: [
            `### Teammates v6.1 — Session \`${uiState.sessionId}\` (${uiState.subagents.length} agents actifs)`,
            `- **Clusters actifs** : ${activeMembers.join(" · ")} (Chef : **${AGENT_LABELS[active.leader]}**)`,
            `- **Tokens CLI cumulés** : ChatGPT **${uiState.usageStats.chatgpt.calls}** appels (${uiState.usageStats.chatgpt.totalTokens.toLocaleString()} tok) · Claude **${uiState.usageStats.claude.calls}** appels (${uiState.usageStats.claude.totalTokens.toLocaleString()} tok)`,
            `- **Mode** : \`${active.execMode || "auto"}\` | Jury Croisé : ${active.autoJudge ? `ON (${active.qualityThreshold}/10)` : "OFF"} | Relais : ${active.failover ? active.failoverOrder.join(" → ") : "OFF"}`,
          ].join("\n"),
        },
      ],
      structuredContent: uiState,
    };
  }

  if (name === "teammates_agent_control") {
    const store = loadStore();
    const project = resolveProjectForCwd(store, args.cwd);
    const sid = resolveEffectiveSessionId(args.session_id);
    let liveRun = loadLiveRun(sid);

    const ensureStandbyRun = () => {
      if (liveRun && Array.isArray(liveRun.roster) && liveRun.roster.length > 0) return liveRun;
      const baseRoster = ALL_AGENTS.filter((a) => project.members[a]).map((cl) =>
        makeWorkerDef(cl, SPECIALTY_POOL[cl][0], 0, { isMaster: true })
      );
      liveRun = createOrResumeSwarmRun(
        project,
        "Équipe interactive prête pour cette discussion",
        ["architecture", "implementation"],
        sid,
        true,
        baseRoster
      );
      liveRun.status = "completed";
      liveRun.phase = "ready";
      saveLiveRun(liveRun);
      return liveRun;
    };

    if (args.action === "spawn_default_team") {
      const r = ensureStandbyRun();
      return {
        content: [{ type: "text", text: `Équipe initialisée (${r.roster.length} maîtres).` }],
        structuredContent: await buildUiState(false, sid),
      };
    }

    if (args.action === "set_model" && args.agent_id) {
      const r = ensureStandbyRun();
      const ag = r.roster.find((x) => x.id === args.agent_id);
      if (ag) {
        if (args.model !== undefined) ag.assignedModel = String(args.model || "auto").trim();
        if (args.effort && VALID_EFFORTS.includes(args.effort)) ag.assignedEffort = args.effort;
        // Also persist as default for that cluster's tier if requested
        const tierKey = ag.isMaster ? "master" : "worker";
        if (project.tierModels?.[ag.cluster] && args.model !== undefined) {
          project.tierModels[ag.cluster][tierKey] = ag.assignedModel;
          saveStore(store);
        }
        saveLiveRun(r);
      }
      return {
        content: [{ type: "text", text: `Modèle de ${ag?.handle || args.agent_id} mis à jour : ${ag?.assignedModel || "auto"}.` }],
        structuredContent: await buildUiState(false, sid),
      };
    }

    if (args.action === "add_agent") {
      const r = ensureStandbyRun();
      const cl = ALL_AGENTS.includes(args.cluster) ? args.cluster : "claude";
      const pool = SPECIALTY_POOL[cl];
      const existingCount = r.roster.filter((x) => x.cluster === cl).length;
      const spec = pool[existingCount % pool.length];
      const w = makeWorkerDef(cl, spec, existingCount, {
        name: args.name || spec.name,
        role: args.role || spec.role,
        isMaster: existingCount === 0,
        isJudge: Boolean(args.is_judge),
      });
      if (r.roster.some((x) => x.handle === w.handle)) {
        w.handle = `${w.handle}-${r.roster.length + 1}`;
        w.id = `${cl}:${w.handle.slice(1)}`;
      }
      if (args.model) w.assignedModel = String(args.model).trim();
      if (args.effort && VALID_EFFORTS.includes(args.effort)) w.assignedEffort = args.effort;
      r.roster.push(w);
      r.nodeStates[w.id] = { status: "waiting", lastScore: null, taskLabel: w.role, postsCount: 0 };
      saveLiveRun(r);
      return {
        content: [{ type: "text", text: `Agent ${w.handle} ajouté.` }],
        structuredContent: await buildUiState(false, sid),
      };
    }

    if (args.action === "remove_agent" && args.agent_id) {
      if (liveRun && Array.isArray(liveRun.roster)) {
        liveRun.roster = liveRun.roster.filter((x) => x.id !== args.agent_id);
        delete liveRun.nodeStates?.[args.agent_id];
        liveRun.activeEdges = (liveRun.activeEdges || []).filter(
          (e) => e.from !== args.agent_id && e.to !== args.agent_id
        );
        if (liveRun.roster.length === 0) {
          deleteLiveRun(sid);
        } else {
          saveLiveRun(liveRun);
        }
      }
      return {
        content: [{ type: "text", text: `Agent retiré.` }],
        structuredContent: await buildUiState(false, sid),
      };
    }

    if (args.action === "message_agent" && args.agent_id && args.prompt) {
      const r = ensureStandbyRun();
      const target = r.roster.find((x) => x.id === args.agent_id);
      if (!target) {
        return { content: [{ type: "text", text: `Agent introuvable : ${args.agent_id}` }], isError: true };
      }
      const sender =
        args.from_id && args.from_id !== "user"
          ? r.roster.find((x) => x.id === args.from_id) || null
          : null;
      const fromNodeId = sender ? sender.id : r.roster.find((x) => x.cluster === "gemini")?.id || target.id;
      const senderLabel = sender ? sender.handle : "Vous (Direct)";

      const execDirectBridge = async () => {
        r.status = "running";
        r.phase = "execute";
        const reqSeq = pushRunEvent(r, {
          phase: "execute",
          from: fromNodeId,
          to: target.id,
          mentions: [target.id],
          kind: "assign",
          title: `Message direct : ${senderLabel} → ${target.handle}`,
          content: `${target.handle} — ${args.prompt}`,
          activateEdge: true,
        });

        if (target.cluster === "gemini") {
          deactivateEdges(r);
          r.status = "completed";
          r.phase = "done";
          saveLiveRun(r);
          return "Relais vers Gemini (chat principal Antigravity)";
        }

        const tier = target.isMaster ? "master" : "worker";
        const tierCfg = resolveTierModel(target.cluster, tier, project, target);
        setNodeStatus(r, target.id, "working", { taskLabel: `${tierCfg.badge} · Réponse directe` });
        const effectiveCwd = args.cwd || (project.path && fs.existsSync(project.path) ? project.path : undefined);
        const priorDigest = buildPriorBoardDigest(r);
        const wsSnapshot = project.includeWorkspaceContext ? buildWorkspaceSnapshot(effectiveCwd) : "";

        const cliRes = await runSingleCli(target.cluster, {
          prompt: sender
            ? `[Message direct de ${sender.handle} (${sender.name} — ${AGENT_LABELS[sender.cluster]}) vers toi ${target.handle}]\n${args.prompt}`
            : args.prompt,
          context: [wsSnapshot, priorDigest].filter(Boolean).join("\n\n"),
          roleHeader: buildRoleHeader(target.cluster, project, target),
          cwd: effectiveCwd,
          model: tierCfg.model,
          effort: tierCfg.effort,
          allowTools: project.allowReadTools,
          allowWrite: project.allowWrite,
          timeoutSec: DEFAULT_TIMEOUT_SEC,
        });

        deactivateEdges(r);
        setNodeStatus(r, target.id, cliRes.ok ? "waiting" : "error", {
          taskLabel: cliRes.ok ? tierCfg.badge : "Erreur CLI",
        });

        if (cliRes.ok) {
          pushRunEvent(r, {
            phase: "done",
            from: target.id,
            to: fromNodeId,
            mentions: sender ? [sender.id] : [],
            refSeq: reqSeq,
            kind: "deliverable",
            title: `Réponse directe de ${target.handle} [${cliRes.usage?.actualModel || tierCfg.badge}]`,
            content: `${sender ? `${sender.handle} ` : ""}${cliRes.text}`,
            elapsedMs: cliRes.elapsedMs,
            usage: cliRes.usage,
          });
        } else {
          pushRunEvent(r, {
            phase: "done",
            from: target.id,
            to: fromNodeId,
            refSeq: reqSeq,
            kind: "error",
            title: `Erreur ${target.handle}`,
            content: cliRes.error,
          });
        }
        r.status = "completed";
        r.phase = "done";
        saveLiveRun(r);
        return cliRes.ok ? cliRes.text : cliRes.error;
      };

      if (args.async_ui) {
        void execDirectBridge();
        await new Promise((res) => setTimeout(res, 70));
        return {
          content: [{ type: "text", text: `Message envoyé à ${target.handle}.` }],
          structuredContent: await buildUiState(false, sid),
        };
      }

      const outTxt = await execDirectBridge();
      return {
        content: [{ type: "text", text: outTxt }],
        structuredContent: await buildUiState(false, sid),
      };
    }
  }

  if (name === "teammates_setup_cli") {
    if (args.action === "refresh_status") {
      const uiState = await buildUiState(true, args.session_id);
      return {
        content: [{ type: "text", text: "Statut des abonnements rafraîchi." }],
        structuredContent: uiState,
      };
    }
    const launch = launchOnboardingTerminal(args.action);
    const uiState = await buildUiState(true, args.session_id);
    return {
      content: [{ type: "text", text: launch.message }],
      structuredContent: { ...uiState, setupMessage: launch.message, setupCommand: launch.command },
    };
  }

  if (name === "teammates_swarm_state") {
    const sid = args.new_clean_session
      ? `disc-${crypto.randomUUID().slice(0, 8)}`
      : sanitizeSessionId(args.session_id) || resolveEffectiveSessionId(null);
    if (args.clear && sid) {
      deleteLiveRun(sid);
    }
    if (args.session_id) saveActiveSessionPointer(sid);
    const store = loadStore();
    const liveRun = sid ? maybeAutoResumeStaleRun(loadLiveRun(sid), store) : null;
    return {
      content: [
        {
          type: "text",
          text: liveRun
            ? `Swarm Run ${liveRun.runId} (${sid}) — status: ${liveRun.status}, phase: ${liveRun.phase}, messages: ${liveRun.messages.length}`
            : `Aucun run actif pour la discussion ${sid || "(nouvelle)"}.`,
        },
      ],
      structuredContent: {
        ...(sid ? { sessionId: sid } : {}),
        recentSessions: listRunSessions(),
        modelCatalog: MODEL_CATALOG,
        resolvedDefaults: CLI_DISCOVERY.resolvedDefaults,
        subagents: liveRun && Array.isArray(liveRun.roster) ? liveRun.roster : [],
        liveRun,
        health: store.health,
        usageStats: normalizeUsageStats(store.usageStats),
        history: store.history,
        projects: store.projects,
        activeProjectId: store.activeProjectId,
      },
    };
  }

  if (name === "teammates_swarm_run") {
    const { prompt, context, gemini_view, workers, cwd, session_id, exec_mode, direct_target, reset_board, async_ui, timeout_sec } = args;
    if (!prompt || typeof prompt !== "string") {
      return { content: [{ type: "text", text: "Error: `prompt` is required." }], isError: true };
    }
    const store = loadStore();
    const project = resolveProjectForCwd(store, cwd);
    const sid = resolveEffectiveSessionId(session_id);
    const timeoutSec = typeof timeout_sec === "number" ? timeout_sec : DEFAULT_TIMEOUT_SEC;

    // Direct 1-on-1 Model Chat Mode (any specific ChatGPT or Claude subscription model!)
    const effectiveDirect =
      direct_target && ["chatgpt", "claude"].includes(direct_target.provider)
        ? direct_target
        : exec_mode === "direct" && ["chatgpt", "claude"].includes(project.selectedTarget?.provider)
          ? project.selectedTarget
          : null;

    if (effectiveDirect) {
      if (async_ui) {
        void executeDirectModelTurn({
          project,
          prompt,
          context: context || "",
          directTarget: effectiveDirect,
          cwd,
          sessionId: sid,
          resetBoard: Boolean(reset_board),
          timeoutSec,
        });
        // Give 60ms for initial run write so UI sees the user prompt immediately
        await new Promise((r) => setTimeout(r, 60));
        const liveRun = loadLiveRun(sid);
        return {
          content: [{ type: "text", text: `Session directe lancée sur ${effectiveDirect.label || effectiveDirect.model}.` }],
          structuredContent: {
            sessionId: sid,
            subagents: liveRun?.roster || [],
            liveRun,
            recentSessions: listRunSessions(),
          },
        };
      }
      const { run, reportText, allCliFailed } = await executeDirectModelTurn({
        project,
        prompt,
        context: context || "",
        directTarget: effectiveDirect,
        cwd,
        sessionId: sid,
        resetBoard: Boolean(reset_board),
        timeoutSec,
      });
      return {
        content: [{ type: "text", text: reportText }],
        structuredContent: { sessionId: sid, subagents: run.roster || [], liveRun: run, recentSessions: listRunSessions() },
        ...(allCliFailed ? { isError: true } : {}),
      };
    }

    if (async_ui) {
      const domains = detectTaskDomains(prompt);
      const resolvedExecMode = decideExecMode(project, prompt, exec_mode || null);
      const geminiZero = Boolean(project.geminiZeroToken) || !project.members.gemini || (!gemini_view && !Array.isArray(workers) && project.leader === "gemini");
      const promotedCliLeader =
        project.failoverOrder.find((a) => a !== "gemini" && project.members[a] && !isAgentInCooldown(store, a)) || "claude";
      const effectiveLeader = project.leader === "gemini" && geminiZero ? promotedCliLeader : project.leader;
      const planned = planDynamicRoster({
        prompt,
        project,
        store,
        resolvedExecMode,
        requestedWorkers: workers || null,
        geminiView: gemini_view || "",
        effectiveLeader,
      });
      const priorDigest = !reset_board ? buildPriorBoardDigest(loadLiveRun(sid)) : "";
      const run = createOrResumeSwarmRun(project, prompt, domains, sid, Boolean(reset_board), planned);
      void executeMultiSwarmMission({
        project,
        prompt,
        context: [priorDigest, context].filter(Boolean).join("\n\n"),
        geminiView: gemini_view || "",
        requestedWorkers: planned,
        cwd,
        sessionId: sid,
        resetBoard: false,
        execModeOverride: exec_mode || null,
        timeoutSec,
        existingRun: run,
        isBackground: true,
      }).catch((err) => {
        run.status = "failed";
        run.phase = "done";
        pushRunEvent(run, {
          phase: "done",
          from: run.roster?.[0]?.id || "gemini:master",
          to: run.roster?.[0]?.id || "gemini:master",
          kind: "error",
          title: "Erreur d'exécution Swarm",
          content: err?.message || String(err),
        });
      });
      return {
        content: [{ type: "text", text: `Mission lancée (${run.sessionId} — ${planned.length} agents déployés).` }],
        structuredContent: { sessionId: sid, subagents: run.roster, liveRun: run, recentSessions: listRunSessions() },
      };
    }

    const { run, reportText, allCliFailed } = await executeMultiSwarmMission({
      project,
      prompt,
      context,
      geminiView: gemini_view || "",
      requestedWorkers: workers || null,
      cwd,
      sessionId: sid,
      resetBoard: Boolean(reset_board),
      execModeOverride: exec_mode || null,
      timeoutSec,
    });
    return {
      content: [{ type: "text", text: reportText }],
      structuredContent: { sessionId: sid, subagents: run.roster || [], liveRun: run, recentSessions: listRunSessions() },
      ...(allCliFailed && !(project.failover && project.members.gemini) ? { isError: true } : {}),
    };
  }

  if (name === "teammates_project_config") {
    const action = args.action || "get";
    const store = loadStore();
    const activeIdx = Math.max(
      0,
      store.projects.findIndex((p) => p.id === (args.project_id || store.activeProjectId))
    );

    if (action === "save" && args.project) {
      const incoming = args.project;
      const idx = store.projects.findIndex(
        (p) =>
          (incoming.id && p.id === incoming.id) ||
          (incoming.path && p.path && normalizePathKey(p.path) === normalizePathKey(incoming.path))
      );
      if (idx >= 0) {
        store.projects[idx] = sanitizeProject(incoming, store.projects[idx]);
        store.activeProjectId = store.projects[idx].id;
      } else {
        const created = sanitizeProject(incoming, null);
        store.projects.push(created);
        store.activeProjectId = created.id;
      }
      saveStore(store);
    } else if (action === "set_active" && args.project_id) {
      if (store.projects.some((p) => p.id === args.project_id)) {
        store.activeProjectId = args.project_id;
        saveStore(store);
      }
    } else if (action === "duplicate" && args.project_id) {
      const src = store.projects.find((p) => p.id === args.project_id);
      if (src) {
        const copy = sanitizeProject({ ...src, id: crypto.randomUUID(), name: `${src.name} (copie)`, path: "" }, null);
        store.projects.push(copy);
        store.activeProjectId = copy.id;
        saveStore(store);
      }
    } else if (action === "delete" && args.project_id) {
      if (store.projects.length > 1) {
        store.projects = store.projects.filter((p) => p.id !== args.project_id);
        if (!store.projects.some((p) => p.id === store.activeProjectId)) {
          store.activeProjectId = store.projects[0].id;
        }
        saveStore(store);
      }
    } else if (action === "reset_quota") {
      const target = args.agent || "all";
      for (const a of target === "all" ? ["chatgpt", "claude"] : [target]) {
        if (store.health[a]) {
          store.health[a] = { status: "ok", until: null, reason: null, updatedAt: new Date().toISOString() };
        }
      }
      saveStore(store);
    } else if (action === "reset_skills") {
      store.projects[activeIdx].skillMatrix = cloneDefaultMatrix();
      saveStore(store);
    } else if (action === "add_memory" && args.memory_item) {
      const proj = store.projects[activeIdx];
      proj.memory = [
        {
          id: crypto.randomUUID(),
          title: String(args.memory_item.title || "Décision").trim().slice(0, 80),
          tag: String(args.memory_item.tag || "decision").trim().slice(0, 24),
          content: String(args.memory_item.content || "").trim().slice(0, 1200),
          createdAt: new Date().toISOString(),
        },
        ...(proj.memory || []),
      ].slice(0, 40);
      saveStore(store);
    } else if (action === "delete_memory" && args.memory_id) {
      const proj = store.projects[activeIdx];
      proj.memory = (proj.memory || []).filter((m) => m.id !== args.memory_id);
      saveStore(store);
    } else if (action === "clear_history") {
      store.history = [];
      saveStore(store);
    }

    const uiState = await buildUiState(false, args.session_id);
    const target = args.cwd
      ? resolveProjectForCwd(store, args.cwd)
      : uiState.projects.find((p) => p.id === uiState.activeProjectId);

    return {
      content: [
        {
          type: "text",
          text: `Teammates (${action}) — Projet: **${target.name}** | Mode: \`${target.mode}\` | Chef: **${target.leader}**`,
        },
      ],
      structuredContent: uiState,
    };
  }

  if (name === "teammates_status") {
    const uiState = await buildUiState(Boolean(args.force_refresh ?? true));
    const { status, projects, activeProjectId, health } = uiState;
    const active = projects.find((p) => p.id === activeProjectId) || projects[0];
    const fmtHealth = (a) =>
      health[a]?.status === "quota_limited" ? ` ⚠️ Cooldown quota (${health[a].until})` : "";

    const lines = [
      "### Teammates v4 — Statut des Clusters",
      "",
      `- **Gemini**: ✅ Prêt (${status.gemini.authLabel})`,
      `- **ChatGPT**: ${status.chatgpt.ready ? "✅" : "⚠️"} ${status.chatgpt.authLabel} · ${status.chatgpt.version || "non installé"}${fmtHealth("chatgpt")}`,
      `- **Claude**: ${status.claude.ready ? "✅" : "⚠️"} ${status.claude.authLabel} · ${status.claude.version || "non installé"}${fmtHealth("claude")}`,
      "",
      `### Projet actif : ${active.name}`,
      `- **Mode** : \`${active.mode}\` | **Chef** : **${active.leader}** | **Seuil Jury** : ${active.qualityThreshold}/10`,
      `- **Relais auto** : ${active.failover ? active.failoverOrder.join(" → ") : "OFF"}`,
    ];
    return {
      content: [{ type: "text", text: lines.join("\n") }],
      structuredContent: uiState,
    };
  }

  if (name === "teammates_ping") {
    const target = args.target || "all";
    const testPrompt = "Reply with strictly the single word OK.";
    const tasks = [];
    if (target === "all" || target === "chatgpt") {
      tasks.push(askChatGPT({ prompt: testPrompt, timeoutSec: 45 }).then((r) => ["chatgpt", r]));
    }
    if (target === "all" || target === "claude") {
      tasks.push(askClaude({ prompt: testPrompt, allowTools: false, timeoutSec: 45 }).then((r) => ["claude", r]));
    }
    const results = Object.fromEntries(await Promise.all(tasks));
    const lines = ["### Diagnostic de connexion en direct"];
    for (const [k, r] of Object.entries(results)) {
      const sec = r.elapsedMs ? `${(r.elapsedMs / 1000).toFixed(1)}s` : "";
      lines.push(
        r.ok
          ? `- **${AGENT_LABELS[k]}** : ✅ OK (${sec})`
          : `- **${AGENT_LABELS[k]}** : ❌ ${r.error}`
      );
    }
    const uiState = await buildUiState(true);
    return {
      content: [{ type: "text", text: lines.join("\n") }],
      structuredContent: { ...uiState, pingResults: results },
    };
  }

  if (name === "teammates_ask") {
    const {
      teammate,
      prompt,
      context,
      cwd,
      model,
      effort,
      fallback,
      allow_read_tools,
      allow_write,
      timeout_sec,
    } = args;
    if (!prompt || typeof prompt !== "string") {
      return { content: [{ type: "text", text: "Error: `prompt` is required." }], isError: true };
    }

    const startAll = Date.now();
    const store = loadStore();
    const project = resolveProjectForCwd(store, cwd);
    const effectiveCwd = cwd || (project?.path && fs.existsSync(project.path) ? project.path : undefined);
    const enableFallback = typeof fallback === "boolean" ? fallback : project.failover;
    const enableReadTools = typeof allow_read_tools === "boolean" ? allow_read_tools : project.allowReadTools;
    const enableWrite = typeof allow_write === "boolean" ? allow_write : project.allowWrite;
    const effectiveEffort = effort || project.effort || "medium";
    const timeoutSec = typeof timeout_sec === "number" ? timeout_sec : DEFAULT_TIMEOUT_SEC;

    const [primaryDomain] = detectTaskDomains(prompt);
    let primary = teammate;
    if (primary === "auto") {
      if (project.autoAssign) {
        const ranked = rankClustersForDomain(project, store, primaryDomain).filter((r) => r.agent !== "gemini");
        primary = ranked[0]?.agent || "claude";
      } else {
        primary =
          project.failoverOrder.find((a) => a !== "gemini" && project.members[a] && !isAgentInCooldown(store, a)) ||
          "claude";
      }
    }

    const candidates = [primary];
    if (enableFallback) {
      for (const agent of project.failoverOrder) {
        if (!candidates.includes(agent) && project.members[agent]) candidates.push(agent);
      }
      for (const agent of ALL_AGENTS) {
        if (!candidates.includes(agent)) candidates.push(agent);
      }
    }

    const wsSnapshot = project.includeWorkspaceContext ? buildWorkspaceSnapshot(effectiveCwd) : "";
    const fullContext = [wsSnapshot, context].filter(Boolean).join("\n\n");

    const failedAttempts = [];
    for (const candidate of candidates) {
      if (candidate === "gemini") {
        recordHistory({
          projectName: project.name,
          mode: "ask",
          domains: [primaryDomain],
          promptPreview: prompt.slice(0, 100),
          participants: ["gemini"],
          leader: project.leader,
          relayedFrom: failedAttempts.map((f) => f.provider),
          relayedTo: "gemini",
          durationMs: Date.now() - startAll,
          ok: true,
        });
        return {
          content: [
            {
              type: "text",
              text: [
                "### ⚡ Relais automatique → Gemini (Antigravity)",
                ...failedAttempts.map((f) => `- **${AGENT_LABELS[f.provider]}** : ${f.error}`),
                "",
                "**Action Gemini** : Prends directement le relais pour traiter la demande.",
              ].join("\n"),
            },
          ],
          structuredContent: { relayedTo: "gemini", failedAttempts, project: project.name },
        };
      }

      if (enableFallback && isAgentInCooldown(store, candidate)) {
        failedAttempts.push({
          provider: candidate,
          errorKind: "quota_cooldown",
          error: store.health[candidate]?.reason || "Pause quota active",
        });
        continue;
      }

      const subAgent = SUBAGENTS.find((s) => s.cluster === candidate && s.isMaster) || pickSubAgentForCluster(candidate, primaryDomain, null, false);
      const tierCfg = resolveTierModel(candidate, "master", project);
      const res = await runSingleCli(candidate, {
        prompt,
        context: fullContext,
        roleHeader: buildRoleHeader(candidate, project, subAgent),
        cwd: effectiveCwd,
        model: (candidate === primary && model) || tierCfg.model,
        effort: effort || tierCfg.effort,
        allowTools: enableReadTools,
        allowWrite: enableWrite,
        timeoutSec,
      });

      if (res.ok) {
        const sec = (res.elapsedMs / 1000).toFixed(1);
        const relayBanner =
          failedAttempts.length > 0
            ? `> ⚡ **Relais automatique** : ${failedAttempts.map((f) => AGENT_LABELS[f.provider]).join(", ")} → **${AGENT_LABELS[candidate]} (${subAgent.name})**.\n\n`
            : "";
        recordHistory({
          projectName: project.name,
          mode: "ask",
          domains: [primaryDomain],
          promptPreview: prompt.slice(0, 100),
          participants: [candidate],
          leader: project.leader,
          relayedFrom: failedAttempts.map((f) => f.provider),
          relayedTo: failedAttempts.length > 0 ? candidate : null,
          durationMs: Date.now() - startAll,
          ok: true,
        });
        return {
          content: [
            {
              type: "text",
              text: `${relayBanner}### ${AGENT_LABELS[candidate]} · ${subAgent.name} (${sec}s)\n\n${res.text}`,
            },
          ],
          structuredContent: {
            provider: candidate,
            subAgent: subAgent.id,
            relayedFrom: failedAttempts.map((f) => f.provider),
            elapsedMs: res.elapsedMs,
          },
        };
      }

      failedAttempts.push(res);
      if (!enableFallback) break;
    }

    return {
      content: [
        {
          type: "text",
          text: `Échec :\n${failedAttempts.map((f) => `- **${AGENT_LABELS[f.provider]}**: ${f.error}`).join("\n")}`,
        },
      ],
      isError: true,
    };
  }

  if (name === "teammates_panel") {
    const store = loadStore();
    const project = resolveProjectForCwd(store, args.cwd);
    const effectiveMode = VALID_MODES.includes(args.mode) ? args.mode : project.mode || "multiswarm";

    // Route default/multiswarm directly to the full Multi-Swarm engine!
    if (effectiveMode === "multiswarm" || effectiveMode === "panel") {
      return handleToolCall("teammates_swarm_run", {
        session_id: args.session_id,
        prompt: args.prompt,
        context: args.context,
        gemini_view: args.gemini_view,
        cwd: args.cwd,
        timeout_sec: args.timeout_sec,
      });
    }

    if (effectiveMode === "relay") {
      return handleToolCall("teammates_ask", {
        teammate: "auto",
        prompt: args.prompt,
        context: args.gemini_view ? `${args.context || ""}\n\nNote Gemini:\n${args.gemini_view}`.trim() : args.context,
        cwd: args.cwd,
        timeout_sec: args.timeout_sec,
      });
    }

    // For leader_review and pipeline, also drive through Multi-Swarm so live graph & jury remain active
    return handleToolCall("teammates_swarm_run", {
      prompt: args.prompt,
      context: args.context,
      gemini_view: args.gemini_view,
      cwd: args.cwd,
      timeout_sec: args.timeout_sec,
    });
  }

  return {
    content: [{ type: "text", text: `Unknown tool: ${name}` }],
    isError: true,
  };
}

function readAppHtml() {
  if (fs.existsSync(APP_HTML_PATH)) {
    return fs.readFileSync(APP_HTML_PATH, "utf8");
  }
  return "<!doctype html><html><body><p>Teammates UI bundle not found.</p></body></html>";
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== "object") return;
  const { id, method, params } = msg;
  if (id === undefined || id === null) return;

  try {
    if (method === "initialize") {
      const clientVersion = params?.protocolVersion || "2024-11-05";
      sendJson({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: clientVersion,
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
        },
      });
      return;
    }

    if (method === "ping") {
      sendJson({ jsonrpc: "2.0", id, result: {} });
      return;
    }

    if (method === "tools/list") {
      sendJson({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    }

    if (method === "tools/call") {
      const result = await handleToolCall(params?.name, params?.arguments || {});
      sendJson({ jsonrpc: "2.0", id, result });
      return;
    }

    if (method === "resources/list") {
      sendJson({
        jsonrpc: "2.0",
        id,
        result: {
          resources: [
            {
              uri: APP_URI,
              name: "Teammates Multi-Swarm Studio",
              description:
                "Live Inter-AI Multi-Swarm visualizer, dynamic competence router, automatic peer jury, and project memory.",
              mimeType: "text/html;profile=mcp-app",
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        },
      });
      return;
    }

    if (method === "resources/read") {
      if (typeof params?.uri === "string" && params.uri.startsWith("ui://teammates/")) {
        sendJson({
          jsonrpc: "2.0",
          id,
          result: {
            contents: [
              {
                uri: params.uri,
                mimeType: "text/html;profile=mcp-app",
                text: readAppHtml(),
                _meta: { ui: { prefersBorder: false } },
              },
            ],
          },
        });
        return;
      }
      sendJson({
        jsonrpc: "2.0",
        id,
        error: { code: -32002, message: `Resource not found: ${params?.uri}` },
      });
      return;
    }

    sendJson({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    logErr("Error handling message:", err?.stack || String(err));
    sendJson({
      jsonrpc: "2.0",
      id,
      error: { code: -32603, message: err?.message || "Internal error" },
    });
  }
}

// Standalone Autonomous Relay Mode (spawned detached by hooks/on-stop.mjs when Gemini hits 0 tokens)
if (process.argv.includes("--auto-relay")) {
  const getArg = (prefix) => {
    const a = process.argv.find((x) => x.startsWith(prefix));
    return a ? a.slice(prefix.length) : "";
  };
  const sid = sanitizeSessionId(getArg("--session-id=")) || `relay-${crypto.randomUUID().slice(0, 8)}`;
  const cwdArg = getArg("--cwd=");
  const promptFile = getArg("--prompt-file=");
  const b64Prompt = getArg("--prompt=");
  let decodedPrompt = "";
  if (promptFile && fs.existsSync(promptFile)) {
    try {
      decodedPrompt = fs.readFileSync(promptFile, "utf8");
      fs.unlinkSync(promptFile);
    } catch {
      // ignore
    }
  } else if (b64Prompt) {
    decodedPrompt = Buffer.from(b64Prompt, "base64").toString("utf8");
  }
  if (decodedPrompt.trim()) {
    const store = loadStore();
    const project = { ...resolveProjectForCwd(store, cwdArg), geminiZeroToken: true };
    executeMultiSwarmMission({
      project,
      prompt: `[Relais Automatique 0-Token Gemini] ${decodedPrompt}`,
      cwd: cwdArg || undefined,
      sessionId: sid,
      resetBoard: false,
      isBackground: true,
    })
      .catch((err) => logErr("Auto-relay failed:", err?.message || err))
      .finally(() => process.exit(0));
  } else {
    process.exit(0);
  }
} else {
  let buffer = "";
  let inFlight = 0;
  let stdinEnded = false;

  function maybeExit() {
    if (stdinEnded && inFlight === 0) process.exit(0);
  }

  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    let newlineIndex;
    while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, newlineIndex).trim();
      buffer = buffer.slice(newlineIndex + 1);
      if (!line) continue;
      try {
        const parsed = JSON.parse(line);
        inFlight++;
        Promise.resolve(handleMessage(parsed))
          .catch((err) => logErr("Unhandled error:", err?.stack || String(err)))
          .finally(() => {
            inFlight--;
            maybeExit();
          });
      } catch (err) {
        logErr("Invalid JSON received:", err.message);
      }
    }
  });

  process.stdin.on("end", () => {
    stdinEnded = true;
    maybeExit();
  });
}
