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

/**
 * Pure unified-diff hunk parser for Cross-Worker Overlap Detection (v11.0.0, 0 extra LLM calls!).
 * Parses unified diff patches (`diff --git`, `rename from/to`, `@@ -a[,b] +c[,d] @@`) into:
 * - modified/deleted half-open original-line intervals `[start, end)`
 * - pure insertion boundaries `gap(k)`
 * - path operations (`modify` | `add` | `delete` | `rename` | `binary`)
 */
export function parseUnifiedPatchSpans(patchText) {
  const files = new Map();
  const lines = String(patchText || "").split(/\r?\n/);
  let cur = null;
  let oldCursor = 0;
  let inHunk = false;
  let runDelStart = null;
  let runDelEnd = null;
  let runHasAdd = false;

  const flushRun = () => {
    if (!cur) return;
    if (runDelStart !== null) {
      cur.intervals.push([runDelStart, runDelEnd]);
    } else if (runHasAdd) {
      const k = Math.max(0, oldCursor - 1);
      if (!cur.gaps.includes(k)) cur.gaps.push(k);
    }
    runDelStart = null;
    runDelEnd = null;
    runHasAdd = false;
  };

  const ensureEntry = (sourcePath, destPath) => {
    const key = sourcePath && sourcePath !== "/dev/null" ? sourcePath : destPath;
    if (!key) return null;
    let entry = files.get(key);
    if (!entry) {
      entry = {
        key,
        sourcePath: sourcePath === "/dev/null" ? null : sourcePath || key,
        destPath: destPath === "/dev/null" ? null : destPath || key,
        op: "modify",
        binary: false,
        intervals: [],
        gaps: [],
      };
      files.set(key, entry);
    }
    return entry;
  };

  for (const line of lines) {
    if (line.startsWith("diff --git ")) {
      flushRun();
      inHunk = false;
      const m = line.match(/^diff --git "?a\/(.+?)"? "?b\/(.+?)"?$/);
      cur = m ? ensureEntry(m[1], m[2]) : null;
      continue;
    }
    if (!cur) continue;
    if (line.startsWith("rename from ")) {
      cur.sourcePath = line.slice("rename from ".length).trim();
      cur.op = "rename";
      continue;
    }
    if (line.startsWith("rename to ")) {
      cur.destPath = line.slice("rename to ".length).trim();
      cur.op = "rename";
      continue;
    }
    if (line.startsWith("new file mode ")) {
      cur.op = "add";
      cur.sourcePath = null;
      continue;
    }
    if (line.startsWith("deleted file mode ")) {
      cur.op = "delete";
      cur.destPath = null;
      continue;
    }
    if (line.startsWith("Binary files ") || line.startsWith("GIT binary patch")) {
      cur.binary = true;
      continue;
    }
    if (line.startsWith("@@ ")) {
      flushRun();
      const hm = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      if (hm) {
        const oldStart = Number(hm[1]);
        const oldCount = hm[2] === undefined ? 1 : Number(hm[2]);
        inHunk = true;
        if (oldCount === 0) {
          // Pure insertion hunk at gap(oldStart)
          if (!cur.gaps.includes(oldStart)) cur.gaps.push(oldStart);
          oldCursor = oldStart + 1;
        } else {
          oldCursor = oldStart;
        }
      }
      continue;
    }
    if (!inHunk) continue;
    if (line.startsWith("\\ No newline")) continue;
    if (line.startsWith("-")) {
      if (runDelStart === null) runDelStart = oldCursor;
      oldCursor += 1;
      runDelEnd = oldCursor;
    } else if (line.startsWith("+")) {
      runHasAdd = true;
    } else if (line.startsWith(" ")) {
      flushRun();
      oldCursor += 1;
    } else {
      flushRun();
      inHunk = false;
    }
  }
  flushRun();
  return [...files.values()];
}

