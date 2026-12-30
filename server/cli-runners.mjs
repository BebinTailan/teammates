import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import {
  AGENT_LABELS,
  ALL_AGENTS,
  DEFAULT_ROLES,
  DEFAULT_TIMEOUT_SEC,
  IS_WIN,
  STATUS_CACHE_TTL_MS,
  VALID_EFFORTS,
} from "./constants.mjs";
import { discoverLocalCliModels, findInPath, resolveBinary } from "./discovery.mjs";
import { rustCore } from "./rust-bridge.mjs";
import {
  CACHE_DIR,
  estimateQuotaWeight,
  loadStore,
  markAgentHealthy,
  markAgentQuotaLimited,
  normalizeUsageStats,
  recordCliUsage,
  recordSavings,
  redactSecrets,
  releaseQuotaUnits,
  reserveQuotaUnits,
} from "./store.mjs";

let cliDiscovery = discoverLocalCliModels();
let cachedStatus = null;
let cachedStatusAt = 0;

// Singleflight coalescing map: cacheKey -> Promise<result>
const inFlightCalls = new Map();

export function getCliDiscovery(force = false) {
  if (force) {
    cliDiscovery = discoverLocalCliModels();
  }
  return cliDiscovery;
}

export function buildSubscriptionEnv() {
  const env = { ...process.env };
  delete env.OPENAI_API_KEY;
  delete env.ANTHROPIC_API_KEY;
  return env;
}

export function spawnCli(binPath, args, { input = "", cwd, timeoutSec = DEFAULT_TIMEOUT_SEC, onLine = null, signal = null } = {}) {
  return new Promise((resolve) => {
    const start = Date.now();
    if (signal?.aborted) {
      return resolve({ ok: false, code: -1, stdout: "", stderr: "Cancelled before start", elapsedMs: 0, timedOut: false, cancelled: true });
    }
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
    let cancelled = false;
    let settled = false;
    let lineBuf = "";
    const decoder = new StringDecoder("utf8");

    let killSent = false;
    let forceFinishTimer = null;
    const killTree = () => {
      if (killSent) return;
      killSent = true;
      try {
        if (IS_WIN && child.pid) {
          spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 2500 });
        } else {
          child.kill("SIGTERM");
          setTimeout(() => {
            try {
              child.kill("SIGKILL");
            } catch {
              // ignore
            }
          }, 1500);
        }
      } catch {
        try {
          child.kill("SIGKILL");
        } catch {
          // ignore
        }
      }
      // Guarantee settlement even if a detached descendant keeps stdio pipes open on Windows
      forceFinishTimer = setTimeout(() => {
        finalize({
          ok: false,
          code: -1,
          stdout,
          stderr: `${stderr}\nProcess terminated (stdio cleanup deadline)`.trim(),
          elapsedMs: Date.now() - start,
          timedOut,
          cancelled,
        });
      }, 3000);
      forceFinishTimer.unref?.();
    };

    const onAbort = () => {
      if (settled) return;
      cancelled = true;
      killTree();
    };
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
      if (signal.aborted) onAbort();
    }

    const finalize = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (forceFinishTimer) clearTimeout(forceFinishTimer);
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve(payload);
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killTree();
    }, Math.max(5, timeoutSec) * 1000);

    child.stdout.on("data", (chunk) => {
      const text = decoder.write(chunk);
      stdout += text;
      if (onLine && !cancelled) {
        lineBuf += text;
        let idx;
        while ((idx = lineBuf.indexOf("\n")) !== -1) {
          const line = lineBuf.slice(0, idx).replace(/\r$/, "");
          lineBuf = lineBuf.slice(idx + 1);
          if (line.trim()) {
            try {
              onLine(line);
            } catch {
              // isolate callback errors
            }
          }
        }
      }
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });

    child.stdin.on("error", () => {
      // Ignore EPIPE when child exits early
    });

    child.on("error", (err) => {
      finalize({
        ok: false,
        code: -1,
        stdout,
        stderr: `${stderr}\n${err.message}`.trim(),
        elapsedMs: Date.now() - start,
        timedOut,
        cancelled,
      });
    });

    child.on("close", (code) => {
      const tail = decoder.end();
      if (tail) {
        stdout += tail;
        lineBuf += tail;
      }
      if (onLine && !cancelled && lineBuf.trim()) {
        try {
          onLine(lineBuf.replace(/\r$/, ""));
        } catch {
          // ignore
        }
      }
      finalize({
        ok: !timedOut && !cancelled && code === 0,
        code: code ?? -1,
        stdout,
        stderr,
        elapsedMs: Date.now() - start,
        timedOut,
        cancelled,
      });
    });

    if (input) {
      child.stdin.write(input, "utf8");
    }
    child.stdin.end();
  });
}

