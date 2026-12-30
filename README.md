<div align="center">

<img src="assets/banner.jpg" alt="Teammates — 3-AI Spatial Swarm Command Center" width="100%" />

<br />
<br />

<img src="assets/logo.svg" alt="Teammates Logo" width="72" height="72" />

# Teammates

### **Gemini, ChatGPT & Claude. One Live Coding Cockpit.**

Run AI coding agents in parallel inside Google Antigravity, review isolated Git diffs before applying, and slash CLI token overhead — **using your existing subscriptions with no API keys required**.

<p>
  <a href="https://github.com/BebinTailan/teammates/actions/workflows/ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/BebinTailan/teammates/ci.yml?branch=main&style=for-the-badge&label=CI" alt="CI Status" />
  </a>
  <a href="https://github.com/BebinTailan/teammates/tags">
    <img src="https://img.shields.io/badge/release-v11.1.1-0A84FF?style=for-the-badge" alt="Version 11.1.1" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-30D158?style=for-the-badge" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/Rust%20Core-550%20KB%20%C2%B7%200%20Crates-F97316?style=for-the-badge&labelColor=141418" alt="Rust Core 550 KB Zero Crates" />
  <img src="https://img.shields.io/badge/Tests-28%2F28%20Passing-30D158?style=for-the-badge&labelColor=141418" alt="28/28 Tests Passing" />
</p>

<p>
  <a href="#-observed-benchmarks">Benchmarks</a> ·
  <a href="#-quick-start">Quick Start</a> ·
  <a href="#-why-teammates">Why Teammates</a> ·
  <a href="#-live-spatial-cockpit">Cockpit</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-privacy--safety">Safety</a>
</p>

<br />

<img src="assets/cockpit-showcase.jpg" alt="Teammates v11 Spatial Cockpit — Rust Core, Claude-Lite ON, -97% Token Burn" width="96%" />

</div>

---

## ⚡ Observed Benchmarks

Unisolated AI coding CLIs reload user MCP servers, plugins, slash commands, global memories, and multi-turn system prompts on every single call. **Teammates v11** isolates analysis runs with official CLI flags, packs only high-signal context via its Rust BM25 + Git diff engine, and protects your 5-hour Claude quota with **Claude-Lite Guardian**.

| CLI Backend | Unisolated CLI Turn | Teammates v11 (Isolated) | Observed Reduction | What Drove It |
| :--- | ---: | ---: | ---: | :--- |
| **Claude Code CLI** | `197,900` total tokens | **`4,480` total tokens** | **−97.7%** | Zero-MCP/plugin isolation (`--strict-mcp-config`, `--disable-slash-commands`, `--tools ""`, compact `--system-prompt`) + `haiku` routing |
| **OpenAI Codex CLI** | `145,100` total tokens | **`11,715` total** (`2,494` new uncached) | **−98.3% new** | Zero-bloat flags (`--ephemeral`, `--ignore-user-config`, `--no-read-memories`, `--no-subagents`, `--web-search disabled`) + prompt caching |

| Rust Eco-Engine (`teammates-core`) | Measured Result |
| :--- | ---: |
| **Release binary size** | **550 KB** (LTO + stripped) |
| **Third-party Rust dependencies** | **0** (100% `std`-only Rust) |
| **Stdio JSON-Lines IPC latency** | **0.05 – 0.62 ms** avg |
| **Automated verification** | **28 / 28 tests** (13 Rust + 15 Node/MCP) · `npm run validate` · `npm run bench` · `npm run doctor` |
| **Platform resilience** | Automatic feature-parity JS fallback |

> [!NOTE]
> These are **observed single-machine measurements** (`claude 2.1.358`, `codex 0.180.0`, Windows 11 x64). Token savings stem primarily from CLI isolation flags, model routing, and provider prompt caching — not from the Rust binary alone. Full methodology, exact flags, and reproduction commands live in **[BENCHMARKS.md](BENCHMARKS.md)**.

---

## 🚀 Quick Start

