#!/usr/bin/env node
/**
 * Teammates Lifecycle `Stop` Hook (v11.1.0 — Strictly Opt-In & Session-Scoped).
 *
 * Least-privilege guarantees for Marketplace review:
 * - Default OFF (`autoRelayOnStop: false`): emits `{}` immediately with zero side effects.
 * - Even when explicitly opted in by the user, ONLY acts when `conversationId` matches an
 *   existing Teammates session in `PLUGIN_DATA` — never intercepts unrelated conversations.
 * - Enforces strict quota-exhaustion matching and a 1-hop deduplication lock.
 */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, "..");

function readStdin() {
  return new Promise((resolve) => {
    let raw = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => {
      raw += c;
    });
    process.stdin.on("end", () => {
      try {
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    setTimeout(() => resolve({}), 3000);
  });
}

function isOptInEnabled(dataDir) {
  if (process.env.TEAMMATES_AUTO_RELAY_ON_STOP === "1") return true;
  try {
    const storePath = path.join(dataDir, "store.json");
    if (!fs.existsSync(storePath)) return false;
    const store = JSON.parse(fs.readFileSync(storePath, "utf8"));
    const active = store?.projects?.find((p) => p.id === store.activeProjectId) || store?.projects?.[0];
    return Boolean(active?.autoRelayOnStop === true);
  } catch {
    return false;
  }
}

function hasActiveTeammatesSession(dataDir, convId) {
  if (!convId) return false;
  const safeId = convId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 72);
  if (!safeId) return false;
  return (
    fs.existsSync(path.join(dataDir, `run-${safeId}.json`)) ||
    fs.existsSync(path.join(dataDir, "runs", `${safeId}.jsonl`))
  );
}

const payload = await readStdin();
const reason = String(payload.terminationReason || "");
const errText = String(payload.error || "");
const continuationActive = Boolean(payload.continuationActive);
const convId = String(payload.conversationId || "").trim();
const lastPrompt = String(payload.lastUserInput || "").trim();
const cwd = String(payload.cwd || "").trim();

const dataDir = process.env.PLUGIN_DATA || path.join(PLUGIN_ROOT, "data");

// Strict opt-in + active-session gate: zero side effects on unrelated or default chats
if (
  !reason ||
  reason === "NO_TOOL_CALL" ||
  reason === "USER_CANCELED" ||
  reason === "TERMINAL_STEP_TYPE" ||
  !isOptInEnabled(dataDir) ||
  !hasActiveTeammatesSession(dataDir, convId)
) {
  process.stdout.write("{}\n");
  process.exit(0);
}

// Strict quota-exhaustion detector (avoids false positives like "Unexpected token" or "memory limit")
const STRICT_QUOTA_REGEX =
  /\b(429|RESOURCE_EXHAUSTED|rate[\s_-]?limit(?:_exceeded)?|quota[\s_-]?exceeded|usage[\s_-]?limit|insufficient_quota|out of (?:tokens|credits|quota)|credit balance|5h[\s_-]?limit|weekly[\s_-]?limit|overloaded_error|capacity exhausted)\b/i;

const isGenuineQuotaExhaustion =
  reason === "MAX_TOKEN_BUDGET_EXCEEDED" ||
  (reason === "ERROR" && STRICT_QUOTA_REGEX.test(errText));

if (isGenuineQuotaExhaustion) {
  if (convId && lastPrompt && !lastPrompt.includes("[Relais Automatique 0-Token Gemini]")) {
    const serverScript = path.join(PLUGIN_ROOT, "server", "index.mjs");
    if (fs.existsSync(serverScript)) {
      try {
        fs.mkdirSync(dataDir, { recursive: true });
        // Deduplication lock per (conversationId + prompt hash) to enforce strictly <= 1 relay hop
        const dedupHash = crypto.createHash("sha256").update(`${convId}::${lastPrompt}`).digest("hex").slice(0, 16);
        const dedupFile = path.join(dataDir, `relay-${dedupHash}.lock`);
        const now = Date.now();
        if (fs.existsSync(dedupFile)) {
          const st = fs.statSync(dedupFile);
          if (now - st.mtimeMs < 10 * 60 * 1000) {
            process.stdout.write("{}\n");
            process.exit(0);
          }
        }
        fs.writeFileSync(dedupFile, JSON.stringify({ ts: now, convId }), "utf8");

        const promptFile = path.join(os.tmpdir(), `teammates-relay-${crypto.randomUUID()}.txt`);
        fs.writeFileSync(promptFile, lastPrompt, "utf8");
        const logFd = fs.openSync(path.join(dataDir, "relay.log"), "a");
        const child = spawn(
          process.execPath,
          [
            serverScript,
            `--data-dir=${dataDir}`,
            "--auto-relay",
            `--session-id=${convId}`,
            `--cwd=${cwd}`,
            `--prompt-file=${promptFile}`,
          ],
          {
            cwd: PLUGIN_ROOT,
            detached: true,
            stdio: ["ignore", logFd, logFd],
            windowsHide: true,
          }
        );
        child.unref();
      } catch {
        // fail open
      }
    }
  }
  process.stdout.write("{}\n");
  process.exit(0);
}

if (!continuationActive && reason === "MAX_INVOCATIONS") {
  process.stdout.write(
    `${JSON.stringify({
      decision: "continue",
      reason: "Opt-in Teammates session continuation after MAX_INVOCATIONS.",
    })}\n`
  );
  process.exit(0);
}

process.stdout.write("{}\n");