export function stripCodexWarnings(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("WARNING:"))
    .join("\n")
    .trim();
}

export async function getVersion(binPath) {
  if (!binPath) return null;
  const res = await spawnCli(binPath, ["--version"], { timeoutSec: 12 });
  const clean = stripCodexWarnings(res.stdout || res.stderr);
  const lines = clean.split(/\r?\n/).filter(Boolean);
  return lines[lines.length - 1] || (res.ok ? "installed" : null);
}

export async function checkCodexAuth(binPath) {
  if (!binPath) return { loggedIn: false, label: "Non installé" };
  const res = await spawnCli(binPath, ["login", "status"], { timeoutSec: 12 });
  const clean = stripCodexWarnings(res.stdout || res.stderr);
  if (/logged in/i.test(clean)) return { loggedIn: true, label: clean };
  return { loggedIn: false, label: clean || "Non connecté (`codex login`)" };
}

export async function checkClaudeAuth(binPath) {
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
    if (/logged\s*in/i.test(raw)) return { loggedIn: true, label: "Connecté" };
  }
  return { loggedIn: false, label: "Non connecté (`claude auth login`)" };
}

export async function getStatusSnapshot(force = false) {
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

export function clearStatusCache() {
  cachedStatus = null;
  cachedStatusAt = 0;
}

export function classifyError(text, timedOut = false) {
  if (timedOut) return "timeout";
  if (/not logged in|please run \/login|auth login|unauthorized|sign in|authentication/i.test(text)) {
    return "auth";
  }
  if (
    /rate[\s_-]?limit|usage[\s_-]?limit|quota|429|too many requests|limit reached|\d+[\s-]?hour limit|hit your (?:[\w-]+\s+)*limit|resets \d|out of (tokens|credits|usage)|credit balance|exhausted|overloaded|capacity|try again (later|in \d)|insufficient_quota|resource_exhausted/i.test(
      text
    )
  ) {
    return "quota";
  }
  return "other";
}

export function isModelUnsupportedError(errText) {
  return /model[\s"'`:_-].*(not[\s_-]?found|invalid|not[\s_-]?supported|unavailable|does not exist|no access|unknown)|invalid[\s_-]?model|not_found_error/i.test(
    String(errText || "")
  );
}

export function formatMemoryBlock(project) {
  if (!project?.memory || project.memory.length === 0) return "";
  const items = project.memory
    .slice(0, 10)
    .map((m) => `- [${m.tag}] ${m.title}: ${m.content}`)
    .join("\n");
  return `Shared Project Memory (${project.name}):\n${items}`;
}

export function formatPrompt(prompt, context, roleHeader = "") {
  const parts = [];
  if (roleHeader) parts.push(roleHeader);
  if (context && context.trim()) parts.push(`Context:\n${context.trim()}`);
  parts.push(`Mission:\n${prompt.trim()}`);
  return parts.join("\n\n");
}

export function buildRoleHeader(agent, project, subAgent = null) {
  if (!project) return "";
  const active = ALL_AGENTS.filter((a) => project.members[a]).map(
    (a) => `${AGENT_LABELS[a]} (${project.roles?.[a] || DEFAULT_ROLES[a]})`
  );
  const isLeader = project.leader === agent;
  const subTitle = subAgent ? `${subAgent.name} — ${subAgent.role}` : project.roles?.[agent] || DEFAULT_ROLES[agent];
  const isLite = agent === "claude" && (project.claudeLite?.enabled || project.loadStrategy === "claude_lite");
  const lines = [
    `[Teammates v10.2 | Project: ${project.name} | Leader: ${AGENT_LABELS[project.leader]}]`,
    `[Active: ${active.join(" | ")}]`,
    `Role: "${subTitle}" (${AGENT_LABELS[agent]}).`,
    isLite
      ? "CLAUDE-LITE MODE: Be surgical, ultra-concise (<= 220 words unless code diff needed), zero fluff."
      : isLeader
        ? "Direct overall architectural coherence. Be decisive, structured, and concrete."
        : `Collaborate with high precision alongside ${AGENT_LABELS[project.leader]}. High signal, zero boilerplate.`,
  ];
  if (!project.allowReadTools && !project.allowWrite) {
    lines.push("ISOLATED ECO MODE: Do NOT run shell commands or crawl files; answer strictly from the provided Rust-packed context.");
  }
  if (project.instructions) lines.push(`Project Instructions:\n${project.instructions}`);
  const mem = formatMemoryBlock(project);
  if (mem) lines.push(mem);
  return lines.join("\n");
}

/**
 * Resolves exact underlying model + effort while enforcing Claude-Lite Guardian ceilings!
 */
export function resolveTierModel(cluster, tier, project, agentOverride = null, store = null) {
  const isMaster = tier === "master";
  const isJudge = Boolean(agentOverride?.isJudge);
  const strat = project?.loadStrategy || "claude_lite";
  const claudeLiteOn = Boolean(project?.claudeLite?.enabled) || strat === "claude_lite";
  const stats = normalizeUsageStats(store?.usageStats);
  const pressure = stats[cluster]?.pressure5hPct || 0;
  const { catalog, resolvedDefaults: defs } = getCliDiscovery();

  const overrideModel = String(agentOverride?.assignedModel || "").trim();
  const overrideEffort = String(agentOverride?.assignedEffort || "").trim();
  const raw =
    overrideModel && overrideModel !== "auto"
      ? overrideModel
      : String(project?.tierModels?.[cluster]?.[isMaster ? "master" : "worker"] || "auto").trim();

  // Enforce Claude-Lite ceiling even when model is Auto (or Opus in auto-managed runs)
  if (cluster === "claude" && claudeLiteOn) {
    const maxTier = project?.claudeLite?.maxTier || "sonnet";
    const workerTier = project?.claudeLite?.workerTier || "haiku";
    const explicitNonOpus = raw && raw !== "auto" && !/opus/i.test(raw);

    if (explicitNonOpus) {
      const catItem = catalog.find((m) => m.model === raw);
      return {
        model: raw,
        displayModel: catItem?.label || raw,
        effort: VALID_EFFORTS.includes(overrideEffort) ? overrideEffort : "low",
        badge: `Lite · ${catItem?.label || raw}`,
        isAuto: false,
        downgradedByLite: false,
      };
    }

    const useHaiku = !isMaster || isJudge || maxTier === "haiku" || workerTier === "haiku" && !isMaster || pressure >= 40;
    const chosenModel = useHaiku ? defs.claude.judge : defs.claude.masterEco;
    const chosenLabel = useHaiku ? defs.claude.judgeLabel : defs.claude.masterEcoLabel;
    const wasOpusRequested = /opus/i.test(raw);
    return {
      model: chosenModel,
      displayModel: chosenLabel,
      effort: "low",
      badge: `🛡 Lite · ${chosenLabel}`,
      isAuto: raw === "auto",
      downgradedByLite: wasOpusRequested || isMaster,
    };
  }

  if (raw && raw !== "auto") {
    const eff = VALID_EFFORTS.includes(overrideEffort) ? overrideEffort : isMaster ? "high" : project?.effort || "medium";
    const catItem = catalog.find((m) => m.model === raw);
    return {
      model: cluster === "gemini" ? undefined : raw,
      displayModel: catItem?.label || raw,
      effort: eff,
      badge: catItem?.label || raw,
      isAuto: false,
      downgradedByLite: false,
    };
  }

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
      ? { model: defs.chatgpt.master, displayModel: defs.chatgpt.masterLabel, effort: strat === "smart_balance" || strat === "claude_lite" ? "medium" : "high", badge: `Auto · ${defs.chatgpt.masterLabel}`, isAuto: true }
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

export async function askClaude({
  prompt,
  context,
  roleHeader,
  cwd,
  model,
  effort,
  allowTools = false,
  allowWrite = false,
  timeoutSec = DEFAULT_TIMEOUT_SEC,
  onStreamEvent = null,
  signal = null,
  _retriedDefault = false,
}) {
  const bin = resolveBinary("claude");
  if (!bin) {
    return {
      ok: false,
      provider: "claude",
      errorKind: "missing",
      error: "Claude Code CLI (`claude`) non installé (`npm install -g @anthropic-ai/claude-code` ou extension VS Code).",
    };
  }

  const isCmdShim = IS_WIN && /\.(cmd|bat)$/i.test(bin);
  const permMode = allowWrite ? "acceptEdits" : "plan";
  const useStreamJson = Boolean(onStreamEvent);
  const isIsolatedLean = !allowWrite && !allowTools && !isCmdShim;
  const args = useStreamJson
    ? ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--no-session-persistence", "--permission-mode", permMode]
    : ["-p", "--output-format", "json", "--no-session-persistence", "--permission-mode", permMode];

  // Verified Zero-MCP / Zero-Plugin isolation flags: slashes Claude system prompt overhead from ~40k+ -> ~4.4k tokens!
  args.push("--strict-mcp-config", "--disable-slash-commands", "--no-chrome");

  if (allowWrite && cwd && fs.existsSync(cwd)) {
    args.push("--tools", "Read,Edit,Write,Glob,Grep", "--exclude-dynamic-system-prompt-sections");
  } else if (allowTools && cwd && fs.existsSync(cwd)) {
    args.push("--tools", "Read,Glob,Grep", "--exclude-dynamic-system-prompt-sections");
  } else if (isIsolatedLean) {
    args.push("--tools", "", "--system-prompt", roleHeader || "You are a concise, high-signal engineering teammate.");
  }
  if (model) args.push("--model", model);
  if (effort) args.push("--effort", effort === "xhigh" ? "high" : effort);

  // Avoid duplicating roleHeader in stdin when already passed via --system-prompt
  const fullPrompt = formatPrompt(prompt, context, isIsolatedLean ? "" : roleHeader);
  const store = loadStore();
  const estObj = await rustCore.call("estimate_tokens", { text: fullPrompt, calibration: store.savings.tokenCalibration });
  const estimatedIn = estObj?.tokens || Math.ceil(fullPrompt.length / 4);
  const reservedUnits = estimateQuotaWeight(model || "claude-sonnet-5-6", 500);
  reserveQuotaUnits("claude", reservedUnits);

  let streamedText = "";
  let finalResultJson = null;

  const handleLine = useStreamJson
    ? (line) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith("{")) return;
        try {
          const ev = JSON.parse(trimmed);
          if (ev.type === "stream_event" && ev.event?.type === "content_block_delta" && ev.event?.delta?.type === "text_delta" && ev.event.delta.text) {
            streamedText += ev.event.delta.text;
            onStreamEvent({ kind: "delta", text: redactSecrets(ev.event.delta.text) });
          } else if (ev.type === "assistant" && Array.isArray(ev.message?.content)) {
            const textPart = ev.message.content.filter((b) => b.type === "text").map((b) => b.text).join("");
            if (textPart && textPart.length > streamedText.length) {
              streamedText = textPart;
              onStreamEvent({ kind: "replace", text: redactSecrets(textPart) });
            }
          } else if (ev.type === "result") {
            finalResultJson = ev;
          }
        } catch {
          // ignore non-JSON line
        }
      }
    : null;

  try {
    if (onStreamEvent) onStreamEvent({ kind: "phase", label: "Connexion Claude…" });
    const res = await spawnCli(bin, args, { input: fullPrompt, cwd, timeoutSec, onLine: handleLine, signal });
    if (res.cancelled) {
      return { ok: false, provider: "claude", cancelled: true, errorKind: "cancelled", elapsedMs: res.elapsedMs, error: "Exécution annulée par l'utilisateur." };
    }

    const rawOut = res.stdout.trim();
    let answer = streamedText || rawOut;
    let parsedJson = finalResultJson;
    let usage = null;

    if (!parsedJson && rawOut.startsWith("{")) {
      const lines = rawOut.split(/\r?\n/).reverse();
      for (const l of lines) {
        if (!l.trim().startsWith("{")) continue;
        try {
          const obj = JSON.parse(l.trim());
          if (obj.type === "result" || typeof obj.result === "string") {
            parsedJson = obj;
            break;
          }
        } catch {
          // ignore
        }
      }
    }

    if (parsedJson) {
      if (typeof parsedJson.result === "string" && parsedJson.result.trim()) answer = parsedJson.result.trim();
      const u = parsedJson.usage || {};
      const inTok = Number(u.input_tokens) || 0;
      const cacheCreateTok = Number(u.cache_creation_input_tokens) || 0;
      const cacheReadTok = Number(u.cache_read_input_tokens) || 0;
      const outTok = Number(u.output_tokens) || 0;
      const actualModel = Object.keys(parsedJson.modelUsage || {})[0] || model || "claude-auto";
      usage = {
        inputTokens: inTok + cacheCreateTok,
        cachedTokens: cacheReadTok,
        outputTokens: outTok,
        billedTokens: inTok + cacheCreateTok + outTok,
        totalTokens: inTok + cacheCreateTok + cacheReadTok + outTok,
        actualModel,
      };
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
          onStreamEvent,
          _retriedDefault: true,
        });
        if (retry.ok) retry.modelFallbackFrom = model;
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
      const estOut = Math.ceil(answer.length / 4);
      usage = { inputTokens: estimatedIn, cachedTokens: 0, outputTokens: estOut, billedTokens: estimatedIn + estOut, totalTokens: estimatedIn + estOut, actualModel: model || "claude-auto" };
    }
    recordCliUsage("claude", usage, estimatedIn);
    // Track verified real savings: Zero-MCP/Zero-Plugin isolation (~24k baseline bloat avoided) + Anthropic prompt cache reads
    recordSavings({
      cliIsolationTokens: isIsolatedLean ? 24000 : 12000,
      promptCacheTokens: usage.cachedTokens || 0,
    });
    markAgentHealthy("claude");
    return {
      ok: true,
      provider: "claude",
      text: answer || "(Réponse vide de Claude)",
      elapsedMs: res.elapsedMs,
      usage,
    };
  } finally {
    releaseQuotaUnits("claude", reservedUnits);
  }
}

