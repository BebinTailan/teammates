import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import {
  AGENT_LABELS,
  ALL_AGENTS,
  DEFAULT_SKILL_MATRIX,
  DEFAULT_TIMEOUT_SEC,
  DOMAINS,
  SPECIALTY_POOL,
  SUBAGENTS,
  VALID_EXEC_MODES,
} from "./constants.mjs";
import { buildRoleHeader, getCliDiscovery, resolveTierModel, runSingleCli } from "./cli-runners.mjs";
import { extractCrispSummary, summarizeWithLocalLlm } from "./local-llm.mjs";
import { rustCore } from "./rust-bridge.mjs";
import { applyWorktreeToRepo, captureWorktreeDiff, createIsolatedWorktree, discardWorktree, isGitRepo, rollbackWorktreePatch, verifyWorktreeWithCommand } from "./worktree.mjs";
import { appendJournalEvent, getResumableWorkers, reconcileInterruptedRun, summarizeJournal } from "./journal.mjs";
import {
  acquireSessionLease,
  CACHE_DIR,
  defaultUsageStats,
  estimateQuotaWeight,
  getHandle,
  isAgentInCooldown,
  loadLiveRun,
  loadStore,
  normalizeUsageStats,
  recordHistory,
  recordSavings,
  redactSecrets,
  resolveEffectiveSessionId,
  sanitizeSessionId,
  saveLiveRun,
  updateSkillRating,
} from "./store.mjs";

// Central active worker registry: `${sessionId}::${workerId}` -> { controller, attemptId, runId, startedAt }
const activeWorkers = new Map();

function hasActiveWorkersInSession(sid, excludeWorkerId = null) {
  const prefix = `${sid}::`;
  for (const [k] of activeWorkers.entries()) {
    if (k.startsWith(prefix) && (!excludeWorkerId || k !== `${prefix}${excludeWorkerId}`)) {
      return true;
    }
  }
  return false;
}

export function reconcileSessionRun(run) {
  if (!run) return { changed: false, interruptedWorkers: [], resumableWorkers: [] };
  const rec = reconcileInterruptedRun(run, activeWorkers);
  if (rec.changed) {
    saveLiveRun(run);
  }
  return rec;
}

export async function resumeFailedWorkers({ sessionId, project, cwd }) {
  const sid = sanitizeSessionId(sessionId);
  if (!sid) return { ok: false, resumed: [], message: "Session invalide." };
  const realCodex = getCliDiscovery().resolvedDefaults.chatgpt.master;
  const run = loadLiveRun(sid, realCodex);
  if (!run) return { ok: false, resumed: [], message: "Session introuvable." };

  reconcileSessionRun(run);
  const resumable = getResumableWorkers(run);
  if (resumable.length === 0) {
    return { ok: true, resumed: [], message: "Tous les workers sont déjà terminés — rien à reprendre (0 token dépensé)." };
  }

  const resumeId = `res-${crypto.randomUUID().slice(0, 8)}`;
  appendJournalEvent(sid, {
    type: "run_resume",
    runId: run.runId,
    resumeId,
    workers: resumable.map((w) => w.id),
  });

  const results = await Promise.all(
    resumable.map((w) => retrySingleWorker({ sessionId: sid, workerId: w.id, project, cwd }))
  );
  const okCount = results.filter((r) => r.ok).length;
  appendJournalEvent(sid, {
    type: "run_end",
    runId: run.runId,
    resumeId,
    status: okCount === resumable.length ? "completed" : "partial",
  });
  return {
    ok: okCount > 0,
    resumed: resumable.map((w) => w.handle),
    message: `⚡ Reprise sélective terminée : ${okCount}/${resumable.length} worker(s) récupéré(s) (workers déjà réussis préservés).`,
  };
}

export function cancelActiveWorker(sessionId, workerId) {
  const sid = sanitizeSessionId(sessionId);
  if (!sid || !workerId) return { ok: false, message: "Paramètres invalides." };
  const key = `${sid}::${workerId}`;
  const entry = activeWorkers.get(key);
  if (entry) {
    try {
      entry.controller.abort();
    } catch {
      // idempotent
    }
    activeWorkers.delete(key);
  }
  const run = loadLiveRun(sid, getCliDiscovery().resolvedDefaults.chatgpt.master);
  if (run?.nodeStates?.[workerId]) {
    run.nodeStates[workerId] = {
      ...run.nodeStates[workerId],
      status: "cancelled",
      taskLabel: "⏹ Annulé",
    };
    delete run.nodeStates[workerId].liveActivity;
    delete run.nodeStates[workerId].livePreview;
    delete run.nodeStates[workerId].liveThought;
    delete run.nodeStates[workerId].startedAt;
    saveLiveRun(run);
  }
  return { ok: true, wasRunning: Boolean(entry), message: entry ? `⏹ ${workerId} interrompu proprement.` : `Statut de ${workerId} marqué annulé.` };
}

export async function retrySingleWorker({ sessionId, workerId, project, cwd }) {
  const sid = sanitizeSessionId(sessionId);
  if (!sid || !workerId) return { ok: false, message: "Session ou worker manquant." };
  // Ensure any previous attempt is cleanly aborted first
  cancelActiveWorker(sid, workerId);
  const realCodex = getCliDiscovery().resolvedDefaults.chatgpt.master;
  const run = loadLiveRun(sid, realCodex);
  if (!run) return { ok: false, message: "Session introuvable." };
  const worker = run.roster?.find((w) => w.id === workerId);
  if (!worker || worker.cluster === "gemini") {
    return { ok: false, message: "Seuls les workers ChatGPT / Claude peuvent être relancés individuellement." };
  }

  const store = loadStore();
  const effectiveCwd = cwd || (project?.path && fs.existsSync(project.path) ? project.path : undefined);
  const taskPrompt = run.nodeStates?.[workerId]?.lastPrompt || run.prompt || "Poursuis ta tâche assignée.";
  const priorCtx = buildPriorBoardDigest(run);
  const tier = worker.isMaster ? "master" : "worker";
  const tierCfg = resolveTierModel(worker.cluster, tier, project, worker, store);
  const attemptId = crypto.randomUUID().slice(0, 8);
  const controller = new AbortController();
  const regKey = `${sid}::${worker.id}`;
  activeWorkers.set(regKey, { controller, attemptId, runId: run.runId, startedAt: Date.now() });

  run.status = "running";
  run.nodeStates[worker.id] = {
    ...(run.nodeStates[worker.id] || {}),
    status: "working",
    attemptId,
    lastPrompt: taskPrompt,
    taskLabel: `↻ Retry · ${tierCfg.badge}`,
  };
  saveLiveRun(run);
  appendJournalEvent(sid, { type: "worker_start", runId: run.runId, workerId: worker.id, attemptId, retry: true });

  const sink = createNodeStreamSink(run, worker.id, `↻ Retry · ${tierCfg.badge}`, attemptId);
  let activeWt = null;
  if (project.worktreeMode && project.allowWrite && !worker.isJudge && isGitRepo(effectiveCwd)) {
    activeWt = createIsolatedWorktree(effectiveCwd, worker.handle);
  }
  try {
    const res = await runSingleCli(worker.cluster, {
      prompt: taskPrompt,
      context: priorCtx,
      roleHeader: buildRoleHeader(worker.cluster, project, worker),
      cwd: activeWt ? activeWt.wtPath : effectiveCwd,
      model: tierCfg.model,
      effort: tierCfg.effort,
      allowTools: project.allowReadTools && !worker.isJudge,
      allowWrite: Boolean(project.allowWrite && !worker.isJudge),
      cacheEnabled: false, // Explicit retry bypasses cache!
      bypassCache: true,
      onStreamEvent: (ev) => sink.onEvent(ev),
      signal: controller.signal,
      timeoutSec: DEFAULT_TIMEOUT_SEC,
    });
    const isCurrent = activeWorkers.get(regKey)?.attemptId === attemptId;
    if (isCurrent) activeWorkers.delete(regKey);
    if (!isCurrent) return { ok: false, message: "Tentative remplacée." };

    if (res.ok) {
      setNodeStatus(run, worker.id, "done", { taskLabel: tierCfg.badge, attemptId });
      appendJournalEvent(sid, { type: "worker_done", runId: run.runId, workerId: worker.id, attemptId, elapsedMs: res.elapsedMs || 0 });
      pushRunEvent(run, {
        phase: "done",
        from: worker.id,
        to: run.roster?.[0]?.id || worker.id,
        kind: "deliverable",
        title: `↻ Retry réussi · ${worker.handle} [${tierCfg.badge}]`,
        content: res.text,
        elapsedMs: res.elapsedMs,
        usage: res.usage,
      });
      if (!hasActiveWorkersInSession(sid)) {
        run.status = "completed";
        run.phase = "done";
      }
      saveLiveRun(run);
      return { ok: true, message: `↻ ${worker.handle} relancé et terminé avec succès.` };
    }
    setNodeStatus(run, worker.id, res.cancelled ? "cancelled" : "error", { taskLabel: res.cancelled ? "⏹ Annulé" : "Erreur Retry", attemptId });
    appendJournalEvent(sid, {
      type: res.cancelled ? "worker_cancelled" : "worker_error",
      runId: run.runId,
      workerId: worker.id,
      attemptId,
      reason: String(res.error || res.errorKind || "retry_failed").slice(0, 160),
    });
    if (!hasActiveWorkersInSession(sid)) {
      run.status = "completed";
    }
    saveLiveRun(run);
    return { ok: false, message: res.error || "Échec du retry." };
  } finally {
    sink.finish();
    if (activeWorkers.get(regKey)?.attemptId === attemptId) activeWorkers.delete(regKey);
    if (activeWt) {
      const diffInfo = captureWorktreeDiff(activeWt);
      if (diffInfo.hasChanges) {
        let verifyRes = null;
        if (project.verification?.enabled && project.verification?.command) {
          verifyRes = await verifyWorktreeWithCommand(activeWt, project.verification.command, {
            timeoutSec: project.verification.timeoutSec || 90,
            allowScriptEdits: false,
          });
        }
        run.worktrees = Array.isArray(run.worktrees) ? run.worktrees : [];
        run.worktrees.push({
          ...activeWt,
          attemptId,
          status: "ready",
          stat: diffInfo.stat,
          files: diffInfo.files,
          touchedScripts: diffInfo.touchedScripts,
          patch: diffInfo.patch,
          fullPatchLength: diffInfo.fullPatchLength,
          snapshotHash: diffInfo.snapshotHash,
          verification: verifyRes,
        });
        saveLiveRun(run);
      } else {
        discardWorktree(activeWt);
      }
    }
  }
}

