/**
 * Shareable Repo Playbooks Loader & Strict Closed-Schema Validator (v11.0.0).
 * - Merges 3 built-in production playbooks with workspace `.teammates/playbooks/*.json`.
 * - Enforces a closed schema: repo playbooks can NEVER override `allowWrite`, `verification`,
 *   `command`, `env`, `cwd`, or execute shell commands.
 * - Rejects symlinks/junctions escaping the repository root and isolates malformed files.
 */
import fs from "node:fs";
import path from "node:path";

const ALLOWED_TOP_KEYS = new Set(["schemaVersion", "id", "title", "description", "execMode", "workers", "tags"]);
const ALLOWED_WORKER_KEYS = new Set(["id", "cluster", "handle", "name", "role", "task", "isJudge", "tier"]);
const ALLOWED_CLUSTERS = new Set(["gemini", "chatgpt", "claude"]);
const ALLOWED_EXEC_MODES = new Set(["normal", "swarm", "debate"]);
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,47}$/;
const MAX_PLAYBOOK_BYTES = 32 * 1024;
const MAX_WORKERS = 8;

export const BUILTIN_PLAYBOOKS = [
  {
    schemaVersion: 1,
    id: "pre-commit-review",
    title: "Pre-Commit Review",
    description: "Revue ciblée du diff courant (bugs, régressions, tests manquants) — 100% lecture seule et Claude-Lite.",
    execMode: "swarm",
    tags: ["git", "review", "eco"],
    workers: [
      { id: "lead", cluster: "gemini", handle: "@gemini-lead", name: "Gemini Lead", role: "Coordinateur Revue", tier: "master" },
      {
        id: "logic",
        cluster: "chatgpt",
        handle: "@gpt-diff-logic",
        name: "GPT Diff & Regressions",
        role: "Auditeur Logique & Edge-Cases",
        task: "Inspecte le diff Git courant : détecte les bugs réels, cas limites et tests manquants avec chemins exacts.",
      },
      {
        id: "sec",
        cluster: "claude",
        handle: "@claude-sec-lite",
        name: "Claude Lite Sécurité",
        role: "Auditeur Sécurité (Lite)",
        task: "Audit court et ciblé : injections, chemins non validés, fuite de secrets ou permissions trop larges dans le diff.",
      },
      {
        id: "judge",
        cluster: "chatgpt",
        handle: "@gpt-judge",
        name: "GPT Verdict",
        role: "Juge Pré-Commit",
        isJudge: true,
        task: "Produis une checklist Go/No-Go en 5 points maximum avant commit.",
      },
    ],
  },
  {
    schemaVersion: 1,
    id: "security-pr-audit",
    title: "Security PR Audit",
    description: "Audit sécurité approfondi (command exec, path traversal, auth, fuite de secrets) avec arbitrage multi-modèles.",
    execMode: "swarm",
    tags: ["security", "pr", "audit"],
    workers: [
      { id: "lead", cluster: "gemini", handle: "@gemini-sec", name: "Gemini Threat Lead", role: "Modélisation Menaces", tier: "master" },
      {
        id: "appsec",
        cluster: "chatgpt",
        handle: "@gpt-appsec",
        name: "GPT AppSec & I/O",
        role: "Auditeur Entrées & Processus",
        task: "Vérifie la validation d'entrées, injections shell/Git, path traversal, SSRF et gestion des secrets.",
      },
      {
        id: "claude-audit",
        cluster: "claude",
        handle: "@claude-sec-lite",
        name: "Claude Lite AppSec",
        role: "Second Avis Sécurité (Lite)",
        task: "Revue chirurgicale (concise) des failles critiques, escalades de privilèges et contournements d'invariants.",
      },
      {
        id: "judge",
        cluster: "chatgpt",
        handle: "@gpt-sec-judge",
        name: "GPT Sec Judge",
        role: "Arbitre Sécurité",
        isJudge: true,
        task: "Classe les failles confirmées par sévérité (P0/P1/P2) avec correctifs minimaux.",
      },
    ],
  },
  {
    schemaVersion: 1,
    id: "rust-perf-pass",
    title: "Rust & Perf Pass",
    description: "Optimisation latence, allocations, I/O et benchmarks reproductibles pour codebases Rust + Node.js.",
    execMode: "debate",
    tags: ["rust", "performance", "eco"],
    workers: [
      { id: "lead", cluster: "gemini", handle: "@gemini-perf", name: "Gemini Perf Lead", role: "Architecte Latence", tier: "master" },
      {
        id: "rust",
        cluster: "chatgpt",
        handle: "@gpt-rust-opt",
        name: "GPT Rust Systems",
        role: "Spécialiste Rust & Mémoire",
        task: "Identifie les allocations évitables, copies inutiles, goulots I/O et gains mesurables (p50/p95).",
      },
      {
        id: "node",
        cluster: "chatgpt",
        handle: "@gpt-node-io",
        name: "GPT Node Event-Loop",
        role: "Spécialiste Concurrence Node",
        task: "Repère tout blocage synchrone de l'event loop, appels redondants ou fuites de handles/timers.",
      },
    ],
  },
];

