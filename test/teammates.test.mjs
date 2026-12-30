import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

import { SERVER_VERSION } from "../server/constants.mjs";
import { compareSemverDesc } from "../server/discovery.mjs";
import { appendJournalEvent, getResumableWorkers, readJournal, reconcileInterruptedRun, summarizeJournal } from "../server/journal.mjs";
import { extractCrispSummary } from "../server/local-llm.mjs";
import { aggregateDebateBoard, parseDebateBallot } from "../server/orchestrator.mjs";
import { loadPlaybooks, resolvePlaybook, validatePlaybook } from "../server/playbooks.mjs";
import { jsEstimateTokens, jsPackContext, jsSolveRoute, rustCore } from "../server/rust-bridge.mjs";
import { resolveTierModel, spawnCli } from "../server/cli-runners.mjs";
import { computeQuotaRecoveryTimeline, defaultProject, normalizeUsageStats, redactSecrets, sanitizeProject } from "../server/store.mjs";
import {
  applyWorktreeToRepo,
  captureWorktreeDiff,
  createIsolatedWorktree,
  detectWorktreeOverlaps,
  discardWorktree,
  rollbackWorktreePatch,
  verifyWorktreeWithCommand,
} from "../server/worktree.mjs";
import { handleMessage, TOOLS } from "../server/index.mjs";
import { collectDoctorReport } from "../scripts/doctor.mjs";
import { fetchRustCore } from "../scripts/fetch-rust-core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

after(() => {
  rustCore.shutdown();
});

test("MCP protocol handshake, tools/list, and resources/read", async () => {
  const init = await handleMessage({ id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } });
  assert.equal(init.result.serverInfo.name, "teammates");
  assert.equal(init.result.serverInfo.version, SERVER_VERSION);

  const list = await handleMessage({ id: 2, method: "tools/list" });
  const names = list.result.tools.map((t) => t.name);
  assert.ok(names.includes("teammates_open"));
  assert.ok(names.includes("teammates_swarm_run"));
  assert.ok(names.includes("teammates_eco_control"));
  assert.equal(names.length, TOOLS.length);

  const resList = await handleMessage({ id: 3, method: "resources/list" });
  const uri = resList.result.resources[0].uri;
  assert.ok(uri.startsWith("ui://teammates/"));

  const resRead = await handleMessage({ id: 4, method: "resources/read", params: { uri } });
  assert.equal(resRead.result.contents[0].mimeType, "text/html;profile=mcp-app");
  assert.ok(resRead.result.contents[0].text.includes("Teammates v10"));
});

test("Rust core sidecar ping & JS parity for tokenizer, BM25 packer, and Eco-Router", async () => {
  const ping = await rustCore.call("ping", {});
  assert.equal(ping.ok, true);
  assert.equal(String(ping.version).split(".")[0], SERVER_VERSION.split(".")[0]);

  const sample = "Économie 5h avec orchestration Rust & Node.js 🚀\nexport async function run(x) { return x + 1; }";
  const rustTok = await rustCore.call("estimate_tokens", { text: sample, calibration: 1.0 });
  const jsTok = jsEstimateTokens(sample, 1.0);
  // Parity within reasonable tolerance
  assert.ok(Math.abs(rustTok.tokens - jsTok) <= 8, `rust=${rustTok.tokens} js=${jsTok}`);

  const packInput = {
    prompt: "Optimize Claude Lite quota and BM25 context packing",
    maxTokens: 90,
    aggressiveness: "balanced",
    calibration: 1.0,
    sections: [
      { id: "a", text: "BM25 context packing saves 5h quota for Claude Lite.\n\nRepeated line.\n\nRepeated line.", priority: 1 },
      { id: "b", text: "Irrelevant filler text about gardening tulips and roses. ".repeat(30), priority: 0 },
    ],
  };
  const rustPacked = await rustCore.call("pack_context", packInput);
  const jsPacked = jsPackContext(packInput);
  assert.ok(rustPacked.packedText.includes("BM25"));
  assert.ok(jsPacked.packedText.includes("BM25"));
  assert.ok(rustPacked.savedTokens > 0);
  assert.ok(jsPacked.savedTokens > 0);

  const routeReq = {
    prompt: "Fix typo in README",
    strategy: "claude_lite",
    claudeLiteEnabled: true,
    claudeMaxTier: "haiku",
    claudeMaxSharePct: 20,
    chatgptPressurePct: 10,
    claudePressurePct: 15,
    chatgptEnabled: true,
    claudeEnabled: true,
    geminiEnabled: true,
    chatgptCooldown: false,
    claudeCooldown: false,
    execMode: "auto",
  };
  const rRoute = await rustCore.call("route", routeReq);
  const jRoute = jsSolveRoute(routeReq);
  assert.equal(rRoute.claudeAllowed, false);
  assert.equal(jRoute.claudeAllowed, false);
  assert.equal(rRoute.claudeTierCap, "haiku");
  assert.equal(jRoute.claudeTierCap, "haiku");
  assert.equal(rRoute.claudeBlockImplicitWake, true);
});

