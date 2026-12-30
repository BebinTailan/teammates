/**
 * Durable Append-Only JSONL Run Journal & Crash-Recovery Engine (v11.0.0).
 * - Persists ordered session events (`runs/<sessionId>.jsonl`) with fsync durability.
 * - Tolerates truncated trailing lines on crash recovery without losing committed events.
 * - Reconciles interrupted runs & identifies resumable failed/cancelled/interrupted workers
 *   without ever re-running already-completed (`done`) workers.
 */
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, sanitizeSessionId } from "./store.mjs";

export const RUNS_JOURNAL_DIR = path.join(DATA_DIR, "runs");
const seqCounters = new Map();

export function getJournalPath(sessionId, baseDir = RUNS_JOURNAL_DIR) {
  const sid = sanitizeSessionId(sessionId);
  if (!sid) return null;
  const resolvedBase = path.resolve(baseDir);
  const full = path.resolve(resolvedBase, `${sid}.jsonl`);
  if (!full.startsWith(resolvedBase + path.sep)) return null;
  return full;
}

/**
 * Reads and replays a session's JSONL journal.
 * Lines must be `\n`-terminated valid JSON objects; an incomplete trailing line
 * without `\n` is ignored and reported as `truncatedTail: true`.
 */
export function readJournal(sessionId, { baseDir = RUNS_JOURNAL_DIR } = {}) {
  const filePath = getJournalPath(sessionId, baseDir);
  if (!filePath || !fs.existsSync(filePath)) {
    return { events: [], lastSeq: 0, truncatedTail: false, corruptLines: 0, filePath };
  }
  const raw = fs.readFileSync(filePath, "utf8");
  const hasTrailingNewline = raw.endsWith("\n");
  const lines = raw.split("\n");
  let truncatedTail = false;
  if (!hasTrailingNewline && lines.length > 0 && lines[lines.length - 1].length > 0) {
    truncatedTail = true;
    lines.pop();
  } else if (hasTrailingNewline) {
    lines.pop(); // empty element after final \n
  }

  const events = [];
  let lastSeq = 0;
  let corruptLines = 0;
  for (const line of lines) {
    const trimmed = line.replace(/\r$/, "").trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && typeof parsed.type === "string") {
        events.push(parsed);
        if (typeof parsed.seq === "number" && parsed.seq > lastSeq) {
          lastSeq = parsed.seq;
        }
      } else {
        corruptLines += 1;
      }
    } catch {
      corruptLines += 1;
    }
  }
  return { events, lastSeq, truncatedTail, corruptLines, filePath };
}

/**
 * Appends a single durable event to `runs/<sessionId>.jsonl`.
 * Automatically repairs a truncated tail (without `\n`) before appending.
 */