export function validatePlaybook(raw, sourceLabel = "unknown") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: `${sourceLabel}: JSON racine invalide (objet attendu).` };
  }
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_TOP_KEYS.has(key)) {
      return { ok: false, error: `${sourceLabel}: clé interdite ou inconnue « ${key} » (schéma fermé).` };
    }
  }
  if (raw.schemaVersion !== 1) {
    return { ok: false, error: `${sourceLabel}: schemaVersion doit valoir 1.` };
  }
  if (typeof raw.id !== "string" || !SLUG_RE.test(raw.id)) {
    return { ok: false, error: `${sourceLabel}: id invalide (ASCII minuscules/chiffres/-/_ requis).` };
  }
  if (typeof raw.title !== "string" || !raw.title.trim() || raw.title.length > 80) {
    return { ok: false, error: `${sourceLabel}: title requis (max 80 caractères).` };
  }
  if (typeof raw.description !== "string" || !raw.description.trim() || raw.description.length > 260) {
    return { ok: false, error: `${sourceLabel}: description requise (max 260 caractères).` };
  }
  const execMode = raw.execMode || "swarm";
  if (!ALLOWED_EXEC_MODES.has(execMode)) {
    return { ok: false, error: `${sourceLabel}: execMode invalide (${execMode}).` };
  }
  if (!Array.isArray(raw.workers) || raw.workers.length === 0 || raw.workers.length > MAX_WORKERS) {
    return { ok: false, error: `${sourceLabel}: workers doit contenir entre 1 et ${MAX_WORKERS} agents.` };
  }

  const seenIds = new Set();
  const normalizedWorkers = [];
  for (let i = 0; i < raw.workers.length; i++) {
    const w = raw.workers[i];
    if (!w || typeof w !== "object" || Array.isArray(w)) {
      return { ok: false, error: `${sourceLabel}: worker[${i}] invalide.` };
    }
    for (const k of Object.keys(w)) {
      if (!ALLOWED_WORKER_KEYS.has(k)) {
        return { ok: false, error: `${sourceLabel}: worker[${i}] contient une clé interdite « ${k} ».` };
      }
    }
    const wid = typeof w.id === "string" && SLUG_RE.test(w.id) ? w.id : `w-${i + 1}`;
    if (seenIds.has(wid)) {
      return { ok: false, error: `${sourceLabel}: identifiant worker dupliqué « ${wid} ».` };
    }
    seenIds.add(wid);
    const cluster = String(w.cluster || "chatgpt").toLowerCase();
    if (!ALLOWED_CLUSTERS.has(cluster)) {
      return { ok: false, error: `${sourceLabel}: worker[${i}] cluster invalide (${cluster}).` };
    }
    if (typeof w.role !== "string" || !w.role.trim() || w.role.length > 80) {
      return { ok: false, error: `${sourceLabel}: worker[${i}] role requis (max 80 caractères).` };
    }
    const task = typeof w.task === "string" ? w.task.trim().slice(0, 800) : "";
    normalizedWorkers.push({
      id: wid,
      cluster,
      handle: typeof w.handle === "string" && w.handle.trim() ? w.handle.trim().slice(0, 32) : undefined,
      name: typeof w.name === "string" && w.name.trim() ? w.name.trim().slice(0, 48) : w.role.trim().slice(0, 48),
      role: w.role.trim(),
      task,
      isJudge: Boolean(w.isJudge),
      tier: w.tier === "master" ? "master" : "worker",
    });
  }

  const tags = Array.isArray(raw.tags)
    ? raw.tags
        .filter((t) => typeof t === "string" && t.trim())
        .map((t) => t.trim().toLowerCase().slice(0, 24))
        .slice(0, 6)
    : [];

  return {
    ok: true,
    playbook: {
      schemaVersion: 1,
      id: raw.id,
      title: raw.title.trim(),
      description: raw.description.trim(),
      execMode,
      tags,
      workers: normalizedWorkers,
    },
  };
}