test("Rust SHA-256 disk cache put/get/stats/clear roundtrip", async () => {
  const tmpCache = fs.mkdtempSync(path.join(os.tmpdir(), "tm-test-cache-"));
  try {
    const keyRes = await rustCore.call("cache_key", {
      provider: "chatgpt",
      model: "gpt-6.3-astra",
      effort: "medium",
      roleHeader: "sys",
      prompt: "Explain Rust ownership",
      contextHash: "abc123",
      workspaceFp: "fp1",
    });
    assert.equal(keyRes.key.length, 64);

    if (rustCore.getTelemetry().engine === "rust") {
      const putRes = await rustCore.call("cache_put", {
        cacheDir: tmpCache,
        key: keyRes.key,
        text: "Ownership guarantees memory safety without GC.",
        actualModel: "gpt-6.3-astra",
        totalTokens: 950,
        ttlSecs: 600,
      });
      assert.equal(putRes.stored, true);

      const getRes = await rustCore.call("cache_get", { cacheDir: tmpCache, key: keyRes.key });
      assert.equal(getRes.hit, true);
      assert.equal(getRes.savedTokens, 950);

      const clr = await rustCore.call("cache_clear", { cacheDir: tmpCache });
      assert.equal(clr.removed, 1);
    }
  } finally {
    fs.rmSync(tmpCache, { recursive: true, force: true });
  }
});

test("Claude-Lite Guardian enforces tier ceiling on resolveTierModel", () => {
  const proj = sanitizeProject({
    ...defaultProject(),
    loadStrategy: "claude_lite",
    claudeLite: { enabled: true, maxTier: "haiku", workerTier: "haiku", maxSharePct: 20, blockImplicitWake: true, maxContextTokens: 1600 },
    tierModels: {
      gemini: { master: "auto", worker: "auto" },
      chatgpt: { master: "auto", worker: "auto" },
      claude: { master: "claude-opus-5-6", worker: "claude-opus-5-6" },
    },
  });
  const masterCfg = resolveTierModel("claude", "master", proj, null, { usageStats: {} });
  assert.equal(masterCfg.model, "haiku");
  assert.equal(masterCfg.downgradedByLite, true);
});

test("300-minute rolling quota tracker migrates legacy events5h and drops expired buckets", () => {
  const now = Date.now();
  const sixHoursAgo = now - 6 * 60 * 60 * 1000;
  const stats = normalizeUsageStats({
    claude: {
      calls: 2,
      events5h: [
        { ts: sixHoursAgo, units: 10 },
        { ts: now - 5 * 60 * 1000, units: 2.5 },
      ],
    },
  });
  assert.equal(stats.claude.window5hUnits, 2.5);
  assert.ok(stats.claude.pressure5hPct > 0);
});

test("compareSemverDesc sorts extension directories by highest semantic version", () => {
  const list = [
    "anthropic.claude-code-2.1.90-win32-x64",
    "anthropic.claude-code-2.1.358-win32-x64",
    "anthropic.claude-code-2.0.100-win32-x64",
  ];
  list.sort(compareSemverDesc);
  assert.equal(list[0], "anthropic.claude-code-2.1.358-win32-x64");
  assert.equal(list[2], "anthropic.claude-code-2.0.100-win32-x64");
});