> [!TIP]
> **Already using VS Code, Cursor, or Antigravity extensions for Codex or Claude Code?**
> Teammates **automatically discovers** the native `codex` and `claude` binaries bundled with your installed editor extensions (sorted by highest semantic version) — no extra `npm install -g` required!

### 1. Clone, Build & Install Locally

```bash
git clone https://github.com/BebinTailan/teammates.git
cd teammates

# Install UI bundler deps (once)
cd ui-src && npm install && cd ..

# Build the 550 KB Rust Eco-Engine + offline Cockpit UI
npm run build

# Install into ~/.gemini/config/plugins/teammates
npm run install:local
```

### 2. Connect Subscriptions *(if not already signed in)*

```bash
# Optional global install if you don't use the VS Code extensions
npm install -g @openai/codex @anthropic-ai/claude-code
codex login
claude auth login
```

### 3. Run Your First Eco-Swarm

Ask Antigravity directly — or type right into the **Bottom Quick-Composer** in the right side pane:

```text
@gpt-master analyze the current git diff for performance regressions.
@claude-lite-audit review the auth changes for security edge cases.
```

Or click **`⚖️ Débat Éco`** in the cockpit to get a single-pass `PRO / HYBRID / CON` consensus across all active AIs in ≤ 100 words per agent.

---

## ✨ Why Teammates?

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🤝 Multi-Lab Team, No API Keys</h3>
      Orchestrate <strong>Gemini</strong>, <strong>ChatGPT (Codex)</strong>, and <strong>Claude (Claude Code)</strong> side-by-side using the subscriptions you already pay for — API key env vars are stripped automatically so nothing bills per-token by accident.
    </td>
    <td width="50%" valign="top">
      <h3>🛡 Claude-Lite Guardian</h3>
      Protect your 5-hour Claude quota automatically: offloads routine work to ChatGPT & Gemini, enforces a <code>Haiku</code> / <code>Sonnet</code> ceiling, caps Claude share %, and blocks implicit wake-ups during failover or peer jury.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🌿 Isolated Parallel Git Worktrees</h3>
      When write mode is enabled, each coding worker operates in its own detached <code>git worktree</code>. Inspect inline file diffs right in the side pane and click <strong>✓ Appliquer</strong> or <strong>✕ Rejeter</strong> cleanly.
    </td>
    <td width="50%" valign="top">
      <h3>✋ Approval Gate + 1-Click Auto Mode</h3>
      Switch instantly between <strong>⚡ Auto</strong> and <strong>✋ Validation</strong>. In Validation mode, Teammates pauses before invoking any external CLI — showing planned agents, estimated tokens, and a steering input at <strong>0 tokens spent</strong>.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🦀 550 KB Zero-Dep Rust Eco-Engine</h3>
      Persistent stdio sidecar powering Unicode token calibration, <strong>BM25 + Git Diff Priority context packing</strong>, <strong>SHA-256 disk cache + Singleflight coalescing</strong>, <code>.gitignore</code>-aware symbol scanning, and <strong>64-bit SimHash</strong> polarity-guarded advisory matching.
    </td>
    <td width="50%" valign="top">
      <h3>⚖️ Eco Debate & Local 1B–7B Helper</h3>
      Run structured <strong>single-pass debates</strong> (≤ 100 words JSON per AI, zero extra synthesis call) and optionally connect a lightweight <strong>LM Studio / Ollama</strong> model (<code>127.0.0.1</code>) for zero-quota live summaries and rollups.
    </td>
  </tr>
</table>

---

## 🎛️ Live Spatial Cockpit

Every conversation gets its own isolated side-pane cockpit (`aux_pane`), cleanly scoped by `session_id`:

| Tab | What You Get |
| :--- | :--- |
| **Swarm** | Clean color-only 3-AI Constellation & Honeycomb Hive, pulsing blue thinking halos + live stopwatches (`12s`), **Live Action Summaries** feed, **Session Token Telemetry Bar** (new vs prompt-cached vs saved), inline **Approval Gate** & **Worktree Diff** cards, **Eco Debate** consensus board, `⌘K` Command Palette, and **Bottom Quick-Composer** with `@handle` autocomplete + 0-token pre-flight cost chip. |
| **Économie** | Transparent 5-source token-savings breakdown (`Zero-MCP Isolation`, `BM25`, `Prompt-Cache`, `SHA-256 Cache`, `Claude-Lite`), **Claude-Lite Guardian** sliders, **300-minute rolling 5h local quota sparklines** with exact recovery countdown (`+X u in Y min`), and live auto-learned **3×6 Competence Matrix Heatmap**. |
| **Configuration** | Multi-project profiles, 4 orchestration strategies, per-cluster Master/Worker model pickers, CLI auto-discovery status & live ping, **Shared Project Memory (ADR)** editor, **Local Small-LLM Helper** detector, Git Worktree toggle, and file permission levels. |
| **Traces** | Append-only zero-scroll-jump technical journal with cluster filters, real-time search, **Session Switcher**, safe Markdown rendering, and 1-click **Markdown / JSON Export**. |

---

## 🧭 Architecture

```mermaid
flowchart TD
    H[Antigravity Host · Gemini] <-->|MCP JSON-RPC · session_id scoped| S[Modular Node.js MCP Server]
    S <--> UI[4-Tab Spatial Cockpit · Single-File Offline HTML]
    S <-->|Stdio JSON-Lines · <1ms| R[Rust Core · teammates-core · 550 KB · 0 Crates]

    subgraph RustEngine ["Rust Eco-Engine (with Transparent JS Parity Fallback)"]
        R1[BM25 + Git Diff Priority Packer]
        R2[SHA-256 Cache + Polarity-Guarded SimHash]
        R3[Repo Symbol Scanner + Eco-Router]
    end
    R --- RustEngine

    S -->|Zero-Bloat Isolation + JSONL Stream| C1[OpenAI Codex CLI · ChatGPT]
    S -->|Zero-MCP Isolation + Stream-JSON| C2[Claude Code CLI · Claude-Lite]
    S -.->|Optional 0-Quota · 127.0.0.1| L[Local 1B-7B Helper · LM Studio / Ollama]

    C1 & C2 -->|Optional Parallel Write Mode| W[Detached Git Worktrees]
    W --> D[Inline Diff Review · Apply / Reject]
```

---

## 🔒 Privacy & Safety

Teammates is engineered with explicit, verifiable execution boundaries (full details in **[SECURITY.md](SECURITY.md)**):

- **No workspace binary hijacking**: CLI discovery never executes binaries located inside cloned project folders.
- **Loopback-only Local LLM**: Local model endpoints are strictly restricted to `127.0.0.1` / `localhost`.
- **Secret redaction**: Live streaming previews and Markdown exports mask common key/token patterns (`sk-*`, `ghp_*`, `AIza*`, `AKIA*`, `Bearer *`).
- **Clear scope of Git worktrees**: Worktrees isolate **file edits** between concurrent workers; they do not replace OS process sandboxing, and merge conflicts can still surface cleanly at Apply time.
- **Hardened lifecycle hooks**: The `Stop` hook only triggers 0-token failover on explicit provider quota exhaustion (`429`, `RESOURCE_EXHAUSTED`, `rate_limit`, `insufficient_quota`) with a 1-hop dedup lock.

---

## 📚 Technical Reference

<details>
<summary><strong>MCP Tools Exposed by <code>teammates_teammates</code></strong></summary>