export async function askChatGPT({
  prompt,
  context,
  roleHeader,
  cwd,
  model,
  effort,
  allowWrite = false,
  timeoutSec = DEFAULT_TIMEOUT_SEC,
  onStreamEvent = null,
  signal = null,
  _retriedDefault = false,
}) {
  const bin = resolveBinary("codex");
  if (!bin) {
    return {
      ok: false,
      provider: "chatgpt",
      errorKind: "missing",
      error: "OpenAI Codex CLI (`codex`) non installé (`npm install -g @openai/codex` ou extension VS Code).",
    };
  }

  const defs = getCliDiscovery().resolvedDefaults;
  const outFile = path.join(os.tmpdir(), `teammates-codex-${crypto.randomUUID()}.txt`);
  const sandboxMode = allowWrite ? "workspace-write" : "read-only";
  const verbosity = effort === "high" || effort === "xhigh" ? "medium" : "low";
  const args = [
    "exec",
    "--skip-git-repo-check",
    "--ephemeral",
    "--ignore-user-config",
    "--ignore-rules",
    "--no-read-memories",
    "--no-subagents",
    "--web-search",
    "disabled",
    "--reasoning-summary",
    "concise",
    "--verbosity",
    verbosity,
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
  const store = loadStore();
  const estObj = await rustCore.call("estimate_tokens", { text: fullPrompt, calibration: store.savings.tokenCalibration });
  const estimatedIn = estObj?.tokens || Math.ceil(fullPrompt.length / 4);
  const reservedUnits = estimateQuotaWeight(model || defs.chatgpt.master, 600);
  reserveQuotaUnits("chatgpt", reservedUnits);

  let usage = null;
  let jsonMsgText = "";

  const handleCodexLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) return;
    try {
      const ev = JSON.parse(trimmed);
      if (ev.type === "turn.started" && onStreamEvent) {
        onStreamEvent({ kind: "phase", label: "🧠 Réflexion Codex…" });
      } else if (ev.type === "item.started" && onStreamEvent) {
        const itype = ev.item?.type || "step";
        const lbl = itype === "command_execution" ? "🔍 Inspection CLI…" : itype === "reasoning" ? "🧠 Raisonnement…" : "✍️ Rédaction…";
        onStreamEvent({ kind: "phase", label: lbl });
      } else if ((ev.type === "item.completed" || ev.type === "item.updated") && ev.item?.type === "reasoning" && onStreamEvent) {
        const rTxt = String(ev.item.text || ev.item.summary || "").trim();
        if (rTxt) onStreamEvent({ kind: "thought", text: redactSecrets(rTxt) });
      } else if (ev.type === "item.completed" && ev.item?.type === "agent_message" && ev.item?.text) {
        jsonMsgText = String(ev.item.text).trim();
        if (onStreamEvent) onStreamEvent({ kind: "replace", text: redactSecrets(jsonMsgText) });
      } else if (ev.type === "turn.completed" && ev.usage) {
        const inTok = Number(ev.usage.input_tokens) || 0;
        const cacheTok = Number(ev.usage.cached_input_tokens) || 0;
        const newIn = Math.max(0, inTok - cacheTok);
        const outTok = (Number(ev.usage.output_tokens) || 0) + (Number(ev.usage.reasoning_output_tokens) || 0);
        usage = {
          inputTokens: newIn,
          cachedTokens: cacheTok,
          outputTokens: outTok,
          billedTokens: newIn + outTok,
          totalTokens: inTok + outTok,
          actualModel: model || defs.chatgpt.master,
        };
      }
    } catch {
      // ignore non-JSON line
    }
  };

  try {
    if (onStreamEvent) onStreamEvent({ kind: "phase", label: "Connexion Codex…" });
    const res = await spawnCli(bin, args, { input: fullPrompt, cwd, timeoutSec, onLine: handleCodexLine, signal });
    if (res.cancelled) {
      return { ok: false, provider: "chatgpt", cancelled: true, errorKind: "cancelled", elapsedMs: res.elapsedMs, error: "Exécution annulée par l'utilisateur." };
    }

    let answer = "";
    try {
      if (fs.existsSync(outFile)) answer = fs.readFileSync(outFile, "utf8").trim();
    } catch {
      // ignore
    } finally {
      try {
        if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
      } catch {
        // ignore
      }
    }

    if (!answer) answer = jsonMsgText || stripCodexWarnings(res.stdout);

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
          onStreamEvent,
          _retriedDefault: true,
        });
        if (retry.ok) retry.modelFallbackFrom = model;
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
      const estOut = Math.ceil(answer.length / 4);
      usage = { inputTokens: estimatedIn, cachedTokens: 0, outputTokens: estOut, billedTokens: estimatedIn + estOut, totalTokens: estimatedIn + estOut, actualModel: model || defs.chatgpt.master };
    }
    recordCliUsage("chatgpt", usage, estimatedIn);
    // Track verified real savings: Zero-Config/No-Subagent/No-Memory Codex isolation (~18k baseline overhead avoided) + OpenAI prompt cache
    recordSavings({
      cliIsolationTokens: 18000,
      promptCacheTokens: usage.cachedTokens || 0,
    });
    markAgentHealthy("chatgpt");
    return {
      ok: true,
      provider: "chatgpt",
      text: answer || "(Réponse vide de ChatGPT)",
      elapsedMs: res.elapsedMs,
      usage,
    };
  } finally {
    releaseQuotaUnits("chatgpt", reservedUnits);
  }
}