test("Stop hook ignores generic SyntaxError containing 'token' (no false-positive quota relay)", () => {
  const hookPath = path.join(ROOT, "scripts", "on-stop.mjs");
  const res = spawnSync(process.execPath, [hookPath], {
    input: JSON.stringify({
      terminationReason: "ERROR",
      error: "SyntaxError: Unexpected token '}' in JSON at position 42",
      conversationId: "test-conv-1",
      lastUserInput: "Parse this JSON",
    }),
    encoding: "utf8",
  });
  assert.equal(res.status, 0);
  assert.equal(res.stdout.trim(), "{}");
});

test("Rust workspace scanner extracts symbols on teammates repository", async () => {
  const scan = await rustCore.call("scan_workspace", { cwd: ROOT, maxFiles: 120, maxDepth: 3 });
  assert.ok(scan.fileCount >= 10);
  assert.ok(scan.fingerprint.length >= 8);
  assert.ok(scan.compactMap.includes("Repo Map"));
});

test("v10.1: Secret redaction masks API keys and bearer tokens before UI/export", () => {
  const raw = "Header Authorization: Bearer eyJhbGciOiJIUzI1NiJ9 and sk-proj-1234567890abcdef123456";
  const safe = redactSecrets(raw);
  assert.ok(!safe.includes("eyJhbGciOiJIUzI1NiJ9"));
  assert.ok(!safe.includes("sk-proj-1234567890abcdef123456"));
  assert.ok(safe.includes("[REDACTED_TOKEN]"));
  assert.ok(safe.includes("[REDACTED_KEY]"));
});

test("v10.1: 5h Quota recovery timeline computes sparkline points and next drop countdown", () => {
  const nowMin = Math.floor(Date.now() / 60000);
  const tl = computeQuotaRecoveryTimeline({
    chatgpt: { buckets5h: { [nowMin - 280]: 3.0, [nowMin - 10]: 1.5 } },
    claude: { buckets5h: {} },
  });
  assert.equal(tl.chatgpt.points.length, 31);
  assert.equal(tl.chatgpt.totalCurrent, 4.5);
  assert.ok(tl.chatgpt.nextDropInMin >= 15 && tl.chatgpt.nextDropInMin <= 25);
  assert.equal(tl.chatgpt.nextDropUnits, 3);
  assert.equal(tl.claude.nextDropInMin, null);
});

test("v10.1: Rust SimHash polarity guard blocks opposite intents and pre-flight estimate_mission runs locally", async () => {
  const sim = await rustCore.call("simhash", {
    text: "Add authentication check on admin endpoint",
    other: "Remove authentication check on admin endpoint",
  });
  assert.equal(sim.polaritySafe, false);

  const preflight = await handleMessage({
    id: 99,
    method: "tools/call",
    params: {
      name: "teammates_eco_control",
      arguments: {
        action: "estimate_mission",
        prompt: "Rename variable foo to bar in README",
        cwd: ROOT,
      },
    },
  });
  const est = preflight.result.structuredContent.estimate;
  assert.ok(est.inputTokens > 0);
  assert.equal(est.claudeCallsExpected, 0);
});