function intervalsOverlap(a, b) {
  return Math.max(a[0], b[0]) < Math.min(a[1], b[1]);
}

function gapInsideInterval(gapK, iv) {
  return gapK >= iv[0] && gapK < iv[1] - 1;
}

/**
 * Pure Cross-Worker Overlap Detector (0 extra LLM calls!).
 * Compares ready worktrees from distinct workers and reports:
 * - `path_conflict` (delete vs edit, conflicting renames, two workers adding same file)
 * - `line_overlap` (overlapping original-line intervals or identical pure-insertion gap)
 * - `same_file` (same file edited on disjoint lines)
 */
export function detectWorktreeOverlaps(worktrees = []) {
  const ready = (Array.isArray(worktrees) ? worktrees : []).filter((w) => w && w.status === "ready" && (w.patch || (w.files && w.files.length)));
  if (ready.length < 2) {
    return { hasOverlaps: false, overlapCount: 0, files: [] };
  }

  // Group touches by normalized file path (indexing both sourcePath and destPath)
  const byFile = new Map();
  for (const wt of ready) {
    const parsed = parseUnifiedPatchSpans(wt.patch || "");
    const touchedEntries =
      parsed.length > 0
        ? parsed
        : (wt.files || []).map((f) => ({
            key: f.file,
            sourcePath: f.file,
            destPath: f.file,
            op: "modify",
            binary: false,
            intervals: [],
            gaps: [],
          }));
    for (const entry of touchedEntries) {
      const targetKeys = new Set([entry.sourcePath, entry.destPath].filter(Boolean));
      for (const fk of targetKeys) {
        if (!byFile.has(fk)) byFile.set(fk, []);
        byFile.get(fk).push({
          worktreeId: wt.id,
          workerHandle: wt.workerHandle || wt.id,
          op: entry.op,
          sourcePath: entry.sourcePath,
          destPath: entry.destPath,
          binary: entry.binary,
          intervals: entry.intervals,
          gaps: entry.gaps,
        });
      }
    }
  }

  const overlaps = [];
  for (const [file, touches] of byFile.entries()) {
    const distinctWorkers = new Set(touches.map((t) => t.workerHandle));
    if (distinctWorkers.size < 2) continue;

    let severity = "same_file";
    const collidingRanges = [];

    for (let i = 0; i < touches.length; i++) {
      for (let j = i + 1; j < touches.length; j++) {
        const a = touches[i];
        const b = touches[j];
        if (a.workerHandle === b.workerHandle) continue;

        // Path-level conflicts: delete vs anything, add vs add on same dest, conflicting renames
        if (
          a.op === "delete" ||
          b.op === "delete" ||
          (a.op === "add" && b.op === "add") ||
          (a.op === "rename" && b.op === "rename" && a.destPath !== b.destPath) ||
          (a.op === "rename" && b.op === "add" && a.destPath === b.destPath) ||
          (b.op === "rename" && a.op === "add" && a.destPath === b.destPath)
        ) {
          severity = "path_conflict";
        }

        // Line-interval intersections
        for (const ia of a.intervals) {
          for (const ib of b.intervals) {
            if (intervalsOverlap(ia, ib)) {
              if (severity !== "path_conflict") severity = "line_overlap";
              collidingRanges.push({
                start: Math.max(ia[0], ib[0]),
                end: Math.min(ia[1], ib[1]) - 1,
                workers: [a.workerHandle, b.workerHandle],
              });
            }
          }
          for (const gb of b.gaps) {
            if (gapInsideInterval(gb, ia)) {
              if (severity !== "path_conflict") severity = "line_overlap";
              collidingRanges.push({ start: gb, end: gb, workers: [a.workerHandle, b.workerHandle] });
            }
          }
        }
        for (const ga of a.gaps) {
          if (b.gaps.includes(ga)) {
            if (severity !== "path_conflict") severity = "line_overlap";
            collidingRanges.push({ start: ga, end: ga, workers: [a.workerHandle, b.workerHandle] });
          }
          for (const ib of b.intervals) {
            if (gapInsideInterval(ga, ib)) {
              if (severity !== "path_conflict") severity = "line_overlap";
              collidingRanges.push({ start: ga, end: ga, workers: [a.workerHandle, b.workerHandle] });
            }
          }
        }
      }
    }

    overlaps.push({
      file,
      severity,
      workers: touches.map((t) => ({
        worktreeId: t.worktreeId,
        workerHandle: t.workerHandle,
        op: t.op,
        intervals: t.intervals,
        gaps: t.gaps,
      })),
      collidingRanges,
    });
  }

  return {
    hasOverlaps: overlaps.length > 0,
    overlapCount: overlaps.length,
    files: overlaps.sort((a, b) => {
      const rank = { path_conflict: 0, line_overlap: 1, same_file: 2 };
      return (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3) || a.file.localeCompare(b.file);
    }),
  };
}

