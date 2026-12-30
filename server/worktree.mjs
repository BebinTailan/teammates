/**
 * Isolated Git Worktree Manager for Parallel Multi-Agent Coding (v10.4).
 * - Per-worker detached worktrees (zero file collision while editing)
 * - Per-file cherry-pick apply with pre-flight `git apply --check`
 * - 1-click Rollback (`git apply -R`) from recorded applied patch bytes
 * - Opt-in User-Configured Verification Gate with script-edit warning
 */
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { redactSecrets } from "./store.mjs";

const SENSITIVE_SCRIPT_RE =
  /(^|\/)(package\.json|Cargo\.toml|build\.rs|Makefile|pyproject\.toml|setup\.py|conftest\.py|\.npmrc|\.gitattributes|Dockerfile|(?:jest|vitest|vite|webpack|babel)\.config\.[^/]+|scripts\/|\.github\/workflows\/)/i;

function runGit(cwd, args, input = undefined, timeout = 8000, { rawBuffer = false, literalPathspecs = false } = {}) {
  const env = literalPathspecs ? { ...process.env, GIT_LITERAL_PATHSPECS: "1" } : process.env;
  return spawnSync("git", args, {
    cwd,
    input,
    env,
    encoding: rawBuffer ? undefined : "utf8",
    timeout,
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
  });
}

function isSafeRepoRelativePath(p) {
  const s = String(p || "");
  if (!s || s.includes("\0") || s.includes("\\") || s.startsWith("-") || s.startsWith("/") || /^[a-z]:/i.test(s)) {
    return false;
  }
  const segments = s.split("/");
  return segments.every((seg) => seg && seg !== "." && seg !== "..");
}

export function isGitRepo(cwd) {
  if (!cwd || !fs.existsSync(cwd)) return false;
  const r = runGit(cwd, ["rev-parse", "--is-inside-work-tree"]);
  return r.status === 0 && r.stdout.trim() === "true";
}

export function createIsolatedWorktree(repoCwd, workerHandle = "worker") {
  if (!isGitRepo(repoCwd)) return null;
  const id = `wt-${crypto.randomUUID().slice(0, 8)}`;
  const safeSlug = String(workerHandle).replace(/[^a-z0-9_-]/gi, "").slice(0, 16) || "worker";
  const wtRoot = path.join(os.tmpdir(), "teammates-worktrees");
  fs.mkdirSync(wtRoot, { recursive: true });
  const wtPath = path.join(wtRoot, `${safeSlug}-${id}`);

  const res = runGit(repoCwd, ["worktree", "add", "--detach", wtPath, "HEAD"]);
  if (res.status !== 0) return null;

  return {
    id,
    repoCwd,
    wtPath,
    workerHandle,
    status: "active", // "active" | "ready" | "applied" | "rolled_back" | "discarded" | "error"
    createdAt: new Date().toISOString(),
  };
}

export function captureWorktreeDiff(wt) {
  if (!wt || !fs.existsSync(wt.wtPath)) {
    return { hasChanges: false, stat: "", files: [], patch: "", touchedScripts: [] };
  }
  runGit(wt.wtPath, ["add", "-N", "."]);
  const statRes = runGit(wt.wtPath, ["diff", "--stat", "--no-color"]);
  const nameRes = runGit(wt.wtPath, ["diff", "--numstat", "--no-color"]);
  const patchRes = runGit(wt.wtPath, ["diff", "--no-color", "--unified=3"]);

  const patch = String(patchRes.stdout || "");
  const files = String(nameRes.stdout || "")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [add, del, file] = line.split("\t");
      return { file, additions: Number(add) || 0, deletions: Number(del) || 0 };
    })
    .filter((f) => f.file);

  const touchedScripts = files.map((f) => f.file).filter((f) => SENSITIVE_SCRIPT_RE.test(f));

  return {
    hasChanges: patch.trim().length > 0,
    stat: String(statRes.stdout || "").trim(),
    files,
    touchedScripts,
    patch: patch.slice(0, 64 * 1024),
    fullPatchLength: patch.length,
    snapshotHash: crypto.createHash("sha256").update(patch).digest("hex").slice(0, 16),
  };
}

