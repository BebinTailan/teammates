#!/usr/bin/env node
/**
 * Teammates MCP Server + Rust Eco-Engine (v10.0.0)
 * Modular entrypoint: MCP JSON-RPC transport, tool dispatch, UI resource serving, and --auto-relay mode.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import {
  AGENT_LABELS,
  ALL_AGENTS,
  APP_HTML_PATH,
  APP_URI,
  DEFAULT_TIMEOUT_SEC,
  DOMAINS,
  SERVER_NAME,
  SERVER_VERSION,
  SPECIALTY_POOL,
  SUBAGENTS,
  VALID_EFFORTS,
  VALID_MODES,
  logErr,
} from "./constants.mjs";
import {
  askChatGPT,
  askClaude,
  buildRoleHeader,
  getCliDiscovery,
  getStatusSnapshot,
  launchOnboardingTerminal,
  resolveTierModel,
  runSingleCli,
} from "./cli-runners.mjs";
import {
  buildPriorBoardDigest,
  cancelActiveWorker,
  createOrResumeSwarmRun,
  deactivateEdges,
  detectTaskDomains,
  estimateMissionPreflight,
  executeDirectModelTurn,
  executeMultiSwarmMission,
  makeWorkerDef,
  pickSubAgentForCluster,
  planDynamicRoster,
  pushRunEvent,
  rankClustersForDomain,
  reconcileSessionRun,
  resumeFailedWorkers,
  retrySingleWorker,
  setNodeStatus,
} from "./orchestrator.mjs";
import { summarizeJournal } from "./journal.mjs";
import { probeLocalLlmServers } from "./local-llm.mjs";
import { loadPlaybooks, resolvePlaybook } from "./playbooks.mjs";
import { rustCore } from "./rust-bridge.mjs";
import { applyWorktreeToRepo, cleanupOrphanWorktrees, detectWorktreeOverlaps, discardWorktree, rollbackWorktreePatch, verifyWorktreeWithCommand } from "./worktree.mjs";
import { collectDoctorReport } from "../scripts/doctor.mjs";
import {
  CACHE_DIR,
  cloneDefaultMatrix,
  computeQuotaRecoveryTimeline,
  deleteLiveRun,
  exportRunAsMarkdown,
  isAgentInCooldown,
  listRunSessions,
  loadLiveRun,
  loadStore,
  normalizePathKey,
  normalizeSavingsLedger,
  normalizeUsageStats,
  recordHistory,
  resolveEffectiveSessionId,
  resolveProjectForCwd,
  sanitizeProject,
  sanitizeSessionId,
  saveActiveSessionPointer,
  saveLiveRun,
  saveStore,
} from "./store.mjs";

function sendJson(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

let cachedDoctor = null;
let cachedDoctorAt = 0;
let cachedDoctorCwd = "";

function getCachedDoctor(cwd, force = false) {
  const key = String(cwd || process.cwd());
  if (!force && cachedDoctor && cachedDoctorCwd === key && Date.now() - cachedDoctorAt < 30000) {
    return cachedDoctor;
  }
  cachedDoctor = collectDoctorReport(key);
  cachedDoctorAt = Date.now();
  cachedDoctorCwd = key;
  return cachedDoctor;
}

/**
 * Pure read-only UI state builder (NEVER silently triggers CLI executions or quota spend!).
 */
export async function buildUiState(forceStatus = false, sessionId = null) {
  const discovery = getCliDiscovery(forceStatus);
  const store = loadStore();
  const activeProj = store.projects.find((p) => p.id === store.activeProjectId) || store.projects[0];
  const [status, cacheStats, rustPing, localLlmStatus] = await Promise.all([
    getStatusSnapshot(forceStatus),
    rustCore.call("cache_stats", { cacheDir: CACHE_DIR }),
    rustCore.telemetry.calls === 0 ? rustCore.call("ping", {}) : Promise.resolve(null),
    activeProj?.localLlm?.enabled || forceStatus ? probeLocalLlmServers(activeProj?.localLlm?.endpoint) : Promise.resolve(null),
  ]);
  void rustPing;
  const sid = resolveEffectiveSessionId(sessionId);
  const liveRun = loadLiveRun(sid, discovery.resolvedDefaults.chatgpt.master);
  const reconciliation = liveRun ? reconcileSessionRun(liveRun) : { changed: false, interruptedWorkers: [], resumableWorkers: [] };
  const worktreeOverlaps = detectWorktreeOverlaps(liveRun?.worktrees || []);
  const playbookCatalog = loadPlaybooks(activeProj?.path || null);
  const journalSummary = summarizeJournal(sid);
  const doctorReport = getCachedDoctor(activeProj?.path || process.cwd(), forceStatus);
  return {
    version: SERVER_VERSION,
    sessionId: sid,
    recentSessions: listRunSessions(),
    modelCatalog: discovery.catalog,
    resolvedDefaults: discovery.resolvedDefaults,
    subagents: liveRun && Array.isArray(liveRun.roster) ? liveRun.roster : [],
    domains: DOMAINS,
    activeProjectId: store.activeProjectId,
    projects: store.projects,
    health: store.health,
    usageStats: normalizeUsageStats(store.usageStats),
    quotaTimeline: computeQuotaRecoveryTimeline(store.usageStats),
    savings: normalizeSavingsLedger(store.savings),
    cacheStats: cacheStats || { entries: 0, hits: 0, bytes: 0 },
    rustEngine: rustCore.getTelemetry(),
    localLlmStatus,
    playbooks: playbookCatalog.playbooks,
    playbookDiagnostics: playbookCatalog.diagnostics,
    worktreeOverlaps,
    journalSummary: {
      ...journalSummary,
      resumableCount: reconciliation.resumableWorkers.length,
      resumableHandles: reconciliation.resumableWorkers.map((w) => w.handle),
    },
    doctor: doctorReport,
    history: store.history,
    liveRun,
    status,
  };
}