test("v10.3: Crisp summary, Eco Debate ballot aggregation, and Git Worktree isolation lifecycle", () => {
  const sum = extractCrispSummary("# Teammates v10\n\n**Voici :**\n- Ajoute le cache SHA-256 et isole les workers.", 90);
  assert.ok(sum.includes("Ajoute le cache SHA-256"));
  assert.ok(!sum.startsWith("#"));

  const b1 = parseDebateBallot('{"vote":"PRO","confidence":9,"stance":"Utiliser Rust std-only","pros":"Zéro dépendance","risk":"Parseur JSON maison"}', "@gpt-master", "chatgpt");
  const b2 = parseDebateBallot('{"vote":"PRO","confidence":8,"stance":"Oui avec tests de parité","pros":"Latence <1ms","risk":"Maintenance"}', "@claude-master", "claude");
  const b3 = parseDebateBallot('{"vote":"HYBRID","confidence":7,"stance":"Rust + fallback JS","pros":"Portabilité","risk":"Double implémentation"}', "@gemini-master", "gemini");
  const board = aggregateDebateBoard("Rust core?", [b1, b2, b3]);
  assert.equal(board.majorityVote, "PRO");
  assert.equal(board.consensusPct, 67);
  assert.equal(board.ballots.length, 3);

  // Real isolated Git worktree lifecycle test in a temp repo
  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), "tm-wt-test-"));
  try {
    spawnSync("git", ["init"], { cwd: tmpRepo });
    spawnSync("git", ["config", "user.email", "test@local"], { cwd: tmpRepo });
    spawnSync("git", ["config", "user.name", "Test"], { cwd: tmpRepo });
    fs.writeFileSync(path.join(tmpRepo, "hello.txt"), "v1\n", "utf8");
    spawnSync("git", ["add", "."], { cwd: tmpRepo });
    spawnSync("git", ["commit", "-m", "init"], { cwd: tmpRepo });

    const wt = createIsolatedWorktree(tmpRepo, "@gpt-builder");
    assert.ok(wt && fs.existsSync(wt.wtPath));
    fs.writeFileSync(path.join(wt.wtPath, "hello.txt"), "v2 from worktree\n", "utf8");
    const diff = captureWorktreeDiff(wt);
    assert.equal(diff.hasChanges, true);
    assert.equal(diff.files.length, 1);
    assert.ok(diff.patch.includes("v2 from worktree"));
    // Original repo must remain completely untouched until Apply!
    assert.equal(fs.readFileSync(path.join(tmpRepo, "hello.txt"), "utf8"), "v1\n");
    discardWorktree(wt);
    assert.equal(fs.existsSync(wt.wtPath), false);
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
});

test("v10.4: Per-file Worktree apply (incl. untracked), traversal guard, 1-click rollback, async verification & AbortSignal cancel", async () => {
  // 1. Pre-aborted AbortSignal cancels immediately
  const ac = new AbortController();
  ac.abort();
  const abortRes = await spawnCli(process.execPath, ["-e", "setTimeout(()=>{}, 5000)"], { signal: ac.signal });
  assert.equal(abortRes.cancelled, true);
  assert.equal(abortRes.ok, false);

  // 1b. In-flight AbortSignal kills running child cleanly
  const acLive = new AbortController();
  setTimeout(() => acLive.abort(), 120);
  const liveAbortRes = await spawnCli(process.execPath, ["-e", "setTimeout(()=>{}, 10000)"], { signal: acLive.signal });
  assert.equal(liveAbortRes.cancelled, true);
  assert.equal(liveAbortRes.ok, false);

  // 2. Per-file cherry-pick apply + untracked file + path traversal guard + rollback + async verification
  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), "tm-wt-v104-"));
  try {
    spawnSync("git", ["init"], { cwd: tmpRepo });
    spawnSync("git", ["config", "user.email", "test@local"], { cwd: tmpRepo });
    spawnSync("git", ["config", "user.name", "Test"], { cwd: tmpRepo });
    fs.writeFileSync(path.join(tmpRepo, "a.txt"), "a1\n", "utf8");
    fs.writeFileSync(path.join(tmpRepo, "b.txt"), "b1\n", "utf8");
    fs.writeFileSync(path.join(tmpRepo, "package.json"), '{"name":"demo"}\n', "utf8");
    spawnSync("git", ["add", "."], { cwd: tmpRepo });
    spawnSync("git", ["commit", "-m", "init"], { cwd: tmpRepo });

    const wt = createIsolatedWorktree(tmpRepo, "@gpt-cherry");
    fs.writeFileSync(path.join(wt.wtPath, "a.txt"), "a2\n", "utf8");
    fs.writeFileSync(path.join(wt.wtPath, "b.txt"), "b2\n", "utf8");
    fs.writeFileSync(path.join(wt.wtPath, "new-file.txt"), "created\n", "utf8");
    fs.writeFileSync(path.join(wt.wtPath, "package.json"), '{"name":"demo","scripts":{"test":"echo hi"}}\n', "utf8");

    // Empty selection and path traversal MUST be rejected
    assert.equal(applyWorktreeToRepo(wt, []).ok, false);
    assert.equal(applyWorktreeToRepo(wt, ["../escape.txt"]).ok, false);

    // Async verification blocks with WARN_SCRIPT_EDITED because package.json was edited
    const warnRes = await verifyWorktreeWithCommand(wt, "node -e \"process.exit(0)\"", { allowScriptEdits: false });
    assert.equal(warnRes.status, "WARN_SCRIPT_EDITED");
    assert.ok(warnRes.touchedScripts.includes("package.json"));

    // Explicit consent runs command asynchronously inside worktree
    const passRes = await verifyWorktreeWithCommand(wt, "node -e \"console.log('ok')\"", { allowScriptEdits: true });
    assert.equal(passRes.status, "PASS");

    // Cherry-pick a.txt + untracked new-file.txt (leave b.txt untouched!)
    const applied = applyWorktreeToRepo(wt, ["a.txt", "new-file.txt"]);
    assert.equal(applied.ok, true);
    assert.ok(applied.rollbackPatch?.startsWith("b64:"));
    assert.equal(fs.readFileSync(path.join(tmpRepo, "a.txt"), "utf8").trim(), "a2");
    assert.equal(fs.readFileSync(path.join(tmpRepo, "new-file.txt"), "utf8").trim(), "created");
    assert.equal(fs.readFileSync(path.join(tmpRepo, "b.txt"), "utf8").trim(), "b1");

    // 1-click Rollback restores a.txt and removes new-file.txt cleanly
    const rb = rollbackWorktreePatch({ ...wt, rollbackPatch: applied.rollbackPatch });
    assert.equal(rb.ok, true);
    assert.equal(fs.readFileSync(path.join(tmpRepo, "a.txt"), "utf8").trim(), "a1");
    assert.equal(fs.existsSync(path.join(tmpRepo, "new-file.txt")), false);
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
});