function buildPatchForFiles(wt, selectedFiles = null) {
  runGit(wt.wtPath, ["add", "-N", "."]);
  const captured = captureWorktreeDiff(wt);
  const allowedSet = new Set(captured.files.map((f) => f.file));

  let safeFiles = [];
  if (Array.isArray(selectedFiles)) {
    if (selectedFiles.length === 0) {
      return { ok: false, message: "Aucun fichier sélectionné.", patchBuf: Buffer.alloc(0), appliedFiles: [] };
    }
    for (const raw of selectedFiles) {
      const f = String(raw || "").trim();
      if (!isSafeRepoRelativePath(f) || !allowedSet.has(f)) {
        return { ok: false, message: `Chemin de fichier invalide ou absent du diff : ${f}`, patchBuf: Buffer.alloc(0), appliedFiles: [] };
      }
      if (!safeFiles.includes(f)) safeFiles.push(f);
    }
  }

  const args = safeFiles.length > 0 ? ["diff", "--no-color", "--binary", "--", ...safeFiles] : ["diff", "--no-color", "--binary"];
  const patchRes = runGit(wt.wtPath, args, undefined, 10000, { rawBuffer: true, literalPathspecs: true });
  const patchBuf = Buffer.isBuffer(patchRes.stdout) ? patchRes.stdout : Buffer.from(String(patchRes.stdout || ""), "utf8");
  return { ok: true, patchBuf, appliedFiles: safeFiles };
}

export function checkWorktreeApply(wt, selectedFiles = null) {
  if (!wt || !fs.existsSync(wt.repoCwd) || !fs.existsSync(wt.wtPath)) {
    return { ok: false, message: "Worktree ou dépôt introuvable." };
  }
  const built = buildPatchForFiles(wt, selectedFiles);
  if (!built.ok) return { ok: false, message: built.message };
  if (built.patchBuf.length === 0) return { ok: true, empty: true, message: "Aucune modification sélectionnée." };
  const chk = runGit(wt.repoCwd, ["apply", "--check", "--whitespace=nowarn", "-"], built.patchBuf, 8000);
  if (chk.status !== 0) {
    return { ok: false, message: `Conflit détecté : ${(chk.stderr || chk.stdout || "git apply --check failed").trim().slice(0, 220)}` };
  }
  return { ok: true, patch: built.patchBuf.toString("utf8") };
}

export function applyWorktreeToRepo(wt, selectedFiles = null) {
  if (!wt || !fs.existsSync(wt.repoCwd) || !fs.existsSync(wt.wtPath)) {
    return { ok: false, message: "Worktree ou dépôt introuvable." };
  }
  const built = buildPatchForFiles(wt, selectedFiles);
  if (!built.ok) return { ok: false, message: built.message };
  const { patchBuf, appliedFiles } = built;
  if (patchBuf.length === 0) {
    discardWorktree(wt);
    return { ok: true, message: "Aucune modification à appliquer (worktree nettoyé)." };
  }

  // Strict pre-check on exact patch bytes before mutating destination repo
  const chk = runGit(wt.repoCwd, ["apply", "--check", "--whitespace=nowarn", "-"], patchBuf, 8000);
  if (chk.status !== 0) {
    return {
      ok: false,
      message: `Conflit avant application : ${(chk.stderr || chk.stdout || "inconnu").trim().slice(0, 260)}`,
    };
  }

  const applyRes = runGit(wt.repoCwd, ["apply", "--whitespace=nowarn", "-"], patchBuf, 12000);
  if (applyRes.status !== 0) {
    return {
      ok: false,
      message: `Erreur d'application : ${(applyRes.stderr || applyRes.stdout || "inconnu").trim().slice(0, 260)}`,
    };
  }

  // Save rollback patch as base64 (exact byte-preservation for CRLF / binary, up to 128 KiB)
  const rollbackPatch = patchBuf.length <= 128 * 1024 ? `b64:${patchBuf.toString("base64")}` : null;
  discardWorktree(wt);
  const countLabel = appliedFiles.length > 0 ? `${appliedFiles.length} fichier(s)` : "tous les fichiers";
  return {
    ok: true,
    appliedFiles,
    rollbackPatch,
    message: `Patch de ${wt.workerHandle} appliqué (${countLabel}) — Annulation 1-clic disponible.`,
  };
}

export function rollbackWorktreePatch(wt) {
  if (!wt || !wt.repoCwd || !fs.existsSync(wt.repoCwd)) {
    return { ok: false, message: "Dépôt introuvable pour l'annulation." };
  }
  if (!wt.rollbackPatch) {
    return { ok: false, message: "Aucun patch d'annulation enregistré pour ce worktree." };
  }
  const patchBuf = String(wt.rollbackPatch).startsWith("b64:")
    ? Buffer.from(String(wt.rollbackPatch).slice(4), "base64")
    : Buffer.from(String(wt.rollbackPatch), "utf8");
  const chk = runGit(wt.repoCwd, ["apply", "-R", "--check", "--whitespace=nowarn", "-"], patchBuf, 8000);
  if (chk.status !== 0) {
    return {
      ok: false,
      message: `Impossible d'annuler proprement (fichiers modifiés depuis l'application) : ${(chk.stderr || chk.stdout || "").trim().slice(0, 200)}`,
    };
  }
  const rev = runGit(wt.repoCwd, ["apply", "-R", "--whitespace=nowarn", "-"], patchBuf, 12000);
  if (rev.status !== 0) {
    return { ok: false, message: `Échec du rollback : ${(rev.stderr || rev.stdout || "").trim().slice(0, 200)}` };
  }
  return { ok: true, message: `Patch de ${wt.workerHandle} annulé proprement (rollback réussi).` };
}