export const TOOLS = [
  {
    name: "teammates_open",
    title: "Teammates",
    description:
      "Open or focus the Teammates v11.1 Spatial Swarm & Eco Cockpit in the right side pane (`aux_pane`), scoped to `session_id`.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      properties: {
        session_id: { type: "string", description: "Conversation ID for isolated Swarm Board & Graph." },
        cwd: { type: "string", description: "Optional project folder path." },
        tab: { type: "string", enum: ["swarm", "eco", "config", "traces"], description: "Initial cockpit tab." },
        watch: { type: "boolean", description: "Start live polling immediately." },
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
      "Run an eco-optimized Multi-Swarm, Normal, or Direct 1-on-1 mission across Gemini, ChatGPT, and Claude with Rust BM25 context packing, SHA-256 caching, and Claude-Lite protection.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    inputSchema: {
      type: "object",
      properties: {
        session_id: { type: "string" },
        prompt: { type: "string" },
        context: { type: "string" },
        gemini_view: { type: "string" },
        workers: {
          type: "array",
          items: {
            type: "object",
            properties: {
              cluster: { type: "string", enum: ["gemini", "chatgpt", "claude"] },
              handle: { type: "string" },
              name: { type: "string" },
              role: { type: "string" },
              tier: { type: "string", enum: ["master", "worker"] },
              isJudge: { type: "boolean" },
              task: { type: "string" },
              view: { type: "string" },
            },
            required: ["cluster", "role"],
          },
        },
        exec_mode: { type: "string", enum: ["auto", "swarm", "normal", "direct", "debate"] },
        direct_target: {
          type: "object",
          properties: {
            provider: { type: "string", enum: ["chatgpt", "claude"] },
            model: { type: "string" },
            effort: { type: "string", enum: ["low", "medium", "high", "xhigh"] },
            label: { type: "string" },
          },
        },
        reset_board: { type: "boolean" },
        cwd: { type: "string" },
        async_ui: { type: "boolean" },
        timeout_sec: { type: "number" },
      },
      required: ["prompt"],
    },
  },
  {
    name: "teammates_agent_control",
    description: "Control individual Swarm agents: set model/effort, add/remove agents, initialize default masters, or send direct inter-agent messages.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["set_model", "add_agent", "remove_agent", "message_agent", "spawn_default_team"] },
        session_id: { type: "string" },
        agent_id: { type: "string" },
        from_id: { type: "string" },
        cluster: { type: "string", enum: ["gemini", "chatgpt", "claude"] },
        name: { type: "string" },
        role: { type: "string" },
        is_judge: { type: "boolean" },
        model: { type: "string" },
        effort: { type: "string", enum: ["low", "medium", "high", "xhigh"] },
        prompt: { type: "string" },
        cwd: { type: "string" },
        async_ui: { type: "boolean" },
      },
      required: ["action"],
    },
    _meta: { ui: { visibility: ["app", "model"] } },
  },
  {
    name: "teammates_eco_control",
    description: "Manage Rust Eco-Engine, Claude-Lite Guardian, SHA-256 response cache, worktree verify/apply/rollback, playbooks, doctor diagnostics, and selective resume.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "get_telemetry",
            "clear_cache",
            "toggle_claude_lite",
            "export_session",
            "resume_stale",
            "estimate_mission",
            "approve_gate",
            "reject_gate",
            "apply_worktree",
            "discard_worktree",
            "verify_worktree",
            "rollback_worktree",
            "cancel_worker",
            "retry_worker",
            "resume_failed_only",
            "cleanup_orphan_worktrees",
            "run_playbook",
            "list_playbooks",
            "doctor",
            "diff_review",
            "probe_local_llm",
          ],
        },
        session_id: { type: "string" },
        agent_id: { type: "string" },
        playbook_id: { type: "string" },
        prompt: { type: "string" },
        context: { type: "string" },
        exec_mode: { type: "string", enum: ["auto", "swarm", "normal", "direct", "debate"] },
        steering_note: { type: "string" },
        switch_auto: { type: "boolean" },
        worktree_id: { type: "string" },
        selected_files: { type: "array", items: { type: "string" } },
        allow_script_edits: { type: "boolean" },
        command: { type: "string" },
        endpoint: { type: "string" },
        format: { type: "string", enum: ["markdown", "json"] },
        enabled: { type: "boolean" },
        cwd: { type: "string" },
      },
      required: ["action"],
    },
    _meta: { ui: { visibility: ["app", "model"] } },
  },
  {
    name: "teammates_setup_cli",
    description: "One-click onboarding for ChatGPT (`codex login`) and Claude (`claude auth login`) or status refresh.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["login_chatgpt", "login_claude", "install_chatgpt", "install_claude", "refresh_status"] },
        session_id: { type: "string" },
      },
      required: ["action"],
    },
    _meta: { ui: { visibility: ["app", "model"] } },
  },
  {
    name: "teammates_swarm_state",
    description: "Read-only poll of live Multi-Swarm graph state, messages, quota telemetry, and savings ledger.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      properties: {
        session_id: { type: "string" },
        clear: { type: "boolean" },
        new_clean_session: { type: "boolean" },
      },
    },
    _meta: { ui: { visibility: ["app", "model"] } },
  },
  {
    name: "teammates_project_config",
    description: "Manage per-project settings, Claude-Lite/Eco policies, shared ADR memory, competence matrix, quota cooldowns, and history.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["get", "save", "set_active", "delete", "duplicate", "reset_quota", "reset_skills", "add_memory", "delete_memory", "clear_history"],
        },
        project_id: { type: "string" },
        session_id: { type: "string" },
        agent: { type: "string", enum: ["all", "chatgpt", "claude"] },
        cwd: { type: "string" },
        memory_item: {
          type: "object",
          properties: { title: { type: "string" }, tag: { type: "string" }, content: { type: "string" } },
        },
        memory_id: { type: "string" },
        project: { type: "object" },
      },
    },
  },
  {
    name: "teammates_status",
    description: "Check subscription login status, CLI versions, Rust core telemetry, and 5h quota health.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { type: "object", properties: { force_refresh: { type: "boolean" } } },
  },
  {
    name: "teammates_ping",
    description: "Run a lightweight live connectivity ping to ChatGPT and/or Claude.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: { type: "object", properties: { target: { type: "string", enum: ["all", "chatgpt", "claude"] } } },
  },
  {
    name: "teammates_ask",
    description: "Ask a single teammate ('chatgpt', 'claude', or 'auto') with caching, context packing, and quota failover.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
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
    description: "Run a configured team session (`multiswarm`, `panel`, `leader_review`, `pipeline`, `relay`).",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    inputSchema: {
      type: "object",
      properties: {
        session_id: { type: "string" },
        prompt: { type: "string" },
        context: { type: "string" },
        gemini_view: { type: "string" },
        mode: { type: "string", enum: ["multiswarm", "panel", "leader_review", "pipeline", "relay"] },
        cwd: { type: "string" },
        timeout_sec: { type: "number" },
      },
      required: ["prompt"],
    },
  },
];