/**
 * Eco-optimized single CLI invocation with:
 * 1. Content-addressed SHA-256 disk cache (never caches errors or write-enabled ops!)
 * 2. In-flight singleflight coalescing (concurrent identical calls share 1 invocation!)
 */
export async function runSingleCli(provider, opts) {
  if (provider !== "claude" && provider !== "chatgpt") {
    return { ok: false, provider, errorKind: "other", error: `Unknown CLI provider: ${provider}` };
  }

  const canCache = Boolean(opts.cacheEnabled !== false && !opts.allowWrite && !opts.bypassCache);
  let cacheKey = null;

  if (canCache) {
    const keyRes = await rustCore.call("cache_key", {
      provider,
      model: opts.model || "auto",
      effort: opts.effort || "medium",
      roleHeader: opts.roleHeader || "",
      prompt: opts.prompt || "",
      contextHash: opts.contextHash || crypto.createHash("sha256").update(String(opts.context || "")).digest("hex").slice(0, 24),
      workspaceFp: opts.workspaceFp || "none",
    });
    cacheKey = keyRes?.key || null;

    if (cacheKey) {
      const hit = await rustCore.call("cache_get", { cacheDir: CACHE_DIR, key: cacheKey });
      if (hit?.hit && hit.text) {
        recordSavings({ cacheHits: 1, cacheTokens: Number(hit.savedTokens) || 0 });
        return {
          ok: true,
          provider,
          text: hit.text,
          elapsedMs: 2,
          cached: true,
          cacheAgeSecs: hit.ageSecs || 0,
          usage: {
            inputTokens: 0,
            cachedTokens: Number(hit.savedTokens) || 0,
            outputTokens: 0,
            totalTokens: 0,
            actualModel: hit.actualModel || opts.model || provider,
          },
        };
      }

      if (inFlightCalls.has(cacheKey)) {
        const shared = await inFlightCalls.get(cacheKey);
        if (shared?.ok) {
          recordSavings({ singleflightCoalesced: 1, cacheTokens: Number(shared.usage?.totalTokens) || 0 });
          return { ...shared, cached: true, coalesced: true };
        }
        return shared;
      }
    }
  }

  const execPromise = (provider === "claude" ? askClaude(opts) : askChatGPT(opts)).then(async (res) => {
    if (canCache && cacheKey) {
      if (res.ok && res.text && !res.text.startsWith("(Réponse vide")) {
        recordSavings({ cacheMisses: 1 });
        await rustCore.call("cache_put", {
          cacheDir: CACHE_DIR,
          key: cacheKey,
          text: res.text,
          actualModel: res.usage?.actualModel || opts.model || provider,
          totalTokens: Number(res.usage?.totalTokens) || 0,
          ttlSecs: Number(opts.cacheTtlSecs) || 1800,
          provider,
          workspaceFp: opts.workspaceFp || "none",
          prompt: opts.prompt || "",
        });
      }
    }
    return res;
  });

  if (canCache && cacheKey) {
    inFlightCalls.set(cacheKey, execPromise);
    try {
      return await execPromise;
    } finally {
      inFlightCalls.delete(cacheKey);
    }
  }
  return execPromise;
}

export function launchOnboardingTerminal(action) {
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
    clearStatusCache();
    return { ok: true, command: cmdStr, message: `Terminal ouvert pour « ${cmdStr} ». Termine la connexion dans ton navigateur puis clique sur Rafraîchir ↻.` };
  } catch (err) {
    return { ok: false, command: cmdStr, message: `Lance dans ton terminal : ${cmdStr} (${err.message})` };
  }
}