export function appendJournalEvent(sessionId, event, { baseDir = RUNS_JOURNAL_DIR } = {}) {
  const filePath = getJournalPath(sessionId, baseDir);
  if (!filePath || !event || typeof event.type !== "string") return null;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  const counterKey = filePath;
  let seq = seqCounters.get(counterKey);
  if (fs.existsSync(filePath)) {
    const stat = fs.statSync(filePath);
    if (stat.size > 0) {
      const checkFd = fs.openSync(filePath, "r");
      const lastByte = Buffer.alloc(1);
      try {
        fs.readSync(checkFd, lastByte, 0, 1, stat.size - 1);
      } finally {
        fs.closeSync(checkFd);
      }
      if (lastByte[0] !== 0x0a) {
        const rawBuf = fs.readFileSync(filePath);
        const lastNl = rawBuf.lastIndexOf(0x0a);
        fs.truncateSync(filePath, lastNl >= 0 ? lastNl + 1 : 0);
        seq = null; // Force seq resync from repaired journal
      }
    }
  }
  if (seq == null) {
    const existing = readJournal(sessionId, { baseDir });
    seq = existing.lastSeq;
  }
  seq += 1;
  seqCounters.set(counterKey, seq);

  const record = {
    v: 1,
    seq,
    ts: new Date().toISOString(),
    ...event,
  };
  const line = `${JSON.stringify(record)}\n`;
  const fd = fs.openSync(filePath, "a", 0o600);
  try {
    fs.writeSync(fd, line, undefined, "utf8");
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  return record;
}

/**
 * Reconstructs worker states and run summary from journal events.
 */
export function summarizeJournal(sessionId, { baseDir = RUNS_JOURNAL_DIR } = {}) {
  const { events, lastSeq, truncatedTail, corruptLines } = readJournal(sessionId, { baseDir });
  const workers = {};
  let activeRunId = null;
  let runStatus = "idle";
  let lastResumeId = null;
  let playbookId = null;

  for (const ev of events) {
    if (ev.type === "run_start") {
      activeRunId = ev.runId || activeRunId;
      runStatus = "running";
      playbookId = ev.playbookId || null;
      if (Array.isArray(ev.workers)) {
        for (const w of ev.workers) {
          if (w?.workerId) {
            workers[w.workerId] = { workerId: w.workerId, status: "pending", attemptId: null, doneOutput: null };
          }
        }
      }
    } else if (ev.type === "run_resume") {
      lastResumeId = ev.resumeId || null;
      runStatus = "running";
    } else if (ev.type === "worker_start" && ev.workerId) {
      const prev = workers[ev.workerId] || { workerId: ev.workerId };
      if (prev.status !== "done") {
        workers[ev.workerId] = { ...prev, status: "working", attemptId: ev.attemptId || null, startedAt: ev.ts };
      }
    } else if (ev.type === "worker_done" && ev.workerId) {
      workers[ev.workerId] = {
        ...(workers[ev.workerId] || { workerId: ev.workerId }),
        status: "done",
        attemptId: ev.attemptId || null,
        completedAt: ev.ts,
        elapsedMs: ev.elapsedMs || 0,
      };
    } else if ((ev.type === "worker_error" || ev.type === "worker_cancelled" || ev.type === "worker_interrupted") && ev.workerId) {
      const prev = workers[ev.workerId] || { workerId: ev.workerId };
      if (prev.status !== "done") {
        const nextStatus = ev.type === "worker_error" ? "error" : ev.type === "worker_cancelled" ? "cancelled" : "interrupted";
        workers[ev.workerId] = { ...prev, status: nextStatus, attemptId: ev.attemptId || prev.attemptId || null, reason: ev.reason || "" };
      }
    } else if (ev.type === "run_end") {
      runStatus = ev.status || "completed";
    }
  }

  return {
    runId: activeRunId,
    playbookId,
    lastResumeId,
    runStatus,
    lastSeq,
    eventCount: events.length,
    truncatedTail,
    corruptLines,
    workers,
  };
}

/**
 * Reconciles a persisted live run against the in-memory `activeWorkers` map.
 * Any non-Gemini worker still marked `working` with no live controller is marked `interrupted`
 * and recorded in the journal so `resume_failed_only` can cleanly recover ONLY incomplete workers.
 */
export function reconcileInterruptedRun(run, activeWorkersMap, { baseDir = RUNS_JOURNAL_DIR } = {}) {
  if (!run || !run.sessionId) return { changed: false, interruptedWorkers: [], resumableWorkers: [] };
  const sid = sanitizeSessionId(run.sessionId);
  const interruptedWorkers = [];
  let changed = false;

  for (const w of run.roster || []) {
    if (!w || w.cluster === "gemini") continue;
    const st = run.nodeStates?.[w.id];
    if (!st) continue;
    const isLive = activeWorkersMap ? activeWorkersMap.has(`${sid}::${w.id}`) : false;
    if (st.status === "working" && !isLive) {
      st.status = "interrupted";
      st.taskLabel = "⚡ Interrompu (reprise dispo)";
      delete st.liveActivity;
      delete st.livePreview;
      delete st.liveThought;
      delete st.startedAt;
      interruptedWorkers.push(w.id);
      changed = true;
      appendJournalEvent(
        sid,
        {
          type: "worker_interrupted",
          runId: run.runId,
          workerId: w.id,
          attemptId: st.attemptId || null,
          reason: "process_restarted_or_lost",
        },
        { baseDir }
      );
    }
  }

  if (changed && run.status === "running") {
    const anyLive = (run.roster || []).some((w) => w.cluster !== "gemini" && activeWorkersMap?.has(`${sid}::${w.id}`));
    if (!anyLive) {
      run.status = "interrupted";
    }
  }

  const resumableWorkers = getResumableWorkers(run);
  return { changed, interruptedWorkers, resumableWorkers };
}

/**
 * Returns non-Gemini workers eligible for `resume_failed_only` (`error`, `cancelled`, `interrupted`).
 * Completed (`done`) workers are strictly excluded so zero quota is wasted re-running them.
 */
export function getResumableWorkers(run) {
  if (!run || !Array.isArray(run.roster)) return [];
  const eligible = new Set(["error", "cancelled", "interrupted"]);
  return run.roster.filter((w) => {
    if (!w || w.cluster === "gemini") return false;
    const st = run.nodeStates?.[w.id]?.status;
    return eligible.has(st);
  });
}
