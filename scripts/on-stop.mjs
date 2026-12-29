#!/usr/bin/env node
/**
 * Teammates Lifecycle `Stop` Hook (v8.0 — Broadened Quota & French/English Error Catch + Relay Log)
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

const isGeminiQuotaOrPersistentFailure =
  reason === "MAX_TOKEN_BUDGET_EXCEEDED" ||
  (reason === "ERROR" && continuationActive) ||
  (reason === "ERROR" &&
    /quota|rate[\s_-]?limit|limit|limite|429|exhaust|épuis|out of (tokens|credits)|token|credit|crédit|capacity|overload|resource_exhausted|5h|weekly/i.test(
      errText
    ));

if (isGeminiQuotaOrPersistentFailure) {
  if (convId && lastPrompt) {
    const dataDir = process.env.PLUGIN_DATA || path.join(PLUGIN_ROOT, "data");
    const serverScript = path.join(PLUGIN_ROOT, "server", "index.mjs");
    if (fs.existsSync(serverScript)) {
      try {
        fs.mkdirSync(dataDir, { recursive: true });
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

if (!continuationActive && (reason === "MAX_INVOCATIONS" || reason === "ERROR")) {
  process.stdout.write(
    `${JSON.stringify({
      decision: "continue",
      reason:
        "Reprise automatique Teammates après interruption du tour : poursuis l'exécution en cours et délègue si besoin à teammates_swarm_run.",
    })}\n`
  );
  process.exit(0);
}

process.stdout.write("{}\n");
