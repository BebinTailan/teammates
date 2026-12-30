/**
 * Isolated Git Worktree Manager for Parallel Multi-Agent Coding.
 * Gives each coding worker its own temporary detached Git worktree so ChatGPT & Claude
 * never collide on the same files, then surfaces clean diff summaries for 1-click Apply / Reject.
 */
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function runGit(cwd, args, input = undefined, timeout = 8000) {
  return spawnSync("git", args, {
    cwd,
    input,
    encoding: "utf8",
    timeout,
    windowsHide: true,
  });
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
    status: "active", // "active" | "ready" | "applied" | "discarded" | "clean"
    createdAt: new Date().toISOString(),
  };
}

export function captureWorktreeDiff(wt) {
  if (!wt || !fs.existsSync(wt.wtPath)) {
    return { hasChanges: false, stat: "", files: [], patch: "" };
  }
  // Stage untracked files with intent-to-add so `git diff` includes newly created files cleanly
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

  return {
    hasChanges: patch.trim().length > 0,
    stat: String(statRes.stdout || "").trim(),
    files,
    patch: patch.slice(0, 64 * 1024), // cap stored preview patch to 64 KiB
    fullPatchLength: patch.length,
  };
}

export function applyWorktreeToRepo(wt) {
  if (!wt || !fs.existsSync(wt.repoCwd) || !fs.existsSync(wt.wtPath)) {
    return { ok: false, message: "Worktree ou dépôt introuvable." };
  }
  runGit(wt.wtPath, ["add", "-N", "."]);
  const patchRes = runGit(wt.wtPath, ["diff", "--no-color", "--binary"]);
  const patch = String(patchRes.stdout || "");
  if (!patch.trim()) {
    discardWorktree(wt);
    return { ok: true, message: "Aucune modification à appliquer (worktree nettoyé)." };
  }
  const applyRes = runGit(wt.repoCwd, ["apply", "--whitespace=nowarn", "-"], patch, 12000);
  if (applyRes.status !== 0) {
    return {
      ok: false,
      message: `Conflit lors de l'application du patch : ${(applyRes.stderr || applyRes.stdout || "inconnu").trim().slice(0, 260)}`,
    };
  }
  discardWorktree(wt);
  return { ok: true, message: `Patch de ${wt.workerHandle} appliqué proprement sur le dépôt et worktree nettoyé.` };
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