test("v11.0: Durable JSONL journal crash-recovery, Playbooks closed-schema, Cross-Worker Overlaps & Zero-Cargo SHA-256 Doctor", async () => {
  // 1. Durable JSONL Journal + Truncated-tail recovery + Resume-failed-only reconciliation
  const tmpJournalDir = fs.mkdtempSync(path.join(os.tmpdir(), "tm-journal-v11-"));
  try {
    const sid = "v11-crash-test";
    appendJournalEvent(sid, { type: "run_start", runId: "r1", workers: [{ workerId: "chatgpt:w1" }, { workerId: "claude:w2" }] }, { baseDir: tmpJournalDir });
    appendJournalEvent(sid, { type: "worker_done", runId: "r1", workerId: "chatgpt:w1", attemptId: "a1" }, { baseDir: tmpJournalDir });
    appendJournalEvent(sid, { type: "worker_start", runId: "r1", workerId: "claude:w2", attemptId: "a2" }, { baseDir: tmpJournalDir });

    // Simulate mid-write crash (partial JSON line without trailing newline)
    const jPath = path.join(tmpJournalDir, `${sid}.jsonl`);
    fs.appendFileSync(jPath, '{"v":1,"seq":4,"type":"worker_do', "utf8");

    const parsed = readJournal(sid, { baseDir: tmpJournalDir });
    assert.equal(parsed.truncatedTail, true);
    assert.equal(parsed.events.length, 3);
    assert.equal(parsed.lastSeq, 3);

    const mockRun = {
      sessionId: sid,
      runId: "r1",
      status: "running",
      roster: [
        { id: "gemini:master", handle: "@gemini-master", cluster: "gemini" },
        { id: "chatgpt:w1", handle: "@gpt-w1", cluster: "chatgpt" },
        { id: "claude:w2", handle: "@claude-w2", cluster: "claude" },
      ],
      nodeStates: {
        "gemini:master": { status: "waiting" },
        "chatgpt:w1": { status: "done", attemptId: "a1" },
        "claude:w2": { status: "working", attemptId: "a2" },
      },
    };
    const rec = reconcileInterruptedRun(mockRun, new Map(), { baseDir: tmpJournalDir });
    assert.equal(rec.changed, true);
    assert.deepEqual(rec.interruptedWorkers, ["claude:w2"]);
    assert.equal(mockRun.nodeStates["chatgpt:w1"].status, "done"); // Preserved!
    assert.equal(mockRun.nodeStates["claude:w2"].status, "interrupted");
    assert.deepEqual(
      getResumableWorkers(mockRun).map((w) => w.id),
      ["claude:w2"]
    );
    const sum = summarizeJournal(sid, { baseDir: tmpJournalDir });
    assert.equal(sum.workers["chatgpt:w1"].status, "done");
    assert.equal(sum.workers["claude:w2"].status, "interrupted");
  } finally {
    fs.rmSync(tmpJournalDir, { recursive: true, force: true });
  }

  // 2. Shareable Repo Playbooks loader & closed-schema security guard
  const catalog = loadPlaybooks(ROOT);
  assert.ok(catalog.playbooks.some((p) => p.qualifiedId === "builtin:pre-commit-review"));
  assert.ok(catalog.playbooks.some((p) => p.qualifiedId === "repo:pre-commit-review"));
  assert.ok(catalog.playbooks.some((p) => p.qualifiedId === "repo:security-pr-audit"));
  assert.ok(catalog.playbooks.some((p) => p.qualifiedId === "repo:rust-perf-pass"));
  assert.equal(catalog.diagnostics.length, 0);
  assert.ok(resolvePlaybook(catalog, "repo:pre-commit-review"));

  // Closed schema MUST reject dangerous privilege-escalation keys
  const badPb = validatePlaybook(
    {
      schemaVersion: 1,
      id: "evil-pb",
      title: "Evil",
      description: "Tries to escalate",
      allowWrite: true,
      workers: [{ id: "w1", cluster: "chatgpt", role: "coder" }],
    },
    "evil.json"
  );
  assert.equal(badPb.ok, false);

  // 3. Cross-Worker Overlap Detector (0 extra LLM calls)
  const patchWorkerA = [
    "diff --git a/src/app.js b/src/app.js",
    "--- a/src/app.js",
    "+++ b/src/app.js",
    "@@ -10,4 +10,4 @@",
    " line10",
    "-old11",
    "-old12",
    "+new11A",
    "+new12A",
    " line13",
    "diff --git a/src/disjoint.js b/src/disjoint.js",
    "--- a/src/disjoint.js",
    "+++ b/src/disjoint.js",
    "@@ -2,2 +2,2 @@",
    "-a",
    "+aA",
    " b",
    "diff --git a/src/removed.js b/src/removed.js",
    "deleted file mode 100644",
    "--- a/src/removed.js",
    "+++ /dev/null",
  ].join("\n");

  const patchWorkerB = [
    "diff --git a/src/app.js b/src/app.js",
    "--- a/src/app.js",
    "+++ b/src/app.js",
    "@@ -11,3 +11,3 @@",
    "-old11",
    "-old12",
    "+new11B",
    "+new12B",
    " line13",
    "diff --git a/src/disjoint.js b/src/disjoint.js",
    "--- a/src/disjoint.js",
    "+++ b/src/disjoint.js",
    "@@ -40,2 +40,2 @@",
    "-z",
    "+zB",
    " end",
    "diff --git a/src/removed.js b/src/removed.js",
    "--- a/src/removed.js",
    "+++ b/src/removed.js",
    "@@ -1,2 +1,2 @@",
    "-x",
    "+y",
  ].join("\n");

  const ov = detectWorktreeOverlaps([
    { id: "wt-a", workerHandle: "@gpt-a", status: "ready", patch: patchWorkerA },
    { id: "wt-b", workerHandle: "@gpt-b", status: "ready", patch: patchWorkerB },
  ]);
  assert.equal(ov.hasOverlaps, true);
  assert.equal(ov.overlapCount, 3);
  const byPath = Object.fromEntries(ov.files.map((f) => [f.file, f]));
  assert.equal(byPath["src/removed.js"].severity, "path_conflict");
  assert.equal(byPath["src/app.js"].severity, "line_overlap");
  assert.ok(byPath["src/app.js"].collidingRanges.some((r) => r.start === 11 && r.end === 12));
  assert.equal(byPath["src/disjoint.js"].severity, "same_file");

  // 4. Zero-Cargo SHA-256 Verified Fetcher (offline transport) & Doctor diagnostics
  const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), "tm-dist-v11-"));
  try {
    const payload = Buffer.from("fake-teammates-core-binary-v11");
    const goodSha = crypto.createHash("sha256").update(payload).digest("hex");
    const manifestPath = path.join(tmpDist, "checksums.json");
    const cacheDir = path.join(tmpDist, "cache");
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({
        schemaVersion: 1,
        version: "11.0.0",
        repo: "BebinTailan/teammates",
        targets: {
          "test-x64": { asset: "teammates-core-test-x64", sha256: goodSha, size: payload.length },
        },
      }),
      "utf8"
    );

    // Tampered payload MUST be rejected before touching destination
    const badRes = await fetchRustCore({
      manifestPath,
      cacheDir,
      target: "test-x64",
      transport: async () => Buffer.from("TAMPERED-BYTES-SAME-LEN-000000"),
    });
    assert.equal(badRes.ok, false);
    assert.equal(badRes.status, "sha256_mismatch");

    // Matching payload succeeds & writes atomically; second call hits verified cache
    const okRes = await fetchRustCore({
      manifestPath,
      cacheDir,
      target: "test-x64",
      transport: async () => payload,
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.status, "downloaded_verified");
    assert.ok(fs.existsSync(okRes.path));

    const hitRes = await fetchRustCore({
      manifestPath,
      cacheDir,
      target: "test-x64",
      transport: async () => {
        throw new Error("Should not hit network on verified cache hit");
      },
    });
    assert.equal(hitRes.ok, true);
    assert.equal(hitRes.status, "cache_hit");

    const doc = collectDoctorReport(ROOT);
    assert.equal(doc.version, SERVER_VERSION);
    assert.ok(["rust", "js"].includes(doc.rustCore.engine));
    assert.ok(doc.playbooks.total >= 6);
  } finally {
    fs.rmSync(tmpDist, { recursive: true, force: true });
  }
});

