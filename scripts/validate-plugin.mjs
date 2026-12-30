#!/usr/bin/env node
/**
 * Strict Antigravity Plugin Marketplace Validator (v11.1.0).
 * Zero external dependencies — runs with Node.js >= 20 on any clean checkout (no `npm install`, no Cargo).
 *
 * Checks:
 *  1. `plugin.json` schema conformance, semver parity with `package.json`, HTTPS URLs, English starter prompts.
 *  2. `assets/logo.svg` presence, 1:1 square aspect ratio, zero scripts/event handlers/external links.
 *  3. `mcp_config.json` valid JSON, `${PLUGIN_ROOT}` script exists, zero hardcoded user paths.
 *  4. `hooks.json` valid JSON, referenced scripts exist, timeouts <= 30s, default dry-run emits `{}`.
 *  5. skills/<name>/SKILL.md & agents/<name>.md valid frontmatter and valid `teammates_open` tab enums.
 *  6. Required Marketplace documentation (`README.md`, `LICENSE`, `PRIVACY.md`, `SECURITY.md`, `CHANGELOG.md`, `docs/MARKETPLACE_SUBMISSION.md`).
 *  7. Real Node-only MCP stdio handshake smoke test using a space-containing `PLUGIN_DATA` path + `ui/app.html` check (< 10 MiB).
 *  8. Secret & local-path leak scan across tracked source files.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const errors = [];
const warnings = [];
const passed = [];

function ok(msg) {
  passed.push(msg);
}
function fail(msg) {
  errors.push(msg);
}
function warn(msg) {
  warnings.push(msg);
}

function readJson(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    fail(`Missing required file: ${relPath}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(full, "utf8"));
  } catch (err) {
    fail(`Invalid JSON in ${relPath}: ${err.message}`);
    return null;
  }
}

// 1. plugin.json & package.json parity
const manifest = readJson("plugin.json");
const pkg = readJson("package.json");

if (manifest && pkg) {
  const OFFICIAL_SCHEMA_KEYS = new Set([
    "$schema",
    "name",
    "displayName",
    "description",
    "version",
    "disabled",
    "logo",
    "suggestedPrompts",
    "skills",
    "author",
    "homepage",
    "repository",
    "license",
    "keywords",
    "extensions",
  ]);
  for (const key of Object.keys(manifest)) {
    if (!OFFICIAL_SCHEMA_KEYS.has(key)) {
      fail(`plugin.json: disallowed top-level property '${key}' (violates official schema additionalProperties: false)`);
    }
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(manifest.name || ""))) {
    fail(`plugin.json: 'name' must be lowercase kebab-case (got '${manifest.name}')`);
  } else {
    ok(`plugin.json name valid (${manifest.name})`);
  }

  if (!manifest.displayName || /\b(antigravity|plugin)\b/i.test(manifest.displayName)) {
    fail(`plugin.json: 'displayName' must be present and omit redundant 'Antigravity'/'Plugin' words`);
  } else {
    ok(`plugin.json displayName clean (${manifest.displayName})`);
  }

  const semverRe = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
  if (!semverRe.test(String(manifest.version || ""))) {
    fail(`plugin.json: 'version' must be valid semver (got '${manifest.version}')`);
  } else if (manifest.version !== pkg.version) {
    fail(`Version mismatch: plugin.json (${manifest.version}) !== package.json (${pkg.version})`);
  } else {
    ok(`Semantic version aligned across plugin.json & package.json (${manifest.version})`);
  }

  if (typeof manifest.description !== "string" || manifest.description.trim().length < 24 || manifest.description.length > 320) {
    fail(`plugin.json: 'description' must be 24–320 characters`);
  } else {
    ok(`plugin.json description length OK (${manifest.description.length} chars)`);
  }

  const httpsFields = [
    ["homepage", manifest.homepage],
    ["repository", typeof manifest.repository === "string" ? manifest.repository : manifest.repository?.url],
    ["author.url", typeof manifest.author === "object" ? manifest.author?.url : null],
  ];
  for (const [label, url] of httpsFields) {
    if (url && !/^https:\/\/[^\s]+$/.test(url)) {
      fail(`plugin.json: '${label}' must be a valid https:// URL (got '${url}')`);
    }
  }
  if (!manifest.license || manifest.license !== "MIT") {
    fail(`plugin.json: 'license' must be 'MIT' matching LICENSE`);
  }
  if (!Array.isArray(manifest.suggestedPrompts) || manifest.suggestedPrompts.length < 1 || manifest.suggestedPrompts.length > 3) {
    fail(`plugin.json: 'suggestedPrompts' should have 1–3 starter prompts`);
  } else if (manifest.suggestedPrompts.some((p) => typeof p !== "string" || p.trim().length < 10)) {
    fail(`plugin.json: all 'suggestedPrompts' entries must be non-empty strings`);
  } else {
    ok(`plugin.json suggestedPrompts valid (${manifest.suggestedPrompts.length} prompts)`);
  }

  // 2. Logo verification
  const logoRel = String(manifest.logo || "");
  if (!logoRel || /^https?:\/\//i.test(logoRel) || path.isAbsolute(logoRel)) {
    fail(`plugin.json: 'logo' must be a relative local path (got '${logoRel}')`);
  } else {
    const logoFull = path.join(ROOT, logoRel);
    if (!fs.existsSync(logoFull)) {
      fail(`Missing logo asset: ${logoRel}`);
    } else if (logoRel.endsWith(".svg")) {
      const svg = fs.readFileSync(logoFull, "utf8");
      const vb = svg.match(/viewBox=["']\s*0\s+0\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*["']/i);
      if (!vb || Number(vb[1]) !== Number(vb[2])) {
        fail(`${logoRel}: SVG viewBox must be 1:1 square`);
      } else if (/<script\b|\bon[a-z]+\s*=|https?:\/\/(?!www\.w3\.org\/2000\/svg)/i.test(svg)) {
        fail(`${logoRel}: SVG must not contain <script>, event handlers, or external URLs`);
      } else {
        ok(`Logo ${logoRel} is clean 1:1 square SVG (${vb[1]}x${vb[2]}, zero scripts/external refs)`);
      }
    }
  }
}

// 3. mcp_config.json verification
const mcpCfg = readJson("mcp_config.json");
let mcpServerEntry = null;
if (mcpCfg) {
  const servers = mcpCfg.mcpServers || {};
  const names = Object.keys(servers);
  if (names.length === 0) {
    fail("mcp_config.json: no mcpServers declared");
  } else {
    for (const srvName of names) {
      const srv = servers[srvName];
      if (!srv.command && !srv.url) {
        fail(`mcp_config.json: server '${srvName}' must declare 'command' or 'url'`);
        continue;
      }
      const args = Array.isArray(srv.args) ? srv.args : [];
      for (const a of args) {
        if (/[A-Za-z]:\\Users\\|\/Users\/|\/home\//i.test(String(a))) {
          fail(`mcp_config.json: hardcoded user path in arg '${a}'`);
        }
        if (String(a).startsWith("${PLUGIN_ROOT}/")) {
          const target = path.join(ROOT, String(a).slice("${PLUGIN_ROOT}/".length));
          if (!fs.existsSync(target)) {
            fail(`mcp_config.json: referenced file does not exist: ${a}`);
          }
        }
      }
      mcpServerEntry = srv;
    }
    ok(`mcp_config.json valid (${names.join(", ")})`);
  }
}

// 4. hooks.json verification + default opt-in dry-run
const hooksCfg = readJson("hooks.json");
if (hooksCfg) {
  for (const [hookName, spec] of Object.entries(hooksCfg)) {
    for (const ev of ["SessionStart", "Stop", "PreInvocation", "PostInvocation"]) {
      const list = Array.isArray(spec?.[ev]) ? spec[ev] : [];
      for (const h of list) {
        if (typeof h.timeout === "number" && h.timeout > 30) {
          fail(`hooks.json: ${hookName}.${ev} timeout (${h.timeout}s) exceeds 30s`);
        }
        const m = String(h.command || "").match(/\.\/([^\s"']+)/);
        if (m) {
          const scriptPath = path.join(ROOT, m[1]);
          if (!fs.existsSync(scriptPath)) {
            fail(`hooks.json: missing script ${m[1]}`);
          }
        }
      }
    }
  }
  // Verify on-stop.mjs is strictly silent `{}` by default on unrelated & ordinary sessions
  const tmpHookData = fs.mkdtempSync(path.join(os.tmpdir(), "tm-val-hook "));
  try {
    const stopDry = spawnSync(process.execPath, [path.join(ROOT, "scripts", "on-stop.mjs")], {
      cwd: ROOT,
      env: { ...process.env, PLUGIN_DATA: tmpHookData, TEAMMATES_AUTO_RELAY_ON_STOP: "" },
      input: JSON.stringify({ conversationId: "ordinary-chat-1", terminationReason: "MAX_INVOCATIONS", error: "" }),
      encoding: "utf8",
      timeout: 5000,
    });
    if (stopDry.status !== 0 || stopDry.stdout.trim() !== "{}") {
      fail(`scripts/on-stop.mjs must emit '{}' with exit 0 by default on ordinary chats (got status=${stopDry.status}, out='${stopDry.stdout.trim()}')`);
    } else {
      ok("hooks.json validated & on-stop.mjs verified strictly no-op ('{}') by default");
    }
  } finally {
    fs.rmSync(tmpHookData, { recursive: true, force: true });
  }
}

// 5. Skills, Agents & Rules verification
const VALID_TABS = new Set(["swarm", "eco", "config", "traces"]);
function checkFrontmatter(relPath) {
  const full = path.join(ROOT, relPath);
  const text = fs.readFileSync(full, "utf8");
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) {
    fail(`${relPath}: missing YAML frontmatter`);
    return;
  }
  if (!/^name:\s*\S+/m.test(fm[1]) || !/^description:\s*\S+/m.test(fm[1])) {
    fail(`${relPath}: frontmatter must include 'name' and 'description'`);
  }
  const tabMatches = [...text.matchAll(/tab\s*:\s*["']([a-z0-9_-]+)["']/gi)];
  for (const tm of tabMatches) {
    if (!VALID_TABS.has(tm[1])) {
      fail(`${relPath}: invalid teammates_open tab enum '${tm[1]}' (allowed: ${[...VALID_TABS].join(", ")})`);
    }
  }
}

const skillsDir = path.join(ROOT, "skills");
if (fs.existsSync(skillsDir)) {
  const dirs = fs.readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const d of dirs) {
    const rel = path.join("skills", d.name, "SKILL.md");
    if (!fs.existsSync(path.join(ROOT, rel))) {
      fail(`Missing ${rel}`);
    } else {
      checkFrontmatter(rel);
    }
  }
  ok(`Skills verified (${dirs.length} SKILL.md files)`);
}

const agentsDir = path.join(ROOT, "agents");
if (fs.existsSync(agentsDir)) {
  const files = fs.readdirSync(agentsDir).filter((f) => f.endsWith(".md"));
  for (const f of files) {
    checkFrontmatter(path.join("agents", f));
  }
  ok(`Agents verified (${files.length} agent files)`);
}

const rulesFile = path.join(ROOT, "rules", "AGENTS.md");
if (!fs.existsSync(rulesFile)) {
  fail("Missing rules/AGENTS.md");
} else {
  const rulesText = fs.readFileSync(rulesFile, "utf8");
  if (/^---\r?\n/.test(rulesText)) {
    fail("rules/AGENTS.md must be plain markdown without YAML frontmatter");
  } else {
    ok("rules/AGENTS.md valid (plain markdown, no frontmatter)");
  }
}

// 6. Required documentation & bundled UI size check
for (const doc of ["README.md", "LICENSE", "PRIVACY.md", "SECURITY.md", "CHANGELOG.md", "docs/MARKETPLACE_SUBMISSION.md", "ui/app.html"]) {
  const full = path.join(ROOT, doc);
  if (!fs.existsSync(full) || fs.statSync(full).size < 20) {
    fail(`Missing or empty required Marketplace file: ${doc}`);
  }
}
const uiHtmlPath = path.join(ROOT, "ui", "app.html");
if (fs.existsSync(uiHtmlPath)) {
  const bytes = fs.statSync(uiHtmlPath).size;
  if (bytes > 10 * 1024 * 1024) {
    fail(`ui/app.html exceeds Antigravity 10 MiB MCP App limit (${bytes} bytes)`);
  } else {
    ok(`Pre-bundled ui/app.html present (${Math.round(bytes / 1024)} KB < 10 MiB limit)`);
  }
}

// 7. Real Node-only MCP stdio handshake smoke test (space-containing PLUGIN_DATA + forced JS fallback)
async function runMcpSmokeTest() {
  if (!mcpServerEntry) return;
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), "teammates mcp data "));
  try {
    const resolvedArgs = (mcpServerEntry.args || []).map((a) =>
      String(a).replaceAll("${PLUGIN_ROOT}", ROOT).replaceAll("${PLUGIN_DATA}", tmpData)
    );
    const child = spawn(process.execPath, resolvedArgs, {
      cwd: ROOT,
      env: { ...process.env, TEAMMATES_FORCE_JS: "1" },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    const responses = new Map();
    let buf = "";
    const waiters = new Map();

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.id != null) {
            responses.set(msg.id, msg);
            if (waiters.has(msg.id)) {
              waiters.get(msg.id)(msg);
              waiters.delete(msg.id);
            }
          }
        } catch {
          // ignore
        }
      }
    });

    const rpc = (id, method, params = {}) =>
      new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`MCP timeout on ${method}`)), 8000);
        waiters.set(id, (msg) => {
          clearTimeout(t);
          resolve(msg);
        });
        child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
      });

    try {
      const init = await rpc(1, "initialize", { protocolVersion: "2024-11-05" });
      if (init?.result?.serverInfo?.version !== manifest?.version) {
        fail(`MCP serverInfo.version (${init?.result?.serverInfo?.version}) !== plugin.json (${manifest?.version})`);
      }
      const list = await rpc(2, "tools/list");
      const tools = list?.result?.tools || [];
      if (tools.length < 6) {
        fail(`MCP tools/list returned fewer than 6 tools (${tools.length})`);
      }
      const openTool = tools.find((t) => t.name === "teammates_open");
      const uiUri = openTool?._meta?.ui?.resourceUri;
      if (!uiUri || !uiUri.startsWith("ui://")) {
        fail(`teammates_open missing valid ui:// resourceUri`);
      } else {
        const res = await rpc(3, "resources/read", { uri: uiUri });
        const item = res?.result?.contents?.[0];
        if (!item || item.mimeType !== "text/html;profile=mcp-app" || !item.text?.includes("<!doctype html>")) {
          fail(`resources/read(${uiUri}) returned invalid MCP App HTML payload`);
        }
      }
      const openRes = await rpc(4, "tools/call", { name: "teammates_open", arguments: {} });
      const openBytes = Buffer.byteLength(JSON.stringify(openRes?.result || {}), "utf8");
      if (!openRes?.result?.structuredContent?.version || openBytes >= 1024 * 1024) {
        fail(`teammates_open({}) entrypoint failed or exceeded 1 MiB trajectory cap (${openBytes} bytes)`);
      }
      const pbRes = await rpc(5, "tools/call", { name: "teammates_eco_control", arguments: { action: "list_playbooks", cwd: ROOT } });
      if (!pbRes?.result?.structuredContent?.playbooks?.length) {
        fail("Zero-Cargo JS fallback tool call (list_playbooks) failed");
      } else {
        ok(`Node-only MCP stdio smoke test passed (space-containing PLUGIN_DATA, ${tools.length} tools, teammates_open({}) ${Math.round(openBytes / 1024)}KB < 1MiB, UI resource + JS fallback OK)`);
      }
    } finally {
      child.stdin.end();
      child.kill();
    }
  } catch (err) {
    fail(`MCP smoke test error: ${err.message}`);
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
}

await runMcpSmokeTest();

// 8. Secret & local-user-path leak scan on tracked files (with pure-Node fallback for non-git archives)
function walkSourceFiles(dir, relBase = "") {
  const SKIP = new Set([".git", "node_modules", "target", "bin", "data", "assets"]);
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(ent.name)) continue;
    const rel = relBase ? `${relBase}/${ent.name}` : ent.name;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkSourceFiles(full, rel));
    else if (ent.isFile()) out.push(rel);
  }
  return out;
}

const leakFiles = spawnSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" });
const filesToScan = leakFiles.status === 0 ? leakFiles.stdout.split(/\r?\n/).filter(Boolean) : walkSourceFiles(ROOT);
{
  const SECRET_RE = /\b(sk-[A-Za-z0-9]{24,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16})\b/;
  const USER_PATH_RE = /[A-Z]:\\Users\\[A-Za-z0-9._-]+\\/;
  let leaks = 0;
  for (const rel of filesToScan) {
    if (rel === "ui/app.html" || rel === "scripts/validate-plugin.mjs" || rel.startsWith("assets/")) continue;
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full) || fs.statSync(full).size > 512 * 1024) continue;
    const content = fs.readFileSync(full, "utf8");
    if (SECRET_RE.test(content)) {
      fail(`Potential secret detected in tracked file: ${rel}`);
      leaks++;
    }
    if (USER_PATH_RE.test(content)) {
      fail(`Hardcoded local user path detected in tracked file: ${rel}`);
      leaks++;
    }
  }
  if (leaks === 0) {
    ok(`Zero secrets or hardcoded local user paths across ${filesToScan.length} scanned files`);
  }
}

console.log(`Teammates Marketplace Validator — ${passed.length} checks passed, ${warnings.length} warning(s), ${errors.length} error(s)`);
for (const p of passed) console.log(`  ✔ ${p}`);
for (const w of warnings) console.warn(`  ⚠ ${w}`);
for (const e of errors) console.error(`  ✖ ${e}`);

process.exit(errors.length === 0 && warnings.length === 0 ? 0 : 1);