/**
 * Runs a strictly user-configured verification command asynchronously inside the isolated worktree.
 * Non-blocking (uses spawn), never executes agent-suggested commands, and flags modified scripts/manifests.
 */
export function verifyWorktreeWithCommand(wt, commandStr, { timeoutSec = 90, allowScriptEdits = false } = {}) {
  const cmd = String(commandStr || "").trim();
  if (!cmd) {
    return Promise.resolve({ status: "SKIPPED", durationMs: 0, output: "Aucune commande de test configurée dans Configuration.", touchedScripts: [] });
  }
  if (!wt || !fs.existsSync(wt.wtPath)) {
    return Promise.resolve({ status: "INFRA_ERROR", durationMs: 0, output: "Worktree indisponible.", touchedScripts: [] });
  }

  const diff = captureWorktreeDiff(wt);
  if (!allowScriptEdits && diff.touchedScripts.length > 0) {
    return Promise.resolve({
      status: "WARN_SCRIPT_EDITED",
      durationMs: 0,
      output: `Alerte sécurité : l'agent a modifié ${diff.touchedScripts.join(", ")}. Confirme explicitement avant d'exécuter « ${cmd} ».`,
      touchedScripts: diff.touchedScripts,
      snapshotHash: diff.snapshotHash,
    });
  }

  return new Promise((resolve) => {
    const t0 = Date.now();
    const isWin = process.platform === "win32";
    const shellBin = isWin ? process.env.ComSpec || "cmd.exe" : "/bin/sh";
    const shellArgs = isWin ? ["/d", "/s", "/c", cmd] : ["-c", cmd];

    // Minimal filtered environment (strip API keys)
    const env = { ...process.env };
    delete env.OPENAI_API_KEY;
    delete env.ANTHROPIC_API_KEY;

    const child = spawn(shellBin, shellArgs, {
      cwd: wt.wtPath,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    const MAX_CAPTURE = 64 * 1024;
    let out = "";
    let timedOut = false;
    let settled = false;

    const append = (chunk) => {
      const s = chunk.toString("utf8");
      if (out.length < MAX_CAPTURE) out += s.slice(0, MAX_CAPTURE - out.length);
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);

    const finalize = (code, errMsg = "") => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const durationMs = Date.now() - t0;
      const combined = redactSecrets(`${out}\n${errMsg}`.trim());
      const output = combined.length > 3600 ? `…${combined.slice(-3599)}` : combined;
      if (timedOut) {
        return resolve({ status: "TIMEOUT", durationMs, output: output || `Timeout (${timeoutSec}s)`, touchedScripts: diff.touchedScripts, snapshotHash: diff.snapshotHash });
      }
      if (code === 0) {
        return resolve({ status: "PASS", durationMs, output: output || "OK (exit 0)", touchedScripts: diff.touchedScripts, snapshotHash: diff.snapshotHash });
      }
      return resolve({ status: "FAIL", durationMs, code: code ?? -1, output: output || `Exit code ${code}`, touchedScripts: diff.touchedScripts, snapshotHash: diff.snapshotHash });
    };

    const clampedTimeout = Math.max(10, Math.min(300, Number(timeoutSec) || 90));
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (isWin && child.pid) {
          spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 2500 });
        } else {
          child.kill("SIGKILL");
        }
      } catch {
        // ignore
      }
      setTimeout(() => finalize(-1, `Timeout (${clampedTimeout}s)`), 1500).unref?.();
    }, clampedTimeout * 1000);

    child.on("error", (err) => finalize(-1, err.message));
    child.on("close", (code) => finalize(code));
  });
}

export function discardWorktree(wt) {
  if (!wt) return { ok: true };
  try {
    if (wt.repoCwd && fs.existsSync(wt.repoCwd)) {
      runGit(wt.repoCwd, ["worktree", "remove", "--force", wt.wtPath]);
    }
    if (wt.wtPath && fs.existsSync(wt.wtPath)) {
      fs.rmSync(wt.wtPath, { recursive: true, force: true });
    }
  } catch {
    // best-effort cleanup
  }
  return { ok: true };
}