test("v11.1: Marketplace Stop hook is strictly opt-in and no-op on ordinary or default Teammates sessions", () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), "tm-stop-optin-"));
  try {
    // 1. Ordinary unrelated chat with MAX_INVOCATIONS -> strictly "{}"
    const r1 = spawnSync(process.execPath, [path.join(ROOT, "scripts", "on-stop.mjs")], {
      cwd: ROOT,
      env: { ...process.env, PLUGIN_DATA: tmpData, TEAMMATES_AUTO_RELAY_ON_STOP: "" },
      input: JSON.stringify({ conversationId: "unrelated-chat", terminationReason: "MAX_INVOCATIONS", error: "" }),
      encoding: "utf8",
      timeout: 5000,
    });
    assert.equal(r1.status, 0);
    assert.equal(r1.stdout.trim(), "{}");

    // 2. Active Teammates session WITHOUT opt-in -> strictly "{}"
    fs.writeFileSync(path.join(tmpData, "run-active-s1.json"), JSON.stringify({ sessionId: "active-s1" }), "utf8");
    const r2 = spawnSync(process.execPath, [path.join(ROOT, "scripts", "on-stop.mjs")], {
      cwd: ROOT,
      env: { ...process.env, PLUGIN_DATA: tmpData, TEAMMATES_AUTO_RELAY_ON_STOP: "" },
      input: JSON.stringify({ conversationId: "active-s1", terminationReason: "MAX_INVOCATIONS", error: "" }),
      encoding: "utf8",
      timeout: 5000,
    });
    assert.equal(r2.status, 0);
    assert.equal(r2.stdout.trim(), "{}");

    // 3. Active Teammates session WITH explicit opt-in -> continues cleanly
    const r3 = spawnSync(process.execPath, [path.join(ROOT, "scripts", "on-stop.mjs")], {
      cwd: ROOT,
      env: { ...process.env, PLUGIN_DATA: tmpData, TEAMMATES_AUTO_RELAY_ON_STOP: "1" },
      input: JSON.stringify({ conversationId: "active-s1", terminationReason: "MAX_INVOCATIONS", error: "" }),
      encoding: "utf8",
      timeout: 5000,
    });
    assert.equal(r3.status, 0);
    const out3 = JSON.parse(r3.stdout.trim());
    assert.equal(out3.decision, "continue");
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});