/**
 * Safely cleans up orphan Teammates worktrees strictly confined under `os.tmpdir()/teammates-worktrees`.
 * Never removes active worktrees, never follows symlinks outside the managed root, and skips dirty worktrees.
 */
export function cleanupOrphanWorktrees(repoCwd, activeWorktreePaths = new Set()) {
  const managedRoot = path.resolve(os.tmpdir(), "teammates-worktrees");
  if (!fs.existsSync(managedRoot)) {
    return { ok: true, removed: [], skipped: [], message: "Aucun worktree orphelin détecté." };
  }
  const realManagedRoot = fs.realpathSync(managedRoot);
  const activeNormalized = new Set([...activeWorktreePaths].map((p) => path.resolve(String(p || "")).toLowerCase()));
  const removed = [];
  const skipped = [];

  for (const entry of fs.readdirSync(realManagedRoot, { withFileTypes: true })) {
    const full = path.join(realManagedRoot, entry.name);
    try {
      const lstat = fs.lstatSync(full);
      if (lstat.isSymbolicLink() || !lstat.isDirectory()) {
        skipped.push({ path: full, reason: "symlink_or_non_dir" });
        continue;
      }
      const realEntry = fs.realpathSync(full);
      if (!realEntry.startsWith(realManagedRoot + path.sep)) {
        skipped.push({ path: full, reason: "outside_managed_root" });
        continue;
      }
      if (activeNormalized.has(path.resolve(realEntry).toLowerCase())) {
        skipped.push({ path: realEntry, reason: "active_in_session" });
        continue;
      }
      if (repoCwd && isGitRepo(repoCwd)) {
        // Safe non-force remove first so dirty worktrees are preserved and reported
        const rm = runGit(repoCwd, ["worktree", "remove", "--", realEntry], undefined, 8000);
        if (rm.status === 0) {
          removed.push(realEntry);
          continue;
        }
        const errText = `${rm.stderr || rm.stdout || ""}`;
        if (/not a working tree/i.test(errText)) {
          fs.rmSync(realEntry, { recursive: true, force: true });
          removed.push(realEntry);
        } else {
          skipped.push({ path: realEntry, reason: "dirty_or_locked" });
        }
      } else {
        skipped.push({ path: realEntry, reason: "no_repo_context" });
      }
    } catch (err) {
      skipped.push({ path: full, reason: err.message });
    }
  }

  if (repoCwd && isGitRepo(repoCwd)) {
    runGit(repoCwd, ["worktree", "prune"]);
  }

  return {
    ok: true,
    removed,
    skipped,
    message:
      removed.length > 0
        ? `🧹 ${removed.length} worktree(s) orphelin(s) nettoyé(s)${skipped.length ? ` (${skipped.length} préservé(s))` : ""}.`
        : `Aucun worktree orphelin propre à supprimer (${skipped.length} actif(s)/sale(s) préservé(s)).`,
  };
}