/**
 * Loads built-in playbooks + validated `.teammates/playbooks/*.json` from `repoRoot`.
 * Enforces symlink confinement and returns `{ playbooks, diagnostics }`.
 */
export function loadPlaybooks(repoRoot = null) {
  const playbooks = [];
  const diagnostics = [];

  for (const bp of BUILTIN_PLAYBOOKS) {
    const v = validatePlaybook(bp, `builtin:${bp.id}`);
    if (v.ok) {
      playbooks.push({
        ...v.playbook,
        qualifiedId: `builtin:${v.playbook.id}`,
        source: "builtin",
        readOnlyEnforced: true,
      });
    }
  }

  if (!repoRoot || !fs.existsSync(repoRoot)) {
    return { playbooks, diagnostics };
  }

  let realRoot;
  try {
    realRoot = fs.realpathSync(repoRoot);
  } catch {
    return { playbooks, diagnostics };
  }

  const pbDir = path.join(realRoot, ".teammates", "playbooks");
  if (!fs.existsSync(pbDir)) {
    return { playbooks, diagnostics };
  }

  let realPbDir;
  try {
    realPbDir = fs.realpathSync(pbDir);
  } catch {
    diagnostics.push({ file: ".teammates/playbooks", error: "Répertoire playbooks illisible." });
    return { playbooks, diagnostics };
  }

  if (!realPbDir.startsWith(realRoot + path.sep)) {
    diagnostics.push({ file: ".teammates/playbooks", error: "Lien symbolique hors dépôt refusé." });
    return { playbooks, diagnostics };
  }

  const entries = fs
    .readdirSync(realPbDir, { withFileTypes: true })
    .filter((d) => d.name.toLowerCase().endsWith(".json"))
    .sort((a, b) => a.name.localeCompare(b.name));

  const repoEntries = [];
  const idCounts = new Map();

  for (const entry of entries) {
    const full = path.join(realPbDir, entry.name);
    try {
      const lstat = fs.lstatSync(full);
      if (lstat.isSymbolicLink() || !lstat.isFile()) {
        diagnostics.push({ file: entry.name, error: "Lien symbolique ou fichier non régulier refusé." });
        continue;
      }
      const realFile = fs.realpathSync(full);
      if (!realFile.startsWith(realPbDir + path.sep)) {
        diagnostics.push({ file: entry.name, error: "Chemin hors `.teammates/playbooks/` refusé." });
        continue;
      }
      if (lstat.size > MAX_PLAYBOOK_BYTES) {
        diagnostics.push({ file: entry.name, error: `Fichier trop volumineux (> ${MAX_PLAYBOOK_BYTES} octets).` });
        continue;
      }
      const parsed = JSON.parse(fs.readFileSync(realFile, "utf8"));
      const v = validatePlaybook(parsed, entry.name);
      if (!v.ok) {
        diagnostics.push({ file: entry.name, error: v.error });
        continue;
      }
      idCounts.set(v.playbook.id, (idCounts.get(v.playbook.id) || 0) + 1);
      repoEntries.push({ file: entry.name, playbook: v.playbook });
    } catch (err) {
      diagnostics.push({ file: entry.name, error: `Erreur de lecture/JSON : ${err.message}` });
    }
  }

  for (const item of repoEntries) {
    if ((idCounts.get(item.playbook.id) || 0) > 1) {
      diagnostics.push({ file: item.file, error: `ID dupliqué dans le dépôt (« ${item.playbook.id} ») — exclu.` });
      continue;
    }
    playbooks.push({
      ...item.playbook,
      qualifiedId: `repo:${item.playbook.id}`,
      source: "repo",
      file: `.teammates/playbooks/${item.file}`,
      readOnlyEnforced: true,
    });
  }

  return { playbooks, diagnostics };
}

export function resolvePlaybook(catalog, playbookId) {
  if (!catalog || !Array.isArray(catalog.playbooks) || !playbookId) return null;
  const q = String(playbookId).trim();
  return (
    catalog.playbooks.find((p) => p.qualifiedId === q) ||
    catalog.playbooks.find((p) => p.source === "repo" && p.id === q) ||
    catalog.playbooks.find((p) => p.id === q) ||
    null
  );
}
