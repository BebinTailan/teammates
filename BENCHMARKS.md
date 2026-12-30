# Benchmarks & Observed Methodology

All efficiency numbers cited in the README come from **observed local runs** on a developer workstation rather than synthetic projections. Because token counts depend heavily on repository size, installed MCP servers/plugins, prompt-cache warmth, and model choice, your mileage will vary — this document explains exactly what was measured and how to reproduce it on your own setup.

---

## Environment

| Parameter | Observed Setup |
| :--- | :--- |
| **OS** | Windows 11 x64 |
| **Node.js** | `v24.19.0` |
| **Rust** | `rustc 1.100.0` (`--release`, `lto = true`, `strip = true`) |
| **Claude Code CLI** | `2.1.358` (VS Code extension native binary, `claude.ai` subscription) |
| **OpenAI Codex CLI** | `0.180.0-alpha.5.1` (VS Code extension native binary, ChatGPT subscription) |
| **Teammates** | `v10.3.0` (`rust-core` native sidecar enabled) |

---

## 1. CLI Isolation Token Overhead (Observed Single Runs)

Unisolated CLI invocations load user-configured MCP servers, plugins, slash commands, saved memories, and multi-turn coding system prompts on every call. In Teammates' isolated analysis mode (`allowReadTools: false`, `allowWrite: false`), context is packed once by `teammates-core` and CLI overhead is stripped via official flags.

| CLI | Baseline (Unisolated Swarm Turn) | Teammates v10.3 (Zero-MCP / Zero-Bloat) | Breakdown |
| :--- | ---: | ---: | :--- |
| **Claude Code** | `197,900` total tokens (`claude-sonnet`, default MCP/skills/system prompt) | **`4,480` total tokens** (`claude-haiku-5-5`, `--strict-mcp-config --disable-slash-commands --no-chrome --tools "" --system-prompt`) | `2` uncached input + `4,474` cache-creation + `4` output |
| **OpenAI Codex** | `145,100` total tokens (`gpt-6.3-astra`, multi-turn repo crawling) | **`11,715` total tokens** (`gpt-6.2-sol`, `--ephemeral --ignore-user-config --ignore-rules --no-read-memories --no-subagents --web-search disabled`) | **`2,494` new uncached input** + `9,216` prompt-cached + `5` output |

> [!NOTE]
> **Attribution**: These reductions come primarily from **CLI isolation flags** (skipping MCP/plugin/memory bloat and preventing redundant file-crawling turns) combined with **model routing** (`haiku` / `sol`) and **provider prompt-caching** — not from the Rust binary alone. Full multi-file coding tasks with `allowWrite: true` intentionally re-enable file tools and consume more tokens.

### Reproduce Locally

Run the included Node test suite and compare isolated vs default CLI usage on your machine:

```bash
# Verify Rust + Node.js parity and engine latency
npm test

# Measure Claude isolated overhead (uses your logged-in Claude CLI)
node -e "const { spawnSync } = require('child_process'); const r = spawnSync('claude', ['-p', '--output-format', 'json', '--no-session-persistence', '--model', 'haiku', '--effort', 'low', '--tools', '', '--strict-mcp-config', '--disable-slash-commands', '--no-chrome', '--system-prompt', 'Concise teammate.'], { input: 'Reply strictly OK.', encoding: 'utf8' }); console.log(JSON.parse(r.stdout).usage);"
```

---

## 2. Rust Eco-Engine (`teammates-core`) Characteristics

| Metric | Measured Value | Notes |
| :--- | ---: | :--- |
| **Release binary size** | **550 KB** (`550,912` bytes) | Windows x64, LTO + strip |
| **Third-party Rust crates** | **0** | Pure `std`-only Rust (JSON, SHA-256, BM25, SimHash, scanner, router) |
| **Stdio JSON-Lines IPC latency** | **0.05 – 0.62 ms** avg | Observed via `teammates_status` & `teammates_open` persistent sidecar |
| **Rust unit tests** | **13 / 13** (`~0.04–0.07s`) | `cargo test --manifest-path rust-core/Cargo.toml` |
| **Node/MCP integration tests** | **12 / 12** (`~4.6–10.2s`) | `node --test test/*.test.mjs` (includes live Git worktree lifecycle) |
| **JS fallback parity** | Automatic | Used transparently if `bin/teammates-core` is absent |
