import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { SERVER_VERSION } from "../server/constants.mjs";
import { compareSemverDesc } from "../server/discovery.mjs";
import { jsEstimateTokens, jsPackContext, jsSolveRoute, rustCore } from "../server/rust-bridge.mjs";
import { resolveTierModel } from "../server/cli-runners.mjs";
import { computeQuotaRecoveryTimeline, defaultProject, normalizeUsageStats, redactSecrets, sanitizeProject } from "../server/store.mjs";
import { handleMessage, TOOLS } from "../server/index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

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
  assert.equal(ping.version, SERVER_VERSION);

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
  rustCore.shutdown();
});