export async function handleToolCall(name, args = {}) {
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
    const totalSaved =
      (uiState.savings.tokensSavedByCompression || 0) +
      (uiState.savings.tokensSavedByCache || 0) +
      (uiState.savings.tokensSavedByClaudeLite || 0) +
      (uiState.savings.tokensSavedByCliIsolation || 0) +
      Math.round((uiState.savings.tokensSavedByPromptCache || 0) * 0.9);
    return {
      content: [
        {
          type: "text",
          text: [
            `### Teammates v${SERVER_VERSION} — Session \`${uiState.sessionId}\` (${uiState.subagents.length} agents)`,
            `- **Moteur Eco** : \`${uiState.rustEngine.engine}\` (${uiState.rustEngine.avgLatencyMs}ms) · **Claude-Lite** : ${active.claudeLite?.enabled ? "🛡 ON" : "OFF"}`,
            `- **Clusters** : ${activeMembers.join(" · ")} (Chef : **${AGENT_LABELS[active.leader]}**)`,
            `- **Économies cumulées** : **${totalSaved.toLocaleString()} tok** (Cache hits : ${uiState.savings.cacheHits}, Offloads Claude : ${uiState.savings.claudeCallsOffloaded})`,
          ].join("\n"),
        },
      ],
      structuredContent: uiState,
    };
  }

  if (name === "teammates_eco_control") {
    const sid = resolveEffectiveSessionId(args.session_id);
    const store = loadStore();
    const project = resolveProjectForCwd(store, args.cwd);

    if (args.action === "clear_cache") {
      const res = await rustCore.call("cache_clear", { cacheDir: CACHE_DIR });
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: `Cache SHA-256 vidé (${res?.removed || 0} entrées supprimées).` }],
        structuredContent: { ...uiState, setupMessage: `Cache vidé (${res?.removed || 0} entrées)` },
      };
    }

    if (args.action === "toggle_claude_lite") {
      const next = typeof args.enabled === "boolean" ? args.enabled : !project.claudeLite?.enabled;
      const idx = store.projects.findIndex((p) => p.id === project.id);
      if (idx >= 0) {
        store.projects[idx] = sanitizeProject(
          {
            ...store.projects[idx],
            loadStrategy: next ? "claude_lite" : "smart_balance",
            claudeLite: { ...store.projects[idx].claudeLite, enabled: next },
          },
          store.projects[idx]
        );
        saveStore(store);
      }
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: next ? "🛡 Claude-Lite Guardian activé." : "Claude-Lite désactivé (mode équilibré)." }],
        structuredContent: { ...uiState, setupMessage: next ? "🛡 Claude-Lite activé" : "Mode équilibré activé" },
      };
    }

    if (args.action === "export_session") {
      const run = loadLiveRun(sid, getCliDiscovery().resolvedDefaults.chatgpt.master);
      const fmt = args.format === "json" ? "json" : "markdown";
      const exported = fmt === "json" ? JSON.stringify(run || {}, null, 2) : exportRunAsMarkdown(run);
      return {
        content: [{ type: "text", text: exported }],
        structuredContent: { sessionId: sid, format: fmt, exported },
      };
    }

    if (args.action === "probe_local_llm") {
      const probe = await probeLocalLlmServers(args.endpoint || project.localLlm?.endpoint);
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: probe.online ? `LLM Local détecté (${probe.provider} · ${probe.models.length} modèle(s))` : "Aucun serveur LM Studio / Ollama détecté en local." }],
        structuredContent: { ...uiState, localLlmStatus: probe, setupMessage: probe.online ? `✓ ${probe.provider} détecté (${probe.defaultModel || "prêt"})` : "LM Studio / Ollama hors ligne" },
      };
    }

    if (args.action === "approve_gate") {
      if (args.switch_auto) {
        const idx = store.projects.findIndex((p) => p.id === project.id);
        if (idx >= 0) {
          store.projects[idx] = sanitizeProject({ ...store.projects[idx], approvalMode: "auto" }, store.projects[idx]);
          saveStore(store);
        }
      }
      const liveRun = loadLiveRun(sid, getCliDiscovery().resolvedDefaults.chatgpt.master);
      const gate = liveRun?.pendingGate;
      if (liveRun && gate) {
        const steeredPrompt = args.steering_note ? `${gate.prompt}\n\n[Directive utilisateur] : ${String(args.steering_note).trim()}` : gate.prompt;
        delete liveRun.pendingGate;
        liveRun.status = "running";
        saveLiveRun(liveRun);
        void executeMultiSwarmMission({
          project: { ...project, approvalMode: args.switch_auto ? "auto" : project.approvalMode },
          prompt: steeredPrompt,
          context: gate.context || "",
          geminiView: gate.geminiView || "",
          requestedWorkers: gate.requestedWorkers || null,
          cwd: gate.cwd || args.cwd,
          sessionId: sid,
          resetBoard: false,
          execModeOverride: gate.execMode || null,
          existingRun: liveRun,
          isBackground: true,
          bypassGate: true,
        });
        await new Promise((r) => setTimeout(r, 70));
      }
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: "Mission approuvée et lancée." }],
        structuredContent: { ...uiState, setupMessage: args.switch_auto ? "⚡ Approuvé + Mode Auto activé" : "▶ Mission approuvée" },
      };
    }

    if (args.action === "reject_gate") {
      const liveRun = loadLiveRun(sid, getCliDiscovery().resolvedDefaults.chatgpt.master);
      if (liveRun) {
        delete liveRun.pendingGate;
        liveRun.status = "completed";
        liveRun.phase = "done";
        saveLiveRun(liveRun);
      }
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: "Mission annulée avant exécution (0 token consommé)." }],
        structuredContent: { ...uiState, setupMessage: "✕ Annulé (0 token consommé)" },
      };
    }

    if (args.action === "cancel_worker" && args.agent_id) {
      const res = cancelActiveWorker(sid, args.agent_id);
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: res.message }],
        structuredContent: { ...uiState, setupMessage: res.message },
      };
    }

    if (args.action === "retry_worker" && args.agent_id) {
      void retrySingleWorker({ sessionId: sid, workerId: args.agent_id, project, cwd: args.cwd });
      await new Promise((r) => setTimeout(r, 80));
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: `↻ Relance de ${args.agent_id} en cours…` }],
        structuredContent: { ...uiState, setupMessage: `↻ Relance de ${args.agent_id}…` },
      };
    }

    if (args.action === "resume_failed_only") {
      void resumeFailedWorkers({ sessionId: sid, project, cwd: args.cwd });
      await new Promise((r) => setTimeout(r, 80));
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: "⚡ Reprise sélective des workers échoués/interrompus lancée (workers réussis préservés)." }],
        structuredContent: { ...uiState, setupMessage: "⚡ Reprise sélective lancée…" },
      };
    }

    if (args.action === "cleanup_orphan_worktrees") {
      const liveRun = loadLiveRun(sid, getCliDiscovery().resolvedDefaults.chatgpt.master);
      const activePaths = new Set((liveRun?.worktrees || []).filter((w) => w.status === "ready" || w.status === "active").map((w) => w.wtPath));
      const cleanRes = cleanupOrphanWorktrees(args.cwd || project.path, activePaths);
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: cleanRes.message }],
        structuredContent: { ...uiState, setupMessage: cleanRes.message },
      };
    }

    if (args.action === "list_playbooks") {
      const catalog = loadPlaybooks(args.cwd || project.path || null);
      return {
        content: [{ type: "text", text: JSON.stringify(catalog, null, 2) }],
        structuredContent: catalog,
      };
    }

    if (args.action === "run_playbook" && args.playbook_id) {
      const repoRoot = args.cwd || project.path || null;
      const catalog = loadPlaybooks(repoRoot);
      const pb = resolvePlaybook(catalog, args.playbook_id);
      if (!pb) {
        const uiState = await buildUiState(false, sid);
        return {
          content: [{ type: "text", text: `Playbook introuvable : ${args.playbook_id}` }],
          structuredContent: { ...uiState, setupMessage: `Playbook introuvable : ${args.playbook_id}` },
        };
      }
      const userPrompt = String(args.prompt || "").trim() || `${pb.title} — ${pb.description}`;
      // Security invariant: repo playbooks NEVER override allowWrite or verification commands
      const safeProject = { ...project, allowWrite: false };
      void executeMultiSwarmMission({
        project: safeProject,
        prompt: userPrompt,
        context: args.context || "",
        requestedWorkers: pb.workers,
        cwd: repoRoot || undefined,
        sessionId: sid,
        resetBoard: false,
        execModeOverride: pb.execMode,
        isBackground: true,
      });
      await new Promise((r) => setTimeout(r, 80));
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: `📘 Playbook « ${pb.title} » (${pb.qualifiedId}) lancé en lecture seule.` }],
        structuredContent: { ...uiState, setupMessage: `📘 Playbook « ${pb.title} » lancé…` },
      };
    }

    if (args.action === "doctor") {
      const report = collectDoctorReport(args.cwd || project.path || process.cwd());
      const uiState = await buildUiState(true, sid);
      return {
        content: [{ type: "text", text: JSON.stringify(report, null, 2) }],
        structuredContent: { ...uiState, doctor: report, setupMessage: `🩺 Doctor : ${report.healthy ? "OK" : "Attention"} · ${report.rustCore.engine.toUpperCase()} (${report.rustCore.provenance})` },
      };
    }

    if (args.action === "diff_review") {
      const reviewPrompt =
        "Revue ciblée de mes modifications Git courantes (git diff). Liste uniquement les bugs réels, régressions, problèmes de sécurité ou de perf en citant les chemins de fichiers exacts (ex: `server/index.mjs`).";
      void executeMultiSwarmMission({
        project,
        prompt: reviewPrompt,
        cwd: args.cwd,
        sessionId: sid,
        resetBoard: false,
        execModeOverride: "normal",
        isBackground: true,
      });
      await new Promise((r) => setTimeout(r, 70));
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: "🔍 Revue 1-clic du git diff lancée." }],
        structuredContent: { ...uiState, setupMessage: "🔍 Revue du git diff lancée…" },
      };
    }

    if (args.action === "verify_worktree" && args.worktree_id) {
      const liveRun = loadLiveRun(sid, getCliDiscovery().resolvedDefaults.chatgpt.master);
      const wt = liveRun?.worktrees?.find((w) => w.id === args.worktree_id);
      let msg = "Worktree introuvable.";
      if (wt) {
        // Security invariant: ONLY run the strictly user-configured project verification command
        const cmd = String(project.verification?.command || "").trim();
        const vRes = await verifyWorktreeWithCommand(wt, cmd, {
          timeoutSec: project.verification?.timeoutSec || 90,
          allowScriptEdits: Boolean(args.allow_script_edits),
        });
        wt.verification = vRes;
        saveLiveRun(liveRun);
        msg = `Vérification ${wt.workerHandle} : ${vRes.status}${vRes.durationMs ? ` (${(vRes.durationMs / 1000).toFixed(1)}s)` : ""}`;
      }
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: msg }],
        structuredContent: { ...uiState, setupMessage: msg },
      };
    }

    if (args.action === "rollback_worktree" && args.worktree_id) {
      const liveRun = loadLiveRun(sid, getCliDiscovery().resolvedDefaults.chatgpt.master);
      const wt = liveRun?.worktrees?.find((w) => w.id === args.worktree_id);
      let msg = "Worktree introuvable.";
      if (wt) {
        const r = rollbackWorktreePatch(wt);
        if (r.ok) {
          wt.status = "rolled_back";
          delete wt.rollbackPatch;
        }
        msg = r.message;
        saveLiveRun(liveRun);
      }
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: msg }],
        structuredContent: { ...uiState, setupMessage: msg },
      };
    }

    if (args.action === "apply_worktree" || args.action === "discard_worktree") {
      const liveRun = loadLiveRun(sid, getCliDiscovery().resolvedDefaults.chatgpt.master);
      const wt = liveRun?.worktrees?.find((w) => w.id === args.worktree_id);
      let msg = "Worktree introuvable.";
      if (wt) {
        if (args.action === "apply_worktree") {
          const r = applyWorktreeToRepo(wt, args.selected_files || null);
          wt.status = r.ok ? "applied" : "error";
          if (r.ok && r.rollbackPatch) wt.rollbackPatch = r.rollbackPatch;
          if (r.ok && r.appliedFiles) wt.appliedFiles = r.appliedFiles;
          msg = r.message;
        } else {
          discardWorktree(wt);
          wt.status = "discarded";
          msg = `Worktree de ${wt.workerHandle} rejeté et nettoyé.`;
        }
        saveLiveRun(liveRun);
      }
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: msg }],
        structuredContent: { ...uiState, setupMessage: msg },
      };
    }

    if (args.action === "estimate_mission") {
      const est = await estimateMissionPreflight({
        project,
        prompt: args.prompt || "",
        context: args.context || "",
        cwd: args.cwd,
        execMode: args.exec_mode || null,
      });
      return {
        content: [{ type: "text", text: JSON.stringify(est) }],
        structuredContent: { estimate: est },
      };
    }

    if (args.action === "resume_stale") {
      const liveRun = loadLiveRun(sid, getCliDiscovery().resolvedDefaults.chatgpt.master);
      if (liveRun && liveRun.stale) {
        liveRun.stale = false;
        void executeMultiSwarmMission({
          project: { ...project, geminiZeroToken: true },
          prompt: liveRun.prompt || "Poursuis et finalise la mission en cours.",
          context: buildPriorBoardDigest(liveRun),
          sessionId: sid,
          resetBoard: false,
          existingRun: liveRun,
          isBackground: true,
        });
        await new Promise((r) => setTimeout(r, 60));
      }
      const uiState = await buildUiState(false, sid);
      return {
        content: [{ type: "text", text: "Reprise explicite lancée." }],
        structuredContent: uiState,
      };
    }

    const uiState = await buildUiState(false, sid);
    return {
      content: [{ type: "text", text: JSON.stringify({ rustEngine: uiState.rustEngine, savings: uiState.savings, cacheStats: uiState.cacheStats }, null, 2) }],
      structuredContent: uiState,
    };
  }

  if (name === "teammates_agent_control") {
    const store = loadStore();
    const project = resolveProjectForCwd(store, args.cwd);
    const sid = resolveEffectiveSessionId(args.session_id);
    const realCodex = getCliDiscovery().resolvedDefaults.chatgpt.master;
    let liveRun = loadLiveRun(sid, realCodex);

    const ensureStandbyRun = () => {
      if (liveRun && Array.isArray(liveRun.roster) && liveRun.roster.length > 0) return liveRun;
      const baseRoster = ALL_AGENTS.filter((a) => project.members[a]).map((cl) =>
        makeWorkerDef(cl, SPECIALTY_POOL[cl][0], 0, { isMaster: true })
      );
      liveRun = createOrResumeSwarmRun(project, "Équipe interactive prête", ["architecture", "implementation"], sid, true, baseRoster);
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
      const cl = ALL_AGENTS.includes(args.cluster) ? args.cluster : "chatgpt";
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
        liveRun.activeEdges = (liveRun.activeEdges || []).filter((e) => e.from !== args.agent_id && e.to !== args.agent_id);
        if (liveRun.roster.length === 0) deleteLiveRun(sid);
        else saveLiveRun(liveRun);
      }
      return { content: [{ type: "text", text: "Agent retiré." }], structuredContent: await buildUiState(false, sid) };
    }

    if (args.action === "message_agent" && args.agent_id && args.prompt) {
      const r = ensureStandbyRun();
      const target = r.roster.find((x) => x.id === args.agent_id);
      if (!target) return { content: [{ type: "text", text: `Agent introuvable : ${args.agent_id}` }], isError: true };
      const sender = args.from_id && args.from_id !== "user" ? r.roster.find((x) => x.id === args.from_id) || null : null;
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
        const tierCfg = resolveTierModel(target.cluster, tier, project, target, store);
        setNodeStatus(r, target.id, "working", { taskLabel: `${tierCfg.badge} · Réponse directe` });
        const effectiveCwd = args.cwd || (project.path && fs.existsSync(project.path) ? project.path : undefined);
        const priorDigest = buildPriorBoardDigest(r);
        const cliRes = await runSingleCli(target.cluster, {
          prompt: sender ? `[Message direct de ${sender.handle} vers ${target.handle}]\n${args.prompt}` : args.prompt,
          context: priorDigest,
          roleHeader: buildRoleHeader(target.cluster, project, target),
          cwd: effectiveCwd,
          model: tierCfg.model,
          effort: tierCfg.effort,
          allowTools: project.allowReadTools,
          allowWrite: project.allowWrite,
          cacheEnabled: project.eco?.cacheEnabled !== false,
          cacheTtlSecs: project.eco?.cacheTtlSecs || 1800,
          timeoutSec: DEFAULT_TIMEOUT_SEC,
        });

        deactivateEdges(r);
        setNodeStatus(r, target.id, cliRes.ok ? "waiting" : "error", {
          taskLabel: cliRes.ok ? (cliRes.cached ? "⚡ Cache Hit" : tierCfg.badge) : "Erreur CLI",
        });

        if (cliRes.ok) {
          pushRunEvent(r, {
            phase: "done",
            from: target.id,
            to: fromNodeId,
            mentions: sender ? [sender.id] : [],
            refSeq: reqSeq,
            kind: "deliverable",
            title: `Réponse directe de ${target.handle}${cliRes.cached ? " ⚡ [Cache]" : ""}`,
            content: `${sender ? `${sender.handle} ` : ""}${cliRes.text}`,
            elapsedMs: cliRes.elapsedMs,
            usage: cliRes.usage,
            cached: cliRes.cached,
          });
        } else {
          pushRunEvent(r, { phase: "done", from: target.id, to: fromNodeId, refSeq: reqSeq, kind: "error", title: `Erreur ${target.handle}`, content: cliRes.error });
        }
        r.status = "completed";
        r.phase = "done";
        saveLiveRun(r);
        return cliRes.ok ? cliRes.text : cliRes.error;
      };

      if (args.async_ui) {
        void execDirectBridge();
        await new Promise((res) => setTimeout(res, 70));
        return { content: [{ type: "text", text: `Message envoyé à ${target.handle}.` }], structuredContent: await buildUiState(false, sid) };
      }
      const outTxt = await execDirectBridge();
      return { content: [{ type: "text", text: outTxt }], structuredContent: await buildUiState(false, sid) };
    }
  }

  if (name === "teammates_setup_cli") {
    if (args.action === "refresh_status") {
      const uiState = await buildUiState(true, args.session_id);
      return { content: [{ type: "text", text: "Statut des abonnements rafraîchi." }], structuredContent: uiState };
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
    if (args.clear && sid) deleteLiveRun(sid);
    if (args.session_id) saveActiveSessionPointer(sid);
    const uiState = await buildUiState(false, sid);
    return {
      content: [
        {
          type: "text",
          text: uiState.liveRun
            ? `Swarm Run ${uiState.liveRun.runId} (${sid}) — status: ${uiState.liveRun.status}, phase: ${uiState.liveRun.phase}, messages: ${uiState.liveRun.messages.length}`
            : `Aucun run actif pour la discussion ${sid}.`,
        },
      ],
      structuredContent: uiState,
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

    const effectiveDirect =
      direct_target && ["chatgpt", "claude"].includes(direct_target.provider)
        ? direct_target
        : exec_mode === "direct" && ["chatgpt", "claude"].includes(project.selectedTarget?.provider)
          ? project.selectedTarget
          : null;

    if (effectiveDirect) {
      if (async_ui) {
        void executeDirectModelTurn({ project, prompt, context: context || "", directTarget: effectiveDirect, cwd, sessionId: sid, resetBoard: Boolean(reset_board), timeoutSec });
        await new Promise((r) => setTimeout(r, 60));
        return {
          content: [{ type: "text", text: `Session directe lancée sur ${effectiveDirect.label || effectiveDirect.model}.` }],
          structuredContent: await buildUiState(false, sid),
        };
      }
      const { run, reportText, allCliFailed } = await executeDirectModelTurn({ project, prompt, context: context || "", directTarget: effectiveDirect, cwd, sessionId: sid, resetBoard: Boolean(reset_board), timeoutSec });
      return {
        content: [{ type: "text", text: reportText }],
        structuredContent: { sessionId: sid, subagents: run.roster || [], liveRun: run, recentSessions: listRunSessions() },
        ...(allCliFailed ? { isError: true } : {}),
      };
    }

    if (async_ui) {
      const domains = detectTaskDomains(prompt);
      const geminiZero = Boolean(project.geminiZeroToken) || !project.members.gemini || (!gemini_view && !Array.isArray(workers) && project.leader === "gemini");
      const promotedCliLeader = project.failoverOrder.find((a) => a !== "gemini" && project.members[a] && !isAgentInCooldown(store, a)) || "chatgpt";
      const effectiveLeader = project.leader === "gemini" && geminiZero ? promotedCliLeader : project.leader;
      const planned = planDynamicRoster({ prompt, project, store, resolvedExecMode: exec_mode || "swarm", requestedWorkers: workers || null, geminiView: gemini_view || "", effectiveLeader });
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
        pushRunEvent(run, { phase: "done", from: run.roster?.[0]?.id || "gemini:master", to: run.roster?.[0]?.id || "gemini:master", kind: "error", title: "Erreur d'exécution Swarm", content: err?.message || String(err) });
      });
      return {
        content: [{ type: "text", text: `Mission lancée (${run.sessionId} — ${planned.length} agents).` }],
        structuredContent: await buildUiState(false, sid),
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
    const activeIdx = Math.max(0, store.projects.findIndex((p) => p.id === (args.project_id || store.activeProjectId)));

    if (action === "save" && args.project) {
      const incoming = args.project;
      const idx = store.projects.findIndex(
        (p) => (incoming.id && p.id === incoming.id) || (incoming.path && p.path && normalizePathKey(p.path) === normalizePathKey(incoming.path))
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
        if (!store.projects.some((p) => p.id === store.activeProjectId)) store.activeProjectId = store.projects[0].id;
        saveStore(store);
      }
    } else if (action === "reset_quota") {
      const target = args.agent || "all";
      for (const a of target === "all" ? ["chatgpt", "claude"] : [target]) {
        if (store.health[a]) store.health[a] = { status: "ok", until: null, reason: null, updatedAt: new Date().toISOString() };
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
    const target = args.cwd ? resolveProjectForCwd(store, args.cwd) : uiState.projects.find((p) => p.id === uiState.activeProjectId);
    return {
      content: [{ type: "text", text: `Teammates (${action}) — Projet: **${target.name}** | Stratégie: \`${target.loadStrategy}\` | Claude-Lite: ${target.claudeLite?.enabled ? "ON" : "OFF"}` }],
      structuredContent: uiState,
    };
  }

  if (name === "teammates_status") {
    const uiState = await buildUiState(Boolean(args.force_refresh ?? true));
    const { status, projects, activeProjectId, health, rustEngine, savings } = uiState;
    const active = projects.find((p) => p.id === activeProjectId) || projects[0];
    const fmtHealth = (a) => (health[a]?.status === "quota_limited" ? ` ⚠️ Cooldown (${health[a].until})` : "");

    const lines = [
      `### Teammates v${SERVER_VERSION} — Statut`,
      `- **Moteur Eco** : \`${rustEngine.engine}\` (${rustEngine.avgLatencyMs}ms avg) · **Claude-Lite** : ${active.claudeLite?.enabled ? "🛡 ON" : "OFF"}`,
      `- **Gemini**: ✅ Prêt (${status.gemini.authLabel})`,
      `- **ChatGPT**: ${status.chatgpt.ready ? "✅" : "⚠️"} ${status.chatgpt.authLabel} · ${status.chatgpt.version || "non installé"}${fmtHealth("chatgpt")}`,
      `- **Claude**: ${status.claude.ready ? "✅" : "⚠️"} ${status.claude.authLabel} · ${status.claude.version || "non installé"}${fmtHealth("claude")}`,
      `- **Économies** : Compression ${savings.tokensSavedByCompression.toLocaleString()} tok · Cache ${savings.tokensSavedByCache.toLocaleString()} tok (${savings.cacheHits} hits) · Claude-Lite ${savings.tokensSavedByClaudeLite.toLocaleString()} tok`,
    ];
    return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: uiState };
  }

  if (name === "teammates_ping") {
    const target = args.target || "all";
    const testPrompt = "Reply with strictly the single word OK.";
    const tasks = [];
    if (target === "all" || target === "chatgpt") {
      tasks.push(askChatGPT({ prompt: testPrompt, effort: "low", timeoutSec: 45 }).then((r) => ["chatgpt", r]));
    }
    if (target === "all" || target === "claude") {
      tasks.push(askClaude({ prompt: testPrompt, model: "haiku", effort: "low", allowTools: false, timeoutSec: 45 }).then((r) => ["claude", r]));
    }
    const results = Object.fromEntries(await Promise.all(tasks));
    const lines = ["### Diagnostic de connexion en direct"];
    for (const [k, r] of Object.entries(results)) {
      const sec = r.elapsedMs ? `${(r.elapsedMs / 1000).toFixed(1)}s` : "";
      lines.push(r.ok ? `- **${AGENT_LABELS[k]}** : ✅ OK (${sec})` : `- **${AGENT_LABELS[k]}** : ❌ ${r.error}`);
    }
    const uiState = await buildUiState(true);
    return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: { ...uiState, pingResults: results } };
  }

  if (name === "teammates_ask") {
    const { teammate, prompt, context, cwd, model, effort, fallback, allow_read_tools, allow_write, timeout_sec } = args;
    if (!prompt || typeof prompt !== "string") return { content: [{ type: "text", text: "Error: `prompt` is required." }], isError: true };
    const startAll = Date.now();
    const store = loadStore();
    const project = resolveProjectForCwd(store, cwd);
    const effectiveCwd = cwd || (project?.path && fs.existsSync(project.path) ? project.path : undefined);
    const enableFallback = typeof fallback === "boolean" ? fallback : project.failover;
    const enableReadTools = typeof allow_read_tools === "boolean" ? allow_read_tools : project.allowReadTools;
    const enableWrite = typeof allow_write === "boolean" ? allow_write : project.allowWrite;
    const timeoutSec = typeof timeout_sec === "number" ? timeout_sec : DEFAULT_TIMEOUT_SEC;

    const [primaryDomain] = detectTaskDomains(prompt);
    let primary = teammate;
    if (primary === "auto") {
      const ranked = rankClustersForDomain(project, store, primaryDomain).filter((r) => r.agent !== "gemini");
      primary = ranked[0]?.agent || "chatgpt";
    }

    const candidates = [primary];
    if (enableFallback) {
      for (const agent of project.failoverOrder) {
        if (agent === "claude" && project.claudeLite?.enabled && project.claudeLite?.blockImplicitWake && primary !== "claude") continue;
        if (!candidates.includes(agent) && project.members[agent]) candidates.push(agent);
      }
      if (!candidates.includes("gemini")) candidates.push("gemini");
    }

    const failedAttempts = [];
    for (const candidate of candidates) {
      if (candidate === "gemini") {
        recordHistory({ projectName: project.name, mode: "ask", domains: [primaryDomain], promptPreview: prompt.slice(0, 100), participants: ["gemini"], leader: project.leader, relayedFrom: failedAttempts.map((f) => f.provider), relayedTo: "gemini", durationMs: Date.now() - startAll, ok: true });
        return {
          content: [{ type: "text", text: ["### ⚡ Relais automatique → Gemini (Antigravity)", ...failedAttempts.map((f) => `- **${AGENT_LABELS[f.provider]}** : ${f.error}`), "", "**Action Gemini** : Prends directement le relais."].join("\n") }],
          structuredContent: { relayedTo: "gemini", failedAttempts, project: project.name },
        };
      }
      if (enableFallback && isAgentInCooldown(store, candidate)) {
        failedAttempts.push({ provider: candidate, errorKind: "quota_cooldown", error: store.health[candidate]?.reason || "Pause quota active" });
        continue;
      }

      const subAgent = SUBAGENTS.find((s) => s.cluster === candidate && s.isMaster) || pickSubAgentForCluster(candidate, primaryDomain, null, false);
      const tierCfg = resolveTierModel(candidate, "master", project, subAgent, store);
      const res = await runSingleCli(candidate, {
        prompt,
        context: context || "",
        roleHeader: buildRoleHeader(candidate, project, subAgent),
        cwd: effectiveCwd,
        model: (candidate === primary && model) || tierCfg.model,
        effort: effort || tierCfg.effort,
        allowTools: enableReadTools,
        allowWrite: enableWrite,
        cacheEnabled: project.eco?.cacheEnabled !== false,
        cacheTtlSecs: project.eco?.cacheTtlSecs || 1800,
        timeoutSec,
      });

      if (res.ok) {
        const sec = (res.elapsedMs / 1000).toFixed(1);
        const relayBanner = failedAttempts.length > 0 ? `> ⚡ **Relais auto** : ${failedAttempts.map((f) => AGENT_LABELS[f.provider]).join(", ")} → **${AGENT_LABELS[candidate]}**.\n\n` : "";
        recordHistory({ projectName: project.name, mode: "ask", domains: [primaryDomain], promptPreview: prompt.slice(0, 100), participants: [candidate], leader: project.leader, relayedFrom: failedAttempts.map((f) => f.provider), relayedTo: failedAttempts.length > 0 ? candidate : null, durationMs: Date.now() - startAll, ok: true });
        return {
          content: [{ type: "text", text: `${relayBanner}### ${AGENT_LABELS[candidate]} · ${subAgent.name} (${sec}s${res.cached ? " · ⚡ Cache" : ""})\n\n${res.text}` }],
          structuredContent: { provider: candidate, subAgent: subAgent.id, cached: Boolean(res.cached), relayedFrom: failedAttempts.map((f) => f.provider), elapsedMs: res.elapsedMs },
        };
      }
      failedAttempts.push(res);
      if (!enableFallback) break;
    }

    return { content: [{ type: "text", text: `Échec :\n${failedAttempts.map((f) => `- **${AGENT_LABELS[f.provider]}**: ${f.error}`).join("\n")}` }], isError: true };
  }

  if (name === "teammates_panel") {
    const store = loadStore();
    const project = resolveProjectForCwd(store, args.cwd);
    const effectiveMode = VALID_MODES.includes(args.mode) ? args.mode : project.mode || "multiswarm";
    if (effectiveMode === "relay") {
      return handleToolCall("teammates_ask", {
        teammate: "auto",
        prompt: args.prompt,
        context: args.gemini_view ? `${args.context || ""}\n\nNote Gemini:\n${args.gemini_view}`.trim() : args.context,
        cwd: args.cwd,
        timeout_sec: args.timeout_sec,
      });
    }
    return handleToolCall("teammates_swarm_run", {
      session_id: args.session_id,
      prompt: args.prompt,
      context: args.context,
      gemini_view: args.gemini_view,
      cwd: args.cwd,
      timeout_sec: args.timeout_sec,
    });
  }

  return { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true };
}

function readAppHtml() {
  if (fs.existsSync(APP_HTML_PATH)) return fs.readFileSync(APP_HTML_PATH, "utf8");
  return "<!doctype html><html><body><p>Teammates UI bundle not found.</p></body></html>";
}

export async function handleMessage(msg) {
  if (!msg || typeof msg !== "object") return null;
  const { id, method, params } = msg;
  if (id === undefined || id === null) return null;

  try {
    if (method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: params?.protocolVersion || "2024-11-05",
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
        },
      };
    }
    if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
    if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
    if (method === "tools/call") {
      const result = await handleToolCall(params?.name, params?.arguments || {});
      return { jsonrpc: "2.0", id, result };
    }
    if (method === "resources/list") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          resources: [
            {
              uri: APP_URI,
              name: "Teammates Spatial Eco-Swarm Studio",
              description: "Live 3-AI Spatial Swarm, Rust Eco-Engine, Claude-Lite Guardian, Quota Analytics & Shared ADR Memory.",
              mimeType: "text/html;profile=mcp-app",
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        },
      };
    }
    if (method === "resources/read") {
      if (typeof params?.uri === "string" && params.uri.startsWith("ui://teammates/")) {
        return {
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
        };
      }
      return { jsonrpc: "2.0", id, error: { code: -32002, message: `Resource not found: ${params?.uri}` } };
    }
    return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
  } catch (err) {
    logErr("Error handling message:", err?.stack || String(err));
    return { jsonrpc: "2.0", id, error: { code: -32603, message: err?.message || "Internal error" } };
  }
}

// Run only when executed directly (not imported by tests)
const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

if (isMain) {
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
        .finally(() => {
          rustCore.shutdown();
          process.exit(0);
        });
    } else {
      process.exit(0);
    }
  } else {
    let buffer = "";
    let inFlight = 0;
    let stdinEnded = false;

    const maybeExit = () => {
      if (stdinEnded && inFlight === 0) {
        rustCore.shutdown();
        process.exit(0);
      }
    };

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
            .then((resp) => {
              if (resp) sendJson(resp);
            })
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
}