| Tool | Purpose |
| :--- | :--- |
| `teammates_open` | Open or focus the right-pane Spatial Cockpit (`swarm`, `eco`, `config`, `traces`) scoped to `session_id` |
| `teammates_swarm_run` | Execute an eco-optimized `auto`, `swarm`, `normal`, `direct`, or `debate` mission with live streaming |
| `teammates_eco_control` | Toggle Claude-Lite, run 0-token `estimate_mission` pre-flight, approve/reject gates, apply/discard Git worktrees, probe local LLMs, clear cache, or export Markdown/JSON |
| `teammates_agent_control` | Spawn default masters, add/remove workers, override per-agent model/effort, or send direct inter-agent messages |
| `teammates_project_config` | Manage per-project profiles, strategies, ADR memory items, competence matrix, and quota cooldowns |
| `teammates_swarm_state` | Read-only poll of live session graph, streaming previews, quota sparklines, and savings ledger |
| `teammates_status` / `teammates_ping` | Inspect auto-discovered CLI paths, login status, Rust latency, and run lightweight connectivity pings |
| `teammates_ask` / `teammates_panel` | Direct single-agent query with failover or legacy panel orchestration |
| `teammates_setup_cli` | One-click terminal onboarding for `codex login` and `claude auth login` |

</details>

<details>
<summary><strong>Slash Commands & Subagents</strong></summary>

| Trigger | Behavior |
| :--- | :--- |
| `/chatgpt` | Run a direct 1-on-1 session on your connected **ChatGPT** subscription (supports effort `low`/`medium`/`high` & any model ID) |
| `/claude` | Run a direct 1-on-1 session on your connected **Claude** subscription |
| `/teammates` | Launch the full multi-lab Eco-Swarm side-by-side in the right pane |

</details>

<details>
<summary><strong>Repository Structure & Development Commands</strong></summary>

```text
teammates/
├── rust-core/            # Zero-dependency Rust Eco-Engine (13 unit tests)
├── server/               # 11 modular ES MCP server modules (streaming, worktrees, journal, playbooks, eco-router)
├── ui-src/               # Spatial Cockpit source & single-file esbuild bundler -> ui/app.html
├── scripts/              # Lifecycle hooks, Marketplace validator, Rust builder, Doctor & Benchmarks
├── test/                 # Node.js / MCP / Rust-parity / Worktree / Playbooks test suite (15 Node + 13 Rust tests)
├── .github/workflows/    # Cross-platform CI (Windows, macOS, Linux) + automated tag binary releases
├── BENCHMARKS.md         # Observed methodology & local reproduction steps
├── SECURITY.md           # Threat model, isolation boundaries & responsible disclosure
└── CONTRIBUTING.md       # Local build workflow & PR guidelines
```

```bash
npm run validate      # Strict Antigravity Marketplace validator + Node-only MCP smoke test
npm run build         # Compile optional Rust release binary (bin/teammates-core) + bundle ui/app.html
npm test              # Run all 13 Rust unit tests + 15 Node/MCP integration tests
npm run doctor        # Zero-token toolchain, SHA-256 provenance & Playbooks diagnostic
npm run bench         # Reproducible zero-token BM25 / Eco-Router / Cache micro-benchmarks
npm run install:local # Install/update locally in ~/.gemini/config/plugins/teammates
```

</details>

---

## 🤝 Contributing, Privacy & Non-Affiliation

- **Zero-Cargo Out of the Box**: Only **Node.js ≥ 20** is required to run the plugin (zero `npm install`, zero Rust/Cargo needed — the pre-bundled `ui/app.html` and feature-parity JS Eco-Engine start immediately).
- **Privacy & Security**: See **[PRIVACY.md](PRIVACY.md)** (exact local storage under `${PLUGIN_DATA}` and provider data-flow disclosures), **[SECURITY.md](SECURITY.md)**, and **[docs/MARKETPLACE_SUBMISSION.md](docs/MARKETPLACE_SUBMISSION.md)**.
- **Open Source**: MIT License — see **[CONTRIBUTING.md](CONTRIBUTING.md)** and **[CHANGELOG.md](CHANGELOG.md)**.
- **Trademark Notice**: Teammates is an independent open-source plugin and is not affiliated with, endorsed by, or sponsored by Google, OpenAI, or Anthropic.

<div align="center">

**If Teammates helped you ship faster while protecting your AI quotas, consider giving it a ⭐ on GitHub!**

</div>