export function parseExplicitCounts(promptText) {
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

export function makeWorkerDef(cluster, spec, idx, customPatch = {}) {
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

export function detectTaskDomains(promptText) {
  const t = String(promptText || "").toLowerCase();
  const scores = { architecture: 1, implementation: 2, security: 1, algorithms: 1, frontend_ux: 1, debugging: 1 };
  if (/architect|structure|design|pattern|schema|system|microservice|plugin|api|module|plan/i.test(t)) scores.architecture += 4;
  if (/code|implement|create|build|write|refactor|feature|ajout|fonction|script|typescript|python|node|rust/i.test(t)) scores.implementation += 4;
  if (/secur|sécur|auth|token|vuln|permission|xss|csrf|inject|fiabil|robust|audit|safe/i.test(t)) scores.security += 5;
  if (/algo|optim|perf|latenc|fast|complexit|scale|cache|concurren|parallel|data/i.test(t)) scores.algorithms += 4;
  if (/ui|ux|interface|css|style|design|layout|theme|thème|bouton|panneau|visuel|frontend|react|html/i.test(t)) scores.frontend_ux += 5;
  if (/bug|fix|erreur|error|crash|test|verif|vérif|debug|cassé|issue|fail/i.test(t)) scores.debugging += 5;
  return Object.entries(scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([id]) => id);
}

export function rankClustersForDomain(project, store, domainId) {
  const stats = normalizeUsageStats(store?.usageStats);
  const strat = project?.loadStrategy || "claude_lite";
  const claudeLiteOn = Boolean(project?.claudeLite?.enabled) || strat === "claude_lite";

  return ALL_AGENTS.filter((a) => project.members[a])
    .map((a) => {
      const base = project.skillMatrix?.[a]?.[domainId] ?? DEFAULT_SKILL_MATRIX[a][domainId];
      const cooldownPenalty = isAgentInCooldown(store, a) ? 55 : 0;
      const units5h = stats[a]?.window5hUnits || 0;
      const loadPenalty = strat === "handoff_preserve" ? 0 : Math.min(28, Math.round(units5h * 1.5));
      // Claude-Lite Guardian applies a strong preference penalty against Claude unless needed
      const claudeLitePenalty = a === "claude" && claudeLiteOn ? 24 : 0;
      return {
        agent: a,
        rating: base - cooldownPenalty - loadPenalty - claudeLitePenalty,
        rawRating: base,
        pressure5hPct: stats[a]?.pressure5hPct || 0,
      };
    })
    .sort((a, b) => b.rating - a.rating);
}

export function pickSubAgentForCluster(cluster, primaryDomain, secondaryDomain, wantJudge = false) {
  const candidates = SUBAGENTS.filter((s) => s.cluster === cluster);
  if (wantJudge) return candidates.find((s) => s.isJudge) || candidates[candidates.length - 1];
  const nonJudges = candidates.filter((s) => !s.isJudge);
  const exact = nonJudges.find((s) => s.domains[0] === primaryDomain);
  if (exact) return exact;
  const partial = nonJudges.find((s) => s.domains.includes(primaryDomain) || (secondaryDomain && s.domains.includes(secondaryDomain)));
  return partial || nonJudges[0];
}

export function planDynamicRoster({ prompt, project, store, resolvedExecMode, requestedWorkers, geminiView, effectiveLeader, routeDecision = null }) {
  const activeClusters = ALL_AGENTS.filter((a) => project.members[a] && !(a === "gemini" && project.geminiZeroToken));
  if (activeClusters.length === 0) activeClusters.push("gemini");

  const claudeLiteOn = Boolean(project.claudeLite?.enabled) || project.loadStrategy === "claude_lite";
  const claudeAllowed = routeDecision ? routeDecision.claudeAllowed : true;
  const claudeCap = routeDecision ? routeDecision.claudeMaxWorkers : claudeLiteOn ? 1 : 8;

  // 1. Explicit LLM-planned dynamic workers array
  if (Array.isArray(requestedWorkers) && requestedWorkers.length > 0) {
    const usedHandles = new Set();
    const out = [];
    let claudeCount = 0;
    for (let i = 0; i < Math.min(20, requestedWorkers.length); i++) {
      const rw = requestedWorkers[i] || {};
      let cluster = ALL_AGENTS.includes(rw.cluster) && activeClusters.includes(rw.cluster) ? rw.cluster : activeClusters[0];
      if (cluster === "claude" && claudeLiteOn && claudeCount >= Math.max(1, claudeCap)) {
        if (activeClusters.includes("chatgpt")) {
          cluster = "chatgpt";
          recordSavings({ claudeCallsOffloaded: 1, claudeLiteTokens: 1600 });
        }
      }
      if (cluster === "claude") claudeCount++;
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

  // 2. Natural-language explicit counts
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

  // 3. NORMAL / DEBATE mode: 1 Master per active AI, offloading Claude if Claude-Lite marks task low-complexity
  if (resolvedExecMode === "normal" || resolvedExecMode === "debate") {
    const chosenClusters = activeClusters.filter((cl) => {
      if (cl === "claude" && claudeLiteOn && !claudeAllowed && resolvedExecMode !== "debate" && activeClusters.includes("chatgpt")) {
        recordSavings({ claudeCallsOffloaded: 1, claudeLiteTokens: 1800 });
        return false;
      }
      return true;
    });
    return chosenClusters.map((cluster) =>
      makeWorkerDef(cluster, SPECIALTY_POOL[cluster][0], 0, {
        isMaster: true,
        isJudge: false,
        role: resolvedExecMode === "debate" ? "Vote & Position (Débat Éco)" : SPECIALTY_POOL[cluster][0].role,
        view: cluster === "gemini" ? geminiView : "",
      })
    );
  }

  // 4. SWARM mode: Elastic facet-based spawning weighted by Competence Matrix + Claude-Lite Guardian
  const t = String(prompt || "");
  const detectedFacets = [];
  if (/architect|structure|design|schema|plugin|module|system|plan/i.test(t))
    detectedFacets.push({ domain: "architecture", focus: "Architecture système, découpage modulaire et contrats" });
  if (/code|implement|build|create|write|feature|fonction|script|backend|api|rust/i.test(t))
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
    let winner = ranked[0]?.agent || cliClusters[0];
    if (winner === "claude" && (!claudeAllowed || countByCluster.claude >= claudeCap)) {
      if (cliClusters.includes("chatgpt")) {
        winner = "chatgpt";
        recordSavings({ claudeCallsOffloaded: 1, claudeLiteTokens: 1600 });
      } else if (!claudeAllowed) {
        continue;
      }
    }
    if (!winner) continue;
    const idx = countByCluster[winner];
    const nonJudges = SPECIALTY_POOL[winner].filter((p) => !p.isJudge);
    const spec =
      nonJudges.find((p) => p.domain === facet.domain && !usedHandles.has(`@${winner === "chatgpt" ? "gpt" : winner}-${p.slug}`)) ||
      nonJudges[idx % nonJudges.length];
    addW(makeWorkerDef(winner, spec, idx, { isMaster: idx === 0, isJudge: false, domain: facet.domain, task: facet.focus }));
  }

  for (const cli of cliClusters) {
    if (cli === "claude" && (!claudeAllowed || claudeCap === 0)) continue;
    if (countByCluster[cli] === 0) {
      addW(
        makeWorkerDef(cli, SPECIALTY_POOL[cli][0], 0, {
          isMaster: true,
          isJudge: false,
          task: cli === "claude" && claudeLiteOn ? "Revue chirurgicale sécurité & invariants (Claude-Lite)" : "Contre-proposition technique et alternatives",
        })
      );
    }
  }

  // Smart Jury spawning: in Claude-Lite / Eco mode, only ChatGPT Judge runs (never wakes extra Claude judge!)
  const juryMode = routeDecision?.juryMode || (claudeLiteOn ? "lite_chatgpt" : "cross_swarm");
  if (project.autoJudge && juryMode !== "off" && cliClusters.length >= 1) {
    for (const cli of cliClusters) {
      if (cli === "claude" && (juryMode === "lite_chatgpt" || claudeLiteOn)) {
        recordSavings({ claudeCallsOffloaded: 1, claudeLiteTokens: 1400 });
        continue;
      }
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

/**
 * Throttled live-streaming sink for a running worker node.
 * Publishes first event immediately, throttles subsequent disk flushes (~250ms),
 * caps preview to last 1,800 chars, and redacts any secrets before touching UI state.
 */
export function createNodeStreamSink(run, nodeId, baseLabel = "", attemptId = null) {
  let preview = "";
  let thought = "";
  let activity = baseLabel;
  let lastFlush = 0;
  let timer = null;
  let closed = false;
  const startedAt = Date.now();

  const flush = () => {
    if (closed || !run.nodeStates?.[nodeId]) return;
    if (attemptId && run.nodeStates[nodeId].attemptId && run.nodeStates[nodeId].attemptId !== attemptId) return;
    lastFlush = Date.now();
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    const cleanPrev = redactSecrets(preview);
    const cleanThought = redactSecrets(thought);
    run.nodeStates[nodeId] = {
      ...run.nodeStates[nodeId],
      startedAt,
      liveActivity: activity,
      liveThought: cleanThought.slice(-220),
      livePreview: cleanPrev.length > 1800 ? `…${cleanPrev.slice(-1799)}` : cleanPrev,
      streamUpdatedAt: lastFlush,
    };
    saveLiveRun(run);
  };

  const scheduleFlush = (immediate = false) => {
    if (closed) return;
    const elapsed = Date.now() - lastFlush;
    if (immediate || lastFlush === 0 || elapsed >= 250) {
      flush();
    } else if (!timer) {
      timer = setTimeout(flush, 250 - elapsed);
    }
  };

  return {
    onEvent(ev) {
      if (closed || !ev) return;
      if (ev.kind === "phase" && ev.label) {
        activity = String(ev.label).slice(0, 64);
        scheduleFlush(true);
      } else if (ev.kind === "thought" && ev.text) {
        thought = String(ev.text).replace(/\s+/g, " ").trim();
        activity = "🧠 Raisonnement…";
        scheduleFlush(true);
      } else if (ev.kind === "delta" && ev.text) {
        preview += ev.text;
        if (!activity || activity.startsWith("Connexion")) activity = "✍️ Rédaction…";
        scheduleFlush(false);
      } else if (ev.kind === "replace" && ev.text) {
        preview = ev.text;
        activity = "✅ Réponse reçue…";
        scheduleFlush(true);
      }
    },
    finish() {
      closed = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (run.nodeStates?.[nodeId]) {
        delete run.nodeStates[nodeId].livePreview;
        delete run.nodeStates[nodeId].liveActivity;
        delete run.nodeStates[nodeId].liveThought;
        delete run.nodeStates[nodeId].startedAt;
      }
    },
  };
}

/**
 * Captures compact unified=2 git diff hunks (capped at 128 KiB, excluding lockfiles/binaries)
 * so Rust BM25 packer prioritizes actively edited code (priority=2) and hashes diff content into workspaceFp.
 */
async function captureGitDiffHunksAsync(cwd) {
  if (!cwd || !fs.existsSync(cwd)) return { hunks: [], diffHash: "clean" };
  const runGit = (args) =>
    new Promise((resolve) => {
      try {
        const child = spawn("git", args, { cwd, windowsHide: true });
        let out = "";
        const t = setTimeout(() => {
          try {
            child.kill();
          } catch {
            // ignore
          }
          resolve("");
        }, 2500);
        child.stdout.on("data", (d) => {
          if (out.length < 131072) out += d.toString("utf8");
        });
        child.on("error", () => {
          clearTimeout(t);
          resolve("");
        });
        child.on("close", (code) => {
          clearTimeout(t);
          resolve(code === 0 ? out : "");
        });
      } catch {
        resolve("");
      }
    });

  let raw = await runGit(["diff", "--no-ext-diff", "--no-textconv", "--no-color", "--unified=2", "HEAD", "--", ".", ":(exclude)*lock*", ":(exclude)*.min.*"]);
  if (!raw.trim()) {
    raw = await runGit(["diff", "--no-ext-diff", "--no-textconv", "--no-color", "--unified=2", "--", ".", ":(exclude)*lock*", ":(exclude)*.min.*"]);
  }
  if (!raw.trim()) return { hunks: [], diffHash: "clean" };

  const diffHash = crypto.createHash("sha256").update(raw).digest("hex").slice(0, 12);
  const files = raw.split(/^diff --git /m).filter((s) => s.trim());
  const hunks = [];
  for (const f of files.slice(0, 10)) {
    const lines = f.split(/\r?\n/);
    const header = lines[0] || "";
    if (/Binary files|package-lock|yarn\.lock|Cargo\.lock|ui\/app\.html/i.test(header)) continue;
    const chunk = `diff --git ${f.slice(0, 2200).trim()}`;
    hunks.push({ id: `diff-${hunks.length}`, text: chunk, priority: 2 });
  }
  return { hunks, diffHash };
}

/**
 * Non-blocking async git status + git diff hunks + Rust workspace scanner.
 */
async function buildWorkspaceSnapshotAsync(cwd) {
  if (!cwd || !fs.existsSync(cwd)) return { mapText: "", diffHunks: [], fingerprint: "none" };
  const [scan, diffRes, gitText] = await Promise.all([
    rustCore.call("scan_workspace", { cwd, maxFiles: 180, maxDepth: 4 }),
    captureGitDiffHunksAsync(cwd),
    new Promise((resolve) => {
      try {
        const child = spawn("git", ["status", "--short"], { cwd, windowsHide: true });
        let out = "";
        const t = setTimeout(() => {
          try {
            child.kill();
          } catch {
            // ignore
          }
          resolve("");
        }, 2500);
        child.stdout.on("data", (d) => (out += d.toString("utf8")));
        child.on("error", () => {
          clearTimeout(t);
          resolve("");
        });
        child.on("close", (code) => {
          clearTimeout(t);
          if (code === 0 && out.trim()) {
            resolve(`Git status:\n${out.trim().split(/\r?\n/).slice(0, 15).join("\n")}`);
          } else {
            resolve("");
          }
        });
      } catch {
        resolve("");
      }
    }),
  ]);

  const mapText = [scan?.compactMap || "", gitText].filter(Boolean).join("\n");
  return {
    mapText,
    diffHunks: diffRes.hunks,
    fingerprint: `${scan?.fingerprint || "none"}-${diffRes.diffHash}`,
  };
}

/**
 * Zero-cost pre-flight mission estimator (ZERO CLI calls, ZERO quota reservations).
 * Powers the live Bottom Quick-Composer cost chip and SimHash advisory detection.
 */
export async function estimateMissionPreflight({ project, prompt, context = "", cwd, execMode = null }) {
  const cleanPrompt = String(prompt || "").trim();
  if (!cleanPrompt) {
    return {
      inputTokens: 0,
      outputTokensEstimate: 0,
      compressionPct: 0,
      claudeCallsExpected: 0,
      chatgptCallsExpected: 0,
      quotaUnits: { chatgpt: 0, claude: 0 },
      cacheStatus: "none",
      similarHit: null,
      rationale: "",
    };
  }

  const store = loadStore();
  const stats = normalizeUsageStats(store.usageStats);
  const claudeLiteOn = Boolean(project.claudeLite?.enabled) || project.loadStrategy === "claude_lite";
  const route = await rustCore.call("route", {
    prompt: cleanPrompt,
    strategy: project.loadStrategy || "claude_lite",
    claudeLiteEnabled: claudeLiteOn,
    claudeMaxTier: project.claudeLite?.maxTier || "sonnet",
    claudeMaxSharePct: project.claudeLite?.maxSharePct ?? 25,
    chatgptPressurePct: stats.chatgpt.pressure5hPct || 0,
    claudePressurePct: stats.claude.pressure5hPct || 0,
    chatgptEnabled: Boolean(project.members.chatgpt),
    claudeEnabled: Boolean(project.members.claude),
    geminiEnabled: Boolean(project.members.gemini && !project.geminiZeroToken),
    chatgptCooldown: isAgentInCooldown(store, "chatgpt"),
    claudeCooldown: isAgentInCooldown(store, "claude"),
    execMode: VALID_EXEC_MODES.includes(execMode) ? execMode : project.execMode || "auto",
  });

  const effectiveCwd = cwd || (project?.path && fs.existsSync(project.path) ? project.path : undefined);
  const [promptEst, wsObj] = await Promise.all([
    rustCore.call("estimate_tokens", { text: cleanPrompt, calibration: store.savings?.tokenCalibration || 1.0 }),
    project.includeWorkspaceContext ? buildWorkspaceSnapshotAsync(effectiveCwd) : Promise.resolve({ mapText: "", diffHunks: [], fingerprint: "none" }),
  ]);

  const sections = [
    ...(context ? [{ id: "user_ctx", text: context, priority: 2 }] : []),
    ...wsObj.diffHunks,
    ...(wsObj.mapText ? [{ id: "ws_map", text: wsObj.mapText, priority: 1 }] : []),
  ];
  const packed = await rustCore.call("pack_context", {
    prompt: cleanPrompt,
    maxTokens: Math.min(project.eco?.maxContextTokens || 2800, route?.recommendedContextBudgetTokens || 2800),
    aggressiveness: project.eco?.compression || "balanced",
    calibration: store.savings?.tokenCalibration || 1.0,
    sections,
  });

  const targeted = detectTargetedSubAgent(cleanPrompt);
  const claudeCalls = targeted
    ? targeted.cluster === "claude"
      ? 1
      : 0
    : route?.claudeAllowed
      ? route.claudeMaxWorkers || 1
      : 0;
  const chatgptCalls = targeted
    ? targeted.cluster === "chatgpt"
      ? 1
      : 0
    : (route?.chatgptWorkers || 1) + (route?.juryMode === "lite_chatgpt" ? 1 : 0);

  const perCallIn = (promptEst?.tokens || 20) + (packed?.packedTokens || 0) + 120;
  const totalIn = perCallIn * Math.max(1, claudeCalls + chatgptCalls);
  const estOutPerCall = route?.complexity === "high" ? 750 : route?.complexity === "medium" ? 450 : 250;
  const totalOut = estOutPerCall * Math.max(1, claudeCalls + chatgptCalls);

  const gptTier = resolveTierModel("chatgpt", "master", project, null, store);
  const claudeTier = resolveTierModel("claude", "worker", project, null, store);
  const gptUnits = Math.round(chatgptCalls * estimateQuotaWeight(gptTier.model || "gpt-6.3-astra", estOutPerCall) * 100) / 100;
  const claudeUnits = Math.round(claudeCalls * estimateQuotaWeight(claudeTier.model || "haiku", Math.min(350, estOutPerCall)) * 100) / 100;

  // Advisory SimHash L2 check (shadow mode — never auto-serves, just informs!)
  let similarHit = null;
  if (project.eco?.cacheEnabled !== false) {
    const sim = await rustCore.call("cache_find_similar", {
      cacheDir: CACHE_DIR,
      provider: chatgptCalls > 0 ? "chatgpt" : "claude",
      workspaceFp: wsObj.fingerprint,
      prompt: cleanPrompt,
    });
    if (sim?.found) similarHit = sim;
  }

  return {
    inputTokens: totalIn,
    outputTokensEstimate: totalOut,
    compressionPct: packed?.compressionPct || 0,
    diffHunksIncluded: wsObj.diffHunks.length,
    claudeCallsExpected: claudeCalls,
    chatgptCallsExpected: chatgptCalls,
    resolvedExecMode: route?.resolvedExecMode || "normal",
    quotaUnits: { chatgpt: gptUnits, claude: claudeUnits },
    similarHit,
    rationale: route?.rationale || "",
  };
}

export function createOrResumeSwarmRun(project, prompt, detectedDomains, sessionId, resetBoard = false, plannedRoster = []) {
  const sid = sanitizeSessionId(sessionId) || `disc-${crypto.randomUUID().slice(0, 8)}`;
  const realCodex = getCliDiscovery().resolvedDefaults.chatgpt.master;
  const prev = !resetBoard ? loadLiveRun(sid, realCodex) : null;
  if (prev && Array.isArray(prev.messages) && prev.messages.length > 0 && plannedRoster.length > 0) {
    prev.status = "running";
    prev.stale = false;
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
    nodeStates[sa.id] = { status: "waiting", lastScore: null, taskLabel: sa.role, postsCount: 0 };
  }
  const shortTitle = String(prompt || "Multi-Swarm Mission").replace(/\s+/g, " ").trim().slice(0, 72);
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
    stale: false,
    phase: "triage",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    ecoReport: { rawTokens: 0, packedTokens: 0, savedTokens: 0, compressionPct: 0, cacheHits: 0, claudeLiteActive: Boolean(project.claudeLite?.enabled) },
    plan: {
      goal: {
        title: shortTitle,
        line: `${roster.length} agents (${detectedDomains.join(" + ")}) · Jury (${project.qualityThreshold}/10).`,
      },
      threads: [
        { id: "t-triage", title: "Triage & Eco-Routing", goal: "Analyse de complexité, budget tokens et déploiement sur mesure.", workers: triageWorkers, status: "working" },
        { id: "t-build", title: "Exécution Parallèle", goal: "Travaux spécialisés avec compression BM25 & cache SHA-256.", workers: buildWorkers, status: "waiting" },
        ...(juryWorkers.length > 0
          ? [{ id: "t-jury", title: "Jury Croisé & Adaptation", goal: `Évaluation (seuil ${project.qualityThreshold}/10) et révision V2.`, workers: juryWorkers, status: "waiting" }]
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

export function updatePlanThread(run, threadId, status, workers = null) {
  const th = run.plan?.threads?.find((t) => t.id === threadId);
  if (th) {
    th.status = status;
    if (Array.isArray(workers) && workers.length > 0) th.workers = workers;
  }
}

export function pushRunEvent(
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
    cached = false,
    activateEdge = false,
  }
) {
  if (phase) run.phase = phase;
  if (usage && from) {
    const cluster = String(from).split(":")[0];
    if (cluster === "chatgpt" || cluster === "claude") {
      run.usageStats = normalizeUsageStats(run.usageStats);
      const u = run.usageStats[cluster];
      if (!cached) {
        u.calls += 1;
        u.inputTokens += Number(usage.inputTokens) || 0;
        u.outputTokens += Number(usage.outputTokens) || 0;
        u.cachedTokens += Number(usage.cachedTokens) || 0;
        u.totalTokens += Number(usage.totalTokens) || 0;
      } else if (run.ecoReport) {
        run.ecoReport.cacheHits = (run.ecoReport.cacheHits || 0) + 1;
      }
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
    const billed = usage ? Number(usage.billedTokens ?? ((Number(usage.inputTokens) || 0) + (Number(usage.outputTokens) || 0))) : null;
    const cachedTok = usage ? Number(usage.cachedTokens) || 0 : 0;
    if (run.ecoReport && usage) {
      if (cached) {
        run.ecoReport.sessionSavedTokens = (run.ecoReport.sessionSavedTokens || 0) + (Number(usage.cachedTokens) || 0);
      } else {
        run.ecoReport.sessionBilledTokens = (run.ecoReport.sessionBilledTokens || 0) + (billed || 0);
        run.ecoReport.sessionCachedTokens = (run.ecoReport.sessionCachedTokens || 0) + cachedTok;
        const isoBonus = String(from || "").startsWith("claude:") ? 24000 : String(from || "").startsWith("chatgpt:") ? 18000 : 0;
        run.ecoReport.sessionSavedTokens = (run.ecoReport.sessionSavedTokens || 0) + isoBonus + Math.round(cachedTok * 0.9);
      }
    }
    const cleanNote = extractCrispSummary(content || title || "", 125);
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
      note: cleanNote,
      content: content || "",
      score,
      verdict,
      elapsedMs,
      cached: Boolean(cached),
      billedTokens: billed,
      cachedTokens: cachedTok || null,
      tokens: billed || usage?.totalTokens || null,
      outputTokens: usage?.outputTokens || null,
      actualModel: usage?.actualModel || null,
    });
    saveLiveRun(run);
    return seq;
  }
  saveLiveRun(run);
  return null;
}

export function setNodeStatus(run, nodeId, status, extra = {}) {
  if (!run.nodeStates[nodeId]) return;
  run.nodeStates[nodeId] = { ...run.nodeStates[nodeId], status, ...extra };
  saveLiveRun(run);
}

export function deactivateEdges(run, predicate) {
  for (const e of run.activeEdges) {
    if (!predicate || predicate(e)) e.active = false;
  }
  saveLiveRun(run);
}

export function parseJuryVerdict(rawText, threshold = 8.0) {
  const text = String(rawText || "").trim();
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
          parsed.directive ? `- **Directive** : ${parsed.directive}` : "",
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

export function detectTargetedSubAgent(promptText, candidates = SUBAGENTS) {
  const text = String(promptText || "").trim();
  if (/(^|\s)@all\b/i.test(text)) return null;
  const pool = [...candidates, ...SUBAGENTS];
  const seen = new Set();
  const mentioned = [];
  for (const sa of pool) {
    if (seen.has(sa.handle)) continue;
    seen.add(sa.handle);
    const escaped = sa.handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(^|\\s)${escaped}\\b`, "i").test(text)) mentioned.push(sa);
  }
  const cliMentioned = mentioned.filter((s) => s.cluster !== "gemini");
  const distinctClusters = new Set(cliMentioned.map((s) => s.cluster));
  return cliMentioned.length === 1 && distinctClusters.size === 1 ? cliMentioned[0] : null;
}

export function buildPriorBoardDigest(run) {
  if (!run || !Array.isArray(run.messages) || run.messages.length === 0) return "";
  const recent = run.messages
    .filter((m) => m.content && ["deliverable", "adapted", "final", "verdict", "proposal"].includes(m.kind))
    .slice(-4);
  if (recent.length === 0) return "";
  return (
    "Historique récent du Swarm :\n" +
    recent.map((m) => `[#${m.seq} ${m.fromHandle}]: ${String(m.content).slice(0, 380)}`).join("\n---\n")
  );
}

export function parseDebateBallot(rawText, handle, cluster) {
  const txt = String(rawText || "").trim();
  const match = txt.match(/\{[\s\S]*?"vote"[\s\S]*?\}/);
  if (match) {
    try {
      const p = JSON.parse(match[0]);
      const rawVote = String(p.vote || "HYBRID").toUpperCase();
      const vote = ["PRO", "CON", "HYBRID"].includes(rawVote) ? rawVote : "HYBRID";
      const conf = Math.max(1, Math.min(10, Math.round(Number(p.confidence) || 7)));
      return {
        handle,
        cluster,
        vote,
        confidence: conf,
        stance: String(p.stance || p.summary || "").trim().slice(0, 120),
        pros: String(p.pros || "").trim().slice(0, 140),
        risk: String(p.risk || "").trim().slice(0, 140),
      };
    } catch {
      // fall through
    }
  }
  const vote = /\b(CON|NON|CONTRE|REJECT)\b/i.test(txt) ? "CON" : /\b(PRO|OUI|POUR|APPROVE)\b/i.test(txt) ? "PRO" : "HYBRID";
  return {
    handle,
    cluster,
    vote,
    confidence: 7,
    stance: extractCrispSummary(txt, 115),
    pros: "",
    risk: "",
  };
}

export function aggregateDebateBoard(topic, ballots) {
  const counts = { PRO: 0, CON: 0, HYBRID: 0 };
  for (const b of ballots) counts[b.vote] = (counts[b.vote] || 0) + 1;
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const majorityVote = sorted[0]?.[0] || "HYBRID";
  const topCount = sorted[0]?.[1] || 0;
  const consensusPct = ballots.length > 0 ? Math.round((topCount * 100) / ballots.length) : 0;
  return {
    topic: String(topic || "").slice(0, 120),
    majorityVote,
    consensusPct,
    counts,
    ballots,
  };
}

export async function executeMultiSwarmMission({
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
  bypassGate = false,
}) {
  const sidLock = sanitizeSessionId(sessionId || existingRun?.sessionId) || `disc-${crypto.randomUUID().slice(0, 8)}`;
  const ownerTag = crypto.randomUUID().slice(0, 8);
  const releaseLease = acquireSessionLease(sidLock, ownerTag);
  if (!releaseLease && !resetBoard) {
    const current = loadLiveRun(sidLock, getCliDiscovery().resolvedDefaults.chatgpt.master);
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
    const stats = normalizeUsageStats(store.usageStats);
    const effectiveCwd = cwd || (project?.path && fs.existsSync(project.path) ? project.path : undefined);
    const claudeLiteOn = Boolean(project.claudeLite?.enabled) || project.loadStrategy === "claude_lite";

    // Solve optimal Eco-Route via Rust Core!
    const routeDecision = await rustCore.call("route", {
      prompt,
      strategy: project.loadStrategy || "claude_lite",
      claudeLiteEnabled: claudeLiteOn,
      claudeMaxTier: project.claudeLite?.maxTier || "sonnet",
      claudeMaxSharePct: project.claudeLite?.maxSharePct ?? 25,
      chatgptPressurePct: stats.chatgpt.pressure5hPct || 0,
      claudePressurePct: stats.claude.pressure5hPct || 0,
      chatgptEnabled: Boolean(project.members.chatgpt),
      claudeEnabled: Boolean(project.members.claude),
      geminiEnabled: Boolean(project.members.gemini && !project.geminiZeroToken),
      chatgptCooldown: isAgentInCooldown(store, "chatgpt"),
      claudeCooldown: isAgentInCooldown(store, "claude"),
      execMode: VALID_EXEC_MODES.includes(execModeOverride) ? execModeOverride : project.execMode || "auto",
    });

    const primaryDomain = routeDecision?.primaryDomain || detectTaskDomains(prompt)[0];
    const secondaryDomain = routeDecision?.secondaryDomain || detectTaskDomains(prompt)[1];
    const isDebateMode = execModeOverride === "debate" || project.execMode === "debate" || project.mode === "debate";
    const resolvedExecMode = isDebateMode ? "debate" : routeDecision?.resolvedExecMode || "normal";

    const geminiZero =
      Boolean(project.geminiZeroToken) ||
      !project.members.gemini ||
      (!geminiView && !Array.isArray(requestedWorkers) && project.leader === "gemini");

    // In Claude-Lite mode, never promote Claude as autonomous leader when ChatGPT is available!
    const promotedCliLeader =
      project.failoverOrder.find((a) => {
        if (a === "gemini" || !project.members[a] || isAgentInCooldown(store, a)) return false;
        if (a === "claude" && claudeLiteOn && project.claudeLite?.blockImplicitWake && project.members.chatgpt && !isAgentInCooldown(store, "chatgpt")) {
          return false;
        }
        return true;
      }) ||
      (project.members.chatgpt ? "chatgpt" : "claude");

    const effectiveLeader = project.leader === "gemini" && geminiZero ? promotedCliLeader : project.leader;
    const prevRun = !resetBoard ? existingRun || loadLiveRun(sidLock, getCliDiscovery().resolvedDefaults.chatgpt.master) : null;
    const targetedFromPrev = detectTargetedSubAgent(prompt, prevRun?.roster || []);

    const plannedRoster = targetedFromPrev
      ? [makeWorkerDef(effectiveLeader, SPECIALTY_POOL[effectiveLeader][0], 0, { isMaster: true }), targetedFromPrev]
      : planDynamicRoster({
          prompt,
          project,
          store,
          resolvedExecMode,
          requestedWorkers,
          geminiView,
          effectiveLeader,
          routeDecision,
        });

    const priorDigestPreview = !resetBoard ? buildPriorBoardDigest(prevRun) : "";
    const run =
      existingRun ||
      createOrResumeSwarmRun(project, prompt, [primaryDomain, secondaryDomain], sidLock, resetBoard, plannedRoster);
    run.execMode = resolvedExecMode;
    run.routeDecision = routeDecision;

    // Non-blocking Workspace Scan + Git Diff Priority Hunks + Rust BM25 Context Budget Packing!
    const wsObj = project.includeWorkspaceContext ? await buildWorkspaceSnapshotAsync(effectiveCwd) : { mapText: "", diffHunks: [], fingerprint: "none" };
    const ctxBudget = Math.min(
      project.eco?.maxContextTokens || 2800,
      routeDecision?.recommendedContextBudgetTokens || 2800
    );
    const packedCtx = await rustCore.call("pack_context", {
      prompt,
      maxTokens: ctxBudget,
      aggressiveness: project.eco?.compression || "balanced",
      calibration: store.savings?.tokenCalibration || 1.0,
      sections: [
        ...(context ? [{ id: "user_context", text: context, priority: 2 }] : []),
        ...(wsObj.diffHunks || []),
        ...(wsObj.mapText ? [{ id: "workspace_map", text: wsObj.mapText, priority: 1 }] : []),
        ...(priorDigestPreview ? [{ id: "prior_board", text: priorDigestPreview, priority: 0 }] : []),
      ],
    });

    if (packedCtx?.savedTokens > 0) {
      recordSavings({ compressionTokens: packedCtx.savedTokens });
    }
    run.ecoReport = {
      rawTokens: packedCtx?.rawTokens || 0,
      packedTokens: packedCtx?.packedTokens || 0,
      savedTokens: packedCtx?.savedTokens || 0,
      compressionPct: packedCtx?.compressionPct || 0,
      dedupedChunks: packedCtx?.dedupedChunks || 0,
      cacheHits: 0,
      claudeLiteActive: claudeLiteOn,
      rationale: routeDecision?.rationale || "",
    };

    const fullContext = packedCtx?.packedText || "";
    const contextHash = packedCtx?.packedHash || "";

    const rankingPrimary = rankClustersForDomain(project, store, primaryDomain);
    const domainLead = project.autoAssign && rankingPrimary[0] ? rankingPrimary[0].agent : effectiveLeader;

    const roster = run.roster || plannedRoster;
    const coordNode = roster.find((s) => s.cluster === effectiveLeader && s.isMaster) || roster.find((s) => s.isMaster) || roster[0];
    setNodeStatus(run, coordNode.id, "working", { taskLabel: `Mode ${resolvedExecMode.toUpperCase()} · Eco-Router` });

    // Targeted `@handle` single-agent wake-up
    if (targetedFromPrev && project.members[targetedFromPrev.cluster]) {
      const targetedSa = roster.find((s) => s.handle === targetedFromPrev.handle) || targetedFromPrev;
      const reqSeq = pushRunEvent(run, {
        phase: "execute",
        from: coordNode.id,
        to: targetedSa.id,
        mentions: [targetedSa.id],
        kind: "assign",
        title: `Appel ciblé ${targetedSa.handle}`,
        content: `${targetedSa.handle} — Intervention ciblée (0 token sur les autres agents).`,
        activateEdge: true,
      });
      const tier = targetedSa.isMaster ? "master" : "worker";
      const tierCfg = resolveTierModel(targetedSa.cluster, tier, project, targetedSa, store);
      if (tierCfg.downgradedByLite) recordSavings({ claudeDowngrades: 1, claudeLiteTokens: 900 });
      setNodeStatus(run, targetedSa.id, "working", { taskLabel: `${tierCfg.badge} · Réponse ciblée` });
      const tRes = await runSingleCli(targetedSa.cluster, {
        prompt,
        context: fullContext,
        contextHash,
        workspaceFp: wsObj.fingerprint,
        roleHeader: buildRoleHeader(targetedSa.cluster, project, targetedSa),
        cwd: effectiveCwd,
        model: tierCfg.model,
        effort: tierCfg.effort,
        allowTools: project.allowReadTools && !targetedSa.isJudge,
        allowWrite: project.allowWrite,
        cacheEnabled: project.eco?.cacheEnabled !== false,
        cacheTtlSecs: project.eco?.cacheTtlSecs || 1800,
        timeoutSec,
      });
      deactivateEdges(run);
      setNodeStatus(run, targetedSa.id, "waiting", { taskLabel: tRes.cached ? "⚡ Cache Hit" : "Waiting on board" });
      setNodeStatus(run, coordNode.id, "waiting", { taskLabel: "Waiting on board" });
      if (tRes.ok) {
        pushRunEvent(run, {
          phase: "done",
          from: targetedSa.id,
          to: coordNode.id,
          mentions: [coordNode.id],
          refSeq: reqSeq,
          kind: "deliverable",
          title: `Réponse de ${targetedSa.handle}${tRes.cached ? " ⚡ [Cache]" : ""} (re: #${reqSeq})`,
          content: tRes.text,
          elapsedMs: tRes.elapsedMs,
          usage: tRes.usage,
          cached: tRes.cached,
        });
      }
      run.phase = "done";
      run.status = tRes.ok ? "completed" : "failed";
      run.finishedAt = new Date().toISOString();
      run.finalSynthesis = tRes.ok ? tRes.text : tRes.error;
      saveLiveRun(run);
      return { run, reportText: run.finalSynthesis, allCliFailed: !tRes.ok };
    }

    const geminiWorkers = plannedRoster.filter((w) => w.cluster === "gemini");
    const cliExecWorkers = plannedRoster.filter((w) => w.cluster !== "gemini" && !w.isJudge);
    const cliJudgeWorkers = isDebateMode ? [] : plannedRoster.filter((w) => w.cluster !== "gemini" && w.isJudge);

    // HUMAN-IN-THE-LOOP APPROVAL GATE (when approvalMode === "gate" and not yet approved)
    if (project.approvalMode === "gate" && !bypassGate && cliExecWorkers.length > 0) {
      const estTokens = (packedCtx?.packedTokens || 0) + Math.ceil(prompt.length / 4) * cliExecWorkers.length;
      run.status = "awaiting_approval";
      run.phase = "gate";
      run.pendingGate = {
        prompt,
        context,
        geminiView,
        requestedWorkers: plannedRoster,
        cwd: effectiveCwd || "",
        execMode: resolvedExecMode,
        estimatedTokens: estTokens,
        claudeWorkers: cliExecWorkers.filter((w) => w.cluster === "claude").length,
        chatgptWorkers: cliExecWorkers.filter((w) => w.cluster === "chatgpt").length,
        worktreeActive: Boolean(project.worktreeMode && project.allowWrite && isGitRepo(effectiveCwd)),
        createdAt: new Date().toISOString(),
      };
      setNodeStatus(run, coordNode.id, "waiting", { taskLabel: "✋ En attente de validation" });
      saveLiveRun(run);
      return {
        run,
        reportText: `✋ **Validation requise** (${plannedRoster.length} agents prêts · ~${estTokens} tok · Mode \`${resolvedExecMode}\`). Clique sur **Approuver & Lancer** ou **Passer en Auto** dans le panneau Teammates.`,
        allCliFailed: false,
      };
    }
    delete run.pendingGate;

    appendJournalEvent(sidLock, {
      type: "run_start",
      runId: run.runId,
      execMode: resolvedExecMode,
      playbookId: run.playbookId || null,
      workers: plannedRoster.map((w) => ({ workerId: w.id, handle: w.handle, cluster: w.cluster, role: w.role })),
    });

    const countSummary = ALL_AGENTS.map((a) => {
      const n = plannedRoster.filter((w) => w.cluster === a).length;
      return n > 0 ? `${n} ${AGENT_LABELS[a]}` : null;
    })
      .filter(Boolean)
      .join(" + ");

    const domainLabel1 = DOMAINS.find((d) => d.id === primaryDomain)?.label || primaryDomain;
    const domainLabel2 = DOMAINS.find((d) => d.id === secondaryDomain)?.label || secondaryDomain;
    const ecoBanner =
      run.ecoReport.savedTokens > 0
        ? ` · 🗜 Contexte −${run.ecoReport.compressionPct}% (${run.ecoReport.savedTokens} tok économisés)`
        : "";
    const liteBanner = claudeLiteOn ? " · 🛡 Claude-Lite actif" : "";

    const allTargets = cliExecWorkers.map((w) => w.id);
    const triageSeq = pushRunEvent(run, {
      phase: "triage",
      from: coordNode.id,
      to: allTargets[0] || coordNode.id,
      mentions: allTargets,
      kind: "assign",
      title: `Déploiement : ${countSummary} (${plannedRoster.length} agents)${liteBanner}`,
      content: `${allTargets.map((id) => getHandle(id, run)).join(" ")} — Domaines : **${domainLabel1}** · **${domainLabel2}**.${ecoBanner}\n${routeDecision?.rationale || ""}`,
      activateEdge: true,
    });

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

    const relayedFrom = new Set();

    const findOrSpawnRelayPartner = (failedCluster, failedWorker) => {
      const altCluster = failedCluster === "claude" ? "chatgpt" : "claude";
      // CLAUDE-LITE GUARDIAN: never implicitly wake Claude on ChatGPT failover if blocked!
      if (altCluster === "claude" && claudeLiteOn && project.claudeLite?.blockImplicitWake) {
        recordSavings({ claudeCallsOffloaded: 1, claudeLiteTokens: 1500 });
        return null;
      }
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
        res = { ok: false, provider: cluster, errorKind: "quota_cooldown", error: store.health[cluster]?.reason || "Pause quota active" };
      } else {
        const tier = tierOverride || (subAgent.isMaster || resolvedExecMode === "normal" ? "master" : "worker");
        const tierCfg = resolveTierModel(cluster, tier, project, subAgent, store);
        if (tierCfg.downgradedByLite) {
          recordSavings({ claudeDowngrades: 1, claudeLiteTokens: 1100 });
        }
        // Extra Claude-Lite context cap if targeting Claude
        let workerCtx = [fullContext, extraCtx].filter(Boolean).join("\n\n");
        let workerCtxHash = contextHash;
        if (cluster === "claude" && claudeLiteOn && workerCtx.length > 0) {
          const litePack = await rustCore.call("pack_context", {
            prompt: taskPrompt,
            maxTokens: project.claudeLite?.maxContextTokens || 1800,
            aggressiveness: "aggressive",
            calibration: store.savings?.tokenCalibration || 1.0,
            sections: [{ id: "claude_lite_ctx", text: workerCtx, priority: 1 }],
          });
          if (litePack?.packedText) {
            workerCtx = litePack.packedText;
            workerCtxHash = litePack.packedHash || contextHash;
            if (litePack.savedTokens > 0) recordSavings({ claudeLiteTokens: litePack.savedTokens });
          }
        }

        const attemptId = crypto.randomUUID().slice(0, 8);
        const controller = new AbortController();
        const regKey = `${sidLock}::${subAgent.id}`;
        activeWorkers.set(regKey, { controller, attemptId, runId: run.runId, startedAt: Date.now() });

        setNodeStatus(run, subAgent.id, "working", { taskLabel: `${tierCfg.badge} · ${subAgent.role}`, attemptId, lastPrompt: taskPrompt });
        appendJournalEvent(sidLock, { type: "worker_start", runId: run.runId, workerId: subAgent.id, attemptId, cluster });
        const streamSink = createNodeStreamSink(run, subAgent.id, `${tierCfg.badge}…`, attemptId);
        // Optional Isolated Git Worktree when worktreeMode + allowWrite are enabled on a Git repo
        let activeWt = null;
        if (project.worktreeMode && project.allowWrite && !subAgent.isJudge && isGitRepo(effectiveCwd)) {
          activeWt = createIsolatedWorktree(effectiveCwd, subAgent.handle);
        }
        try {
          res = await runSingleCli(cluster, {
            prompt: taskPrompt,
            context: workerCtx,
            contextHash: workerCtxHash,
            workspaceFp: wsObj.fingerprint,
            roleHeader: buildRoleHeader(cluster, project, subAgent),
            cwd: activeWt ? activeWt.wtPath : effectiveCwd,
            model: tierCfg.model,
            effort: isDebateMode ? "low" : tierCfg.effort,
            allowTools: project.allowReadTools && !subAgent.isJudge && !isDebateMode,
            allowWrite: Boolean(project.allowWrite && !subAgent.isJudge && !isDebateMode),
            cacheEnabled: project.eco?.cacheEnabled !== false,
            cacheTtlSecs: project.eco?.cacheTtlSecs || 1800,
            onStreamEvent: (ev) => streamSink.onEvent(ev),
            signal: controller.signal,
            timeoutSec,
          });
        } finally {
          streamSink.finish();
          if (activeWorkers.get(regKey)?.attemptId === attemptId) activeWorkers.delete(regKey);
          if (activeWt) {
            const diffInfo = captureWorktreeDiff(activeWt);
            if (diffInfo.hasChanges) {
              let verifyRes = null;
              if (project.verification?.enabled && project.verification?.command) {
                verifyRes = await verifyWorktreeWithCommand(activeWt, project.verification.command, {
                  timeoutSec: project.verification.timeoutSec || 90,
                  allowScriptEdits: false,
                });
              }
              run.worktrees = Array.isArray(run.worktrees) ? run.worktrees : [];
              run.worktrees.push({
                ...activeWt,
                attemptId,
                status: "ready",
                stat: diffInfo.stat,
                files: diffInfo.files,
                touchedScripts: diffInfo.touchedScripts,
                patch: diffInfo.patch,
                fullPatchLength: diffInfo.fullPatchLength,
                snapshotHash: diffInfo.snapshotHash,
                verification: verifyRes,
              });
              saveLiveRun(run);
              appendJournalEvent(sidLock, {
                type: "worktree_captured",
                runId: run.runId,
                workerId: subAgent.id,
                attemptId,
                worktreeId: activeWt.id,
                files: diffInfo.files.map((f) => f.file),
                snapshotHash: diffInfo.snapshotHash,
              });
            } else {
              discardWorktree(activeWt);
            }
          }
        }
        res.tierBadge = res.cached
          ? `⚡ Cache · ${tierCfg.badge}`
          : res.modelFallbackFrom
            ? `${tierCfg.badge} (repli ${res.modelFallbackFrom})`
            : tierCfg.badge;
        setNodeStatus(
          run,
          subAgent.id,
          res.ok ? "done" : res.cancelled ? "cancelled" : res.errorKind === "quota" ? "relayed" : "error",
          { taskLabel: res.ok ? res.tierBadge : res.cancelled ? "⏹ Annulé" : "Relais activé", attemptId }
        );
        appendJournalEvent(sidLock, {
          type: res.ok ? "worker_done" : res.cancelled ? "worker_cancelled" : "worker_error",
          runId: run.runId,
          workerId: subAgent.id,
          attemptId,
          elapsedMs: res.elapsedMs || 0,
          cached: Boolean(res.cached),
          reason: res.ok ? undefined : String(res.error || res.errorKind || "error").slice(0, 160),
        });
      }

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
            content: `${relayPartner.handle} prend le relais de ${subAgent.handle} (${res.error}).`,
            activateEdge: true,
          });
          const handoffRes = await callClusterSubAgent(relayPartner.cluster, relayPartner, taskPrompt, extraCtx, tierOverride, false);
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

    // PHASE 2: Bounded Parallel Execution
    run.phase = "execute";
    updatePlanThread(run, "t-build", "working");
    setNodeStatus(run, coordNode.id, "waiting", { taskLabel: "Monitoring board" });

    for (const w of cliExecWorkers) {
      const shortRole = String(w.role || w.name || "Mission").split(/[·,&-]/)[0].trim().slice(0, 18);
      pushRunEvent(run, { phase: "execute", from: coordNode.id, to: w.id, kind: "dispatch", title: `📋 ${shortRole}`, content: "", activateEdge: true });
    }

    const geminiCtxNote = geminiNotes.length > 0 ? `Contributions Essaim Gemini :\n${geminiNotes.join("\n\n")}` : "";

    const workRecords = await runPool(cliExecWorkers, 3, async (w) => {
      const focusLine = w.task ? `Périmètre précis : ${w.task}.` : `Focus : ${w.role}.`;
      const wPrompt = isDebateMode
        ? [
            `[MODE DÉBAT ÉCO — max 100 mots] Sujet à trancher :\n${prompt.trim()}`,
            `Donne ta position franche en 1 seul objet JSON valide strict (aucun blabla hors JSON) :`,
            `{"vote":"PRO|CON|HYBRID","confidence":8,"stance":"position en 1 phrase","pros":"atout majeur","risk":"risque critique"}`,
          ].join("\n")
        : `${prompt.trim()}\n\n[${w.handle} (${w.name}) — ${focusLine} Concis, dense, zéro redondance.]`;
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
          cached: res.cached,
        });
        // Optional 0-quota Local Small-LLM summary enrichment (non-blocking)
        if (project.localLlm?.enabled && project.localLlm?.useForSummaries && seq) {
          const msgRef = run.messages.find((m) => m.seq === seq);
          if (msgRef) {
            const crisp = await summarizeWithLocalLlm(res.text, project.localLlm, 120);
            if (crisp) {
              msgRef.note = crisp;
              saveLiveRun(run);
            }
          }
        }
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

    // PHASE 3: Peer Jury
    const okRecords = workRecords.filter((r) => r.res.ok);
    if (resolvedExecMode === "swarm" && project.autoJudge && cliJudgeWorkers.length > 0 && okRecords.length > 0) {
      run.phase = "jury";
      updatePlanThread(run, "t-jury", "working");

      const juryTargets = [];
      for (const cluster of ["chatgpt", "claude"]) {
        const clusterRecs = okRecords.filter((r) => r.worker.cluster === cluster);
        if (clusterRecs.length === 0) continue;
        const crossJudge = cliJudgeWorkers.find((j) => j.cluster !== cluster) || cliJudgeWorkers[0];
        if (!crossJudge) continue;
        const limit = claudeLiteOn ? 1 : 2;
        for (const rec of clusterRecs.slice(0, limit)) {
          juryTargets.push({ rec, judge: crossJudge });
        }
      }

      await runPool(juryTargets, 2, async ({ rec, judge }) => {
        pushRunEvent(run, { phase: "jury", from: judge.id, to: rec.worker.id, kind: "judge", title: "", content: "", activateEdge: true });
        const jPrompt = [
          `Tu es ${judge.handle}. Évalue le livrable #${rec.seq} de ${rec.worker.handle}.`,
          `Demande : ${prompt.trim()}`,
          `Livrable :\n${rec.res.text}`,
          `Termine OBLIGATOIREMENT par un JSON compact (<= 200 tokens) :`,
          `{"score": 8.5, "verdict": "APPROVED", "strengths": "...", "flaws": "...", "directive": "..."}`,
          `(verdict="ADAPT" si score < ${project.qualityThreshold}).`,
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
            title: `Verdict ${judge.handle} sur #${rec.seq} : ${v.score}/10`,
            content: `${rec.worker.handle} ${coordNode.handle} (re: #${rec.seq})\n${v.cleanSummary}`,
            score: v.score,
            verdict: v.verdict,
            elapsedMs: jRes.elapsedMs,
            usage: jRes.usage,
            cached: jRes.cached,
          });
        }
      });
      deactivateEdges(run);
    }

    // PHASE 4: Auto-Adaptation V2 (skips extra Claude call if Claude-Lite caps 1 invocation per revision!)
    const runAdaptItems = async (items) => {
      run.phase = "adapt";
      await runPool(items, 2, async (rec) => {
        if (rec.worker.cluster === "claude" && claudeLiteOn) {
          recordSavings({ claudeCallsOffloaded: 1, claudeLiteTokens: 1500 });
          return;
        }
        pushRunEvent(run, { phase: "adapt", from: rec.worker.id, to: rec.judge.id, kind: "adapt", title: "", content: "", activateEdge: true });
        const adaptPrompt = [
          `Ton livrable #${rec.seq} a reçu ${rec.verdict.score}/10 (${rec.judge.handle}).`,
          `Faiblesses : ${rec.verdict.flaws}`,
          `Directive : ${rec.verdict.directive}`,
          `Demande : ${prompt.trim()}`,
          `Livrable V1 :\n${rec.res.text}`,
          `Produis directement la V2 corrigée et concise.`,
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
            cached: aRes.cached,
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
          deferredBgAdapt = true;
          keepLeaseForBgAdapt = true;
          void runAdaptItems(toAdapt).finally(() => {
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

    // PHASE 5: Final Convergence (or Zero-Extra-Token Eco Debate Rollup!)
    run.phase = "converge";
    const allCliFailed = cliExecWorkers.length > 0 && okRecords.length === 0;
    let finalSynthesis = "";

    if (isDebateMode) {
      const ballots = [];
      for (const gw of geminiWorkers) {
        const vText = (gw.view || (gw === geminiWorkers[0] ? geminiView : "") || "").trim();
        if (vText) ballots.push(parseDebateBallot(vText, gw.handle, "gemini"));
      }
      for (const r of okRecords) {
        ballots.push(parseDebateBallot(r.res.text, r.worker.handle, r.worker.cluster));
      }
      run.debateBoard = aggregateDebateBoard(prompt, ballots);
      if (project.localLlm?.enabled && project.localLlm?.useForDebateRollup && ballots.length > 0) {
        const rawRollup = ballots.map((b) => `${b.handle} (${b.vote}, ${b.confidence}/10): ${b.stance} | Risk: ${b.risk}`).join("\n");
        run.debateBoard.localSummary = await summarizeWithLocalLlm(rawRollup, project.localLlm, 150);
      }
      recordSavings({ claudeLiteTokens: 2200 }); // Saved full multi-round debate synthesis!
    } else if (!allCliFailed && effectiveLeader !== "gemini" && okRecords.length >= 2) {
      const leadNode = roster.find((s) => s.cluster === effectiveLeader && s.isMaster) || okRecords[0].worker;
      if (!(leadNode.cluster === "claude" && claudeLiteOn)) {
        pushRunEvent(run, { phase: "converge", from: leadNode.id, to: coordNode.id, kind: "converge", title: "", content: "", activateEdge: true });
        const digestBlocks = okRecords
          .map((r) => `### ${r.worker.handle} (${r.worker.role})${r.res.adapted ? " [V2]" : ""}${r.verdict ? ` [${r.verdict.score}/10]` : ""} :\n${r.res.text}`)
          .join("\n\n");
        const synthPrompt = [
          `Chef d'équipe (${leadNode.handle}) : fusionne les travaux (${countSummary}) en une réponse finale concise et actionnable.`,
          `Demande : ${prompt.trim()}`,
          `\nTravaux :\n${digestBlocks}`,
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
            cached: synthRes.cached,
          });
        }
      }
    }

    const report = [
      `> **Teammates v10 (${resolvedExecMode.toUpperCase()})** · Équipe : **${countSummary}** (${plannedRoster.length} agents) · Domaines : \`${primaryDomain}\`, \`${secondaryDomain}\`${liteBanner}${ecoBanner}`,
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
      const ch = r.res.cached ? " · **⚡ Cache**" : "";
      report.push("", `## ${r.worker.handle} (${r.worker.role})${sc}${ad}${ch}`, r.res.ok ? r.res.text : `⚠️ ${r.res.error}`);
    }
    if (finalSynthesis) report.push("", `## Synthèse Unifiée (${AGENT_LABELS[effectiveLeader]})`, finalSynthesis);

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
    appendJournalEvent(sidLock, { type: "run_end", runId: run.runId, status: run.status });

    const participants = Array.from(
      new Set([...(geminiWorkers.length > 0 && !geminiZero ? ["gemini"] : []), ...okRecords.map((r) => r.worker.cluster)])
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
      savedTokens: run.ecoReport.savedTokens || 0,
      cacheHits: run.ecoReport.cacheHits || 0,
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

export async function executeDirectModelTurn({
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
  const effortArg = directTarget?.effort || project?.effort || "medium";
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

  const prev = !resetBoard ? loadLiveRun(sid, getCliDiscovery().resolvedDefaults.chatgpt.master) : null;
  const priorDigest = !resetBoard ? buildPriorBoardDigest(prev) : "";
  const wsObj = project.includeWorkspaceContext ? await buildWorkspaceSnapshotAsync(effectiveCwd) : { mapText: "", fingerprint: "none" };
  const store = loadStore();
  const packed = await rustCore.call("pack_context", {
    prompt,
    maxTokens: project.eco?.maxContextTokens || 2800,
    aggressiveness: project.eco?.compression || "balanced",
    calibration: store.savings?.tokenCalibration || 1.0,
    sections: [
      ...(context ? [{ id: "user_context", text: context, priority: 2 }] : []),
      ...(wsObj.mapText ? [{ id: "workspace_map", text: wsObj.mapText, priority: 1 }] : []),
      ...(priorDigest ? [{ id: "prior_board", text: priorDigest, priority: 0 }] : []),
    ],
  });
  if (packed?.savedTokens > 0) recordSavings({ compressionTokens: packed.savedTokens });

  const run = createOrResumeSwarmRun(project, prompt, workerDef.domains, sid, resetBoard, [workerDef]);
  run.execMode = "direct";
  if (run.plan?.goal) {
    run.plan.goal.title = String(prompt).replace(/\s+/g, " ").trim().slice(0, 72);
    run.plan.goal.line = `Session directe ${AGENT_LABELS[provider]} · ${label} (${effortArg}) · 0 token Gemini.`;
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
    context: packed?.packedText || "",
    contextHash: packed?.packedHash || "",
    workspaceFp: wsObj.fingerprint,
    roleHeader: `[Direct Session via Teammates v10 | Model: ${label} | Project: ${project.name}]\nAnswer directly, thoroughly, and concisely in the user's language.`,
    cwd: effectiveCwd,
    model: modelArg,
    effort: effortArg,
    allowTools: project.allowReadTools,
    allowWrite: project.allowWrite,
    cacheEnabled: project.eco?.cacheEnabled !== false,
    cacheTtlSecs: project.eco?.cacheTtlSecs || 1800,
    timeoutSec,
  });

  setNodeStatus(run, workerDef.id, res.ok ? "waiting" : "error", {
    taskLabel: res.ok ? (res.cached ? "⚡ Cache Hit" : "Prêt sur le Board") : "Erreur CLI",
  });

  if (res.ok) {
    pushRunEvent(run, {
      phase: "done",
      from: workerDef.id,
      to: workerDef.id,
      refSeq: reqSeq,
      kind: "deliverable",
      title: `${label}${res.cached ? " ⚡ [Cache]" : ""}${res.modelFallbackFrom ? ` (repli depuis ${res.modelFallbackFrom})` : ""}`,
      content: res.text,
      elapsedMs: res.elapsedMs,
      usage: res.usage,
      cached: res.cached,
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
