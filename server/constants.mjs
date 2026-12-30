import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PLUGIN_ROOT = path.resolve(__dirname, "..");
export const SERVER_NAME = "teammates";
export const SERVER_VERSION = "11.1.0";
export const DEFAULT_TIMEOUT_SEC = 110;
export const QUOTA_COOLDOWN_MS = 15 * 60 * 1000;
export const STATUS_CACHE_TTL_MS = 15 * 1000;
export const MAX_HISTORY = 40;
export const IS_WIN = process.platform === "win32";
export const APP_URI = "ui://teammates/swarm-v11-1.html";
export const APP_HTML_PATH = process.env.TEAMMATES_APP_HTML || path.join(PLUGIN_ROOT, "ui", "app.html");

export const ALL_AGENTS = ["gemini", "chatgpt", "claude"];
export const VALID_MODES = ["multiswarm", "panel", "leader_review", "pipeline", "relay", "debate"];
export const VALID_EXEC_MODES = ["auto", "swarm", "normal", "direct", "debate"];
export const VALID_EFFORTS = ["low", "medium", "high", "xhigh"];
export const VALID_LOAD_STRATEGIES = ["claude_lite", "smart_balance", "eco_upstream", "handoff_preserve"];
export const VALID_COMPRESSIONS = ["off", "balanced", "aggressive"];
export const VALID_CLAUDE_TIERS = ["haiku", "sonnet", "opus"];
export const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
export const BUCKET_MS = 60 * 1000; // 300 1-minute rolling buckets = 5h window

export const AGENT_LABELS = {
  gemini: "Gemini",
  chatgpt: "ChatGPT",
  claude: "Claude",
};

export const DOMAINS = [
  { id: "architecture", label: "Architecture & Système" },
  { id: "implementation", label: "Code & Refactoring" },
  { id: "security", label: "Sécurité & Fiabilité" },
  { id: "algorithms", label: "Algo & Performance" },
  { id: "frontend_ux", label: "Interface & UX" },
  { id: "debugging", label: "Debug & Vérification" },
];

export const DEFAULT_SKILL_MATRIX = {
  gemini: {
    architecture: 91,
    implementation: 87,
    security: 86,
    algorithms: 89,
    frontend_ux: 92,
    debugging: 88,
  },
  chatgpt: {
    architecture: 90,
    implementation: 89,
    security: 86,
    algorithms: 94,
    frontend_ux: 87,
    debugging: 91,
  },
  claude: {
    architecture: 91,
    implementation: 94,
    security: 94,
    algorithms: 88,
    frontend_ux: 90,
    debugging: 91,
  },
};

export const DEFAULT_ROLES = {
  gemini: "Orchestrateur & Architecte Système",
  chatgpt: "Stratège Algo, Builder & Critique Principal",
  claude: "Auditeur Sécurité & Qualité (Mode Lite)",
};

export const CLAUDE_LITE_DEFAULTS = {
  enabled: true,
  maxTier: "haiku", // "haiku" | "sonnet" | "opus" — Haiku 5.5 by default for maximum Claude quota protection
  workerTier: "haiku",
  maxSharePct: 25,
  blockImplicitWake: true,
  maxContextTokens: 1600,
};

export const VERIFICATION_DEFAULTS = {
  enabled: false,
  command: "", // User-configured explicit test command (e.g. "npm test" or "cargo test")
  timeoutSec: 90,
};

export const LOCAL_LLM_DEFAULTS = {
  enabled: false,
  endpoint: "http://127.0.0.1:1234/v1", // LM Studio default (or http://127.0.0.1:11434/v1 for Ollama)
  model: "auto",
  useForSummaries: true,
  useForDebateRollup: true,
};

export const ECO_DEFAULTS = {
  compression: "balanced", // "off" | "balanced" | "aggressive"
  cacheEnabled: true,
  cacheTtlSecs: 1800,
  maxContextTokens: 2800,
};

export const SUBAGENTS = [
  { id: "gemini:orchestrator", handle: "@gemini-master", cluster: "gemini", tier: "master", isMaster: true, name: "Gemini Master", role: "Maître d'Essaim & Synthèse", domains: ["architecture", "frontend_ux"] },
  { id: "gemini:architect", handle: "@gemini-arch", cluster: "gemini", tier: "worker", name: "System Architect", role: "Swarm · Architecture & Workspace", domains: ["architecture", "implementation"] },
  { id: "gemini:verifier", handle: "@gemini-verifier", cluster: "gemini", tier: "worker", name: "Verifier", role: "Swarm · Juge Cohérence", domains: ["debugging", "security"], isJudge: true },
  { id: "chatgpt:strategist", handle: "@gpt-master", cluster: "chatgpt", tier: "master", isMaster: true, name: "ChatGPT Master", role: "Maître d'Essaim · Stratégie & Algo", domains: ["algorithms", "architecture"] },
  { id: "chatgpt:builder", handle: "@gpt-builder", cluster: "chatgpt", tier: "worker", name: "Builder", role: "Swarm · Implémentation Full-Stack", domains: ["implementation", "frontend_ux"] },
  { id: "chatgpt:critic", handle: "@gpt-critic", cluster: "chatgpt", tier: "worker", name: "Red-Team Critic", role: "Swarm · Juge Critique & Perf", domains: ["debugging", "security"], isJudge: true },
  { id: "claude:craftsman", handle: "@claude-master", cluster: "claude", tier: "master", isMaster: true, name: "Claude Master", role: "Maître d'Essaim · Architecture & Code", domains: ["implementation", "architecture"] },
  { id: "claude:security", handle: "@claude-sec", cluster: "claude", tier: "worker", name: "Security Worker", role: "Swarm · Audit Sécurité & Fiabilité", domains: ["security", "debugging"] },
  { id: "claude:judge", handle: "@claude-judge", cluster: "claude", tier: "worker", name: "Quality Judge", role: "Swarm · Juge Qualité & Rigueur", domains: ["architecture", "algorithms"], isJudge: true },
];

export const SPECIALTY_POOL = {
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

export function resolveDataDir(argv = process.argv.slice(2)) {
  for (const arg of argv) {
    if (arg.startsWith("--data-dir=")) {
      const val = arg.slice("--data-dir=".length).trim();
      if (val && !val.includes("${PLUGIN_DATA}")) return val;
    }
  }
  return path.join(PLUGIN_ROOT, "data");
}

export function logErr(...args) {
  process.stderr.write(`[teammates] ${args.join(" ")}\n`);
}
