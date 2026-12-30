#!/usr/bin/env node
/**
 * Reproducible Local Zero-Token Benchmark Suite (`npm run bench`).
 * Measures Rust Core vs JS Fallback p50/p95 IPC latencies, BM25 compression ratio,
 * SHA-256 cold/warm cache performance, and workspace scanning on the local repo.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { jsEstimateTokens, jsPackContext, jsSolveRoute, rustCore } from "../server/rust-bridge.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return Math.round(sorted[idx] * 1000) / 1000;
}

async function measureAsync(iters, fn) {
  const times = [];
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    await fn(i);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return { p50Ms: percentile(times, 0.5), p95Ms: percentile(times, 0.95), avgMs: Math.round((times.reduce((a, b) => a + b, 0) / times.length) * 1000) / 1000 };
}

async function main() {
  const ping = await rustCore.call("ping", {});
  const engine = rustCore.getTelemetry().engine;

  const sampleSections = [
    { id: "diff", text: "diff --git a/server/orchestrator.mjs\n@@ -10,4 +10,9 @@\n+export function cancelWorker(sid, wid) { return true; }\n", priority: 2 },
    { id: "ctx", text: "BM25 relevance ranking packs high-signal code hunks and strips ANSI noise.\n\nDuplicate line.\n\nDuplicate line.", priority: 1 },
    { id: "noise", text: "Unrelated boilerplate log entry repeated across historical runs. ".repeat(80), priority: 0 },
  ];
  const packParams = { prompt: "Review cancelWorker race condition and BM25 packer", maxTokens: 140, aggressiveness: "balanced", calibration: 1.0, sections: sampleSections };

  const rustPackStats = await measureAsync(40, () => rustCore.call("pack_context", packParams));
  const jsPackStats = await measureAsync(40, () => Promise.resolve(jsPackContext(packParams)));
  const samplePack = await rustCore.call("pack_context", packParams);

  const rustRouteStats = await measureAsync(40, () =>
    rustCore.call("route", { prompt: "Audit auth token validation in Rust", strategy: "claude_lite", claudeLiteEnabled: true, claudeMaxTier: "haiku", claudeMaxSharePct: 25, chatgptEnabled: true, claudeEnabled: true, geminiEnabled: true, execMode: "auto" })
  );
  const jsRouteStats = await measureAsync(40, () =>
    Promise.resolve(jsSolveRoute({ prompt: "Audit auth token validation in Rust", strategy: "claude_lite", claudeLiteEnabled: true, claudeMaxTier: "haiku", claudeMaxSharePct: 25, chatgptEnabled: true, claudeEnabled: true, geminiEnabled: true, execMode: "auto" }))
  );

  const tmpCache = fs.mkdtempSync(path.join(os.tmpdir(), "tm-bench-cache-"));
  let cacheColdMs = 0;
  let cacheWarmStats = { p50Ms: 0, p95Ms: 0 };
  try {
    const k = (await rustCore.call("cache_key", { provider: "chatgpt", model: "gpt-6.3-astra", effort: "medium", roleHeader: "sys", prompt: "bench prompt", contextHash: "h1", workspaceFp: "fp1" })).key;
    const t0 = performance.now();
    await rustCore.call("cache_put", { cacheDir: tmpCache, key: k, text: "Bench response payload", actualModel: "gpt-6.3-astra", totalTokens: 1400, ttlSecs: 600, provider: "chatgpt", workspaceFp: "fp1", prompt: "bench prompt" });
    cacheColdMs = Math.round((performance.now() - t0) * 1000) / 1000;
    cacheWarmStats = await measureAsync(30, () => rustCore.call("cache_get", { cacheDir: tmpCache, key: k }));
  } finally {
    fs.rmSync(tmpCache, { recursive: true, force: true });
  }

  const scanT0 = performance.now();
  const scan = await rustCore.call("scan_workspace", { cwd: ROOT, maxFiles: 180, maxDepth: 4 });
  const scanMs = Math.round((performance.now() - scanT0) * 1000) / 1000;

  const report = {
    version: ping?.version || "10.4.0",
    platform: `${process.platform}-${process.arch}`,
    nodeVersion: process.version,
    engine,
    bm25Compression: {
      rawTokens: samplePack.rawTokens,
      packedTokens: samplePack.packedTokens,
      compressionPct: samplePack.compressionPct,
      dedupedChunks: samplePack.dedupedChunks,
      rustMs: rustPackStats,
      jsMs: jsPackStats,
    },
    ecoRouter: { rustMs: rustRouteStats, jsMs: jsRouteStats },
    sha256Cache: { putMs: cacheColdMs, warmGetMs: cacheWarmStats },
    workspaceScan: { files: scan.fileCount, symbols: scan.symbolsExtracted, scanMs },
    jsTokenSample: jsEstimateTokens("Teammates v10.4 Rust Eco-Engine", 1.0),
  };

  console.log(JSON.stringify(report, null, 2));
  rustCore.shutdown();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
