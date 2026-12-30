#!/usr/bin/env node
/**
 * Teammates Lifecycle `Stop` Hook (v10.0.0 — Hardened Quota Match + Dedup Guard + 1-Hop Cap)
 * Only triggers detached 0-token relay on genuine provider quota exhaustion (never on generic syntax/JS errors!).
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

const payload = await readStdin();
const reason = String(payload.terminationReason || "");
const errText = String(payload.error || "");
const continuationActive = Boolean(payload.continuationActive);
const convId = String(payload.conversationId || "").trim();
const lastPrompt = String(payload.lastUserInput || "").trim();
const cwd = String(payload.cwd || "").trim();

if (!reason || reason === "NO_TOOL_CALL" || reason === "USER_CANCELED" || reason === "TERMINAL_STEP_TYPE") {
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
    const dataDir = process.env.PLUGIN_DATA || path.join(PLUGIN_ROOT, "data");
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
      reason: "Reprise automatique Teammates après limite d'invocations : finalise la réponse en cours.",
    })}\n`
  );
  process.exit(0);
}

process.stdout.write("{}\n");
