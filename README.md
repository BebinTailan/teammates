<div align="center">

<img src="assets/banner.jpg" alt="Teammates — 3-AI Spatial Swarm Command Center" width="100%" />

<br />
<br />

<img src="assets/logo.svg" alt="Teammates Logo" width="76" height="76" />

# Teammates v10

### **Rust-Accelerated 3-AI Spatial Swarm & Eco-Engine for Google Antigravity**

**Orchestrate Gemini, ChatGPT (`codex`), and Claude (`claude`) side-by-side in one live workspace — using your existing AI subscriptions with `$0` API keys, Rust BM25 context compression, SHA-256 response caching, and Claude-Lite quota protection.**

<p>
  <a href="https://github.com/BebinTailan/teammates/releases/latest">
    <img src="https://img.shields.io/badge/version-10.0.0-5E8BFF?style=for-the-badge" alt="Version 10.0.0" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-22C55E?style=for-the-badge" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/Core-Rust%20Zero--Dep-F97316?style=for-the-badge&labelColor=18181B" alt="Rust Zero-Dep Core" />
  <img src="https://img.shields.io/badge/API%20Keys-%240%20Required-ECECF1?style=for-the-badge&labelColor=18181B" alt="$0 API Keys" />
</p>

</div>

---

## ⚡ Quick Start

Already paying for **ChatGPT Plus/Pro** or **Claude Pro/Max/Team**? Teammates auto-detects both globally installed CLIs **and** native binaries already bundled with your VS Code / Cursor / Antigravity extensions!

```bash
# Option A: Install globally (if you don't already have the VS Code extensions)
npm install -g @openai/codex @anthropic-ai/claude-code
codex login
claude auth login

# Build Rust Eco-Engine + UI and install locally into Antigravity
npm run build
npm run install:local
```

> **Zero-friction fallback**: Even without Rust installed, Teammates transparently falls back to a feature-parity JavaScript Eco-Engine.

---

## ✨ What's New in v10.0.0

| Capability | v9.1.0 | **v10.0.0 Eco-Engine** |
| :--- | :--- | :--- |
| **Native Acceleration** | Pure JS monolith (4,267 LOC) | **Zero-dep Rust sidecar (`teammates-core`, ~528 KB)** + modular ES server |
| **Claude Quota Protection** | Basic pressure heuristic | **🛡 Claude-Lite Guardian**: tier cap (`Haiku`/`Sonnet`), max share %, blocks implicit failover/jury wakes |
| **Context Efficiency** | Raw concatenation | **BM25 Relevance × Novelty Packer** + paragraph dedup + deterministic prompt-cache ordering |
| **Response Caching** | None | **SHA-256 Content-Addressed Disk Cache** (TTL + LRU + git fingerprint) + **Singleflight coalescing** |
| **5h Quota Tracking** | Truncated 120-event array | **300 1-minute sliding buckets** + pre-call atomic reservations & EMA token calibration |
| **Cockpit UI** | 3 tabs | **4-tab Apple Spatial Cockpit** (`Swarm`, `Économie`, `Configuration`, `Traces`) + `⌘K` Mission Palette, ADR Memory Editor, Competence Heatmap, Markdown/JSON Export |
| **Binary Discovery** | PATH / npm only | **Auto-discovers VS Code / Cursor / Antigravity extension binaries** (semver-sorted, workspace-safe) |
| **DevOps & Reliability** | No tests / no CI | **Rust `cargo test` + Node.js MCP integration tests + multi-OS GitHub Actions CI/CD** |

---

## 🧭 Architecture

```mermaid
flowchart LR
    U[Developer in Antigravity] --> H[Host Agent · Gemini]
    H <-->|MCP · session_id scoped| S[Modular Node.js MCP Server]
    S <-->|Stdio JSON-Lines · <1ms| R[Rust Core · teammates-core]

    subgraph RustEngine ["Rust Zero-Dep Eco-Engine (with JS Parity Fallback)"]
        R1[BM25 Context Budget Packer]
        R2[SHA-256 Disk Cache + Repo Scanner]
        R3[Claude-Lite Eco-Router]
    end
    R --- RustEngine

    subgraph Cockpit ["Right Side Pane (aux_pane)"]
        UI[4-Tab Spatial Cockpit · Swarm · Économie · Config · Traces]
    end
    S <--> UI

    subgraph Workers ["Elastic 0..N Subscription Workers ($0 API Keys)"]
        C1[OpenAI Codex CLI · ChatGPT]
        C2[Claude Code CLI · Claude-Lite Guarded]
        C3[Gemini Specialists · Host]
    end
    S --> C1
    S --> C2
    S --> C3
```

---

## 🧪 Development & Verification

```bash
# Run both Rust unit tests and Node.js / MCP integration tests
npm test

# Build optimized Rust release binary + single-file UI bundle
npm run build

# Install / update locally in ~/.gemini/config/plugins/teammates
npm run install:local
```

## 📄 License

Distributed under the **MIT License**. See [LICENSE](LICENSE) for details.
