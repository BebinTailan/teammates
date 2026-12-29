<div align="center">

<img src="assets/banner.jpg" alt="Teammates — 3-AI Spatial Swarm Command Center" width="100%" />

<br />
<br />

<img src="assets/logo.svg" alt="Teammates Logo" width="76" height="76" />

# Teammates

### **Spatial 3-AI Swarm Command Center for Google Antigravity**

**Orchestrate Gemini, ChatGPT (`@openai/codex`), and Claude (`@anthropic-ai/claude-code`) side-by-side in one live workspace — using your existing AI subscriptions with `$0` API keys.**

<p>
  <a href="https://github.com/BebinTailan/teammates/releases/latest">
    <img src="https://img.shields.io/badge/version-9.1.0-5E8BFF?style=for-the-badge" alt="Version 9.1.0" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-22C55E?style=for-the-badge" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/API%20Keys-%240%20Required-ECECF1?style=for-the-badge&labelColor=18181B" alt="$0 API Keys" />
  <img src="https://img.shields.io/badge/Providers-Gemini%20%C2%B7%20ChatGPT%20%C2%B7%20Claude-D97757?style=for-the-badge&labelColor=18181B" alt="Gemini ChatGPT Claude" />
</p>

<p>
  <a href="#-quick-start-30-seconds">Quick Start</a> ·
  <a href="#-why-teammates">Why Teammates</a> ·
  <a href="#-core-capabilities">Features</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-slash-commands--models">Commands & Models</a>
</p>

</div>

---

## ⚡ Quick Start (30 Seconds)

Already paying for **ChatGPT Plus/Pro** or **Claude Pro/Max**? Stop paying twice for API tokens.

```bash
# 1. Install the official subscription CLIs (once) and sign in
npm install -g @openai/codex @anthropic-ai/claude-code
codex login
claude auth login

# 2. Install Teammates in Antigravity
agy plugin install https://github.com/BebinTailan/teammates
```

> **Tip:** You can also skip step 1's login commands and click **Connect ChatGPT** / **Connect Claude** directly inside the Teammates side panel after installing.

Then just ask Antigravity:
- *"Open the Teammates Swarm workspace on the right"*
- *"/claude review this architecture with Opus"*
- *"/chatgpt benchmark and optimize this module with o3"*
- *"Launch a balanced Swarm (`3 Claude + 2 GPT + 1 Gemini`) on this feature"*

---

## 🔥 Why Teammates?

Most multi-agent frameworks force you to manage separate API keys, pay unpredictable per-token bills, and read walls of terminal logs. **Teammates** turns the subscriptions you already pay for into a real-time, spatial 3-AI engineering team inside Antigravity.

| Capability | Typical Multi-Agent Frameworks | **Teammates** |
| :--- | :--- | :--- |
| **API Billing** | Pay-per-token API keys (`$$$`) | **`$0` API keys** — runs directly on your ChatGPT & Claude subscriptions |
| **Workspace UI** | Static CLI stdout logs | **Live Spatial Command Center** (`aux_pane`) with Graph & Honeycomb Hive views |
| **Team Sizing** | Hardcoded static agents | **Elastic `0..N` Roster** per conversation (`5 Claude + 4 GPT + 1 Gemini`, etc.) |
| **Quality Control** | Single-pass raw output | **Cross-Swarm Peer Jury (`/10`)** + V2 Auto-Adaptation across labs |
| **Quota Protection** | Crashes when rate-limited | **5h Quota Load-Balancing** + **0-Token Detached Failover** via `Stop` hook |
| **Conversation Hygiene** | Shared global state pollution | **Strictly Per-Discussion Scoped** (`session_id`) — `0` members on clean chats |

---

## ✨ Core Capabilities

### 1. Spatial 3-AI Swarm Command Center
Watch your agents collaborate side-by-side in Antigravity's right pane (`aux_pane`) with real-time **procedural Graph & Honeycomb Hive** geometry, `#seq` message boards, and live CLI token telemetry.

### 2. Dynamic `0..N` Elastic Team Ratios
Deploy the exact specialist team a task demands — no wasted tokens on simple chats (`0` members on clean discussions), and instant scaling for deep engineering tasks:
- **Architecture & Security Audit**: `3 Claude Opus + 2 GPT o3 + 1 Gemini`
- **Rapid Parallel Refactor**: `4 GPT Codex + 2 Claude Sonnet`
- **1-on-1 Direct Model Mode**: Talk directly to ChatGPT or Claude inside the side panel using **`0` host tokens**.

### 3. Cross-Swarm Peer Jury & Auto-Adaptation
Models from different labs don't just answer in silos — they **critique, score (`/10`), and refine** each other's work before synthesizing the final output, eliminating blind spots and single-model bias.

### 4. 5h Quota Load-Balancing & 0-Token Auto-Failover
Teammates tracks real subscription CLI usage and balances load across your connected accounts. A native lifecycle `Stop` hook automatically resumes interrupted turns and triggers a lease-protected detached relay (`runs/<session_id>.lock`) when your host model hits quota limits.

---

## 🧭 Architecture

```mermaid
flowchart LR
    U[Developer in Antigravity] --> H[Host Agent · Gemini]
    H <-->|MCP · session_id scoped| S[Teammates MCP Server]

    subgraph Cockpit ["Right Side Pane (aux_pane)"]
        UI[Spatial Graph & Honeycomb Hive · Live Telemetry]
    end
    S <--> UI

    subgraph Workers ["Elastic 1..N Subscription Workers ($0 API Keys)"]
        C1[OpenAI Codex CLI · ChatGPT Subscription]
        C2[Claude Code CLI · Claude Subscription]
        C3[Gemini Specialists · Host Model]
    end

    S --> C1
    S --> C2
    S --> C3

    C1 --> J[Cross-Swarm Peer Jury /10 & Synthesis]
    C2 --> J
    C3 --> J
    J --> H

    HOOK[Lifecycle Stop Hook · Auto-Resume & 0-Token Failover] -.-> S
```

---

## 🎛️ Slash Commands & Models

### Built-in Slash Skills & Subagents

| Trigger | Action |
| :--- | :--- |
| `/chatgpt` | Run a task directly on your connected **ChatGPT** subscription (supports effort levels `low`, `medium`, `high`) |
| `/claude` | Run a task directly on your connected **Claude** subscription |
| **Swarm Mode** | Ask to run a Swarm (or specify a custom ratio like *"4 Claude + 3 GPT"*) to launch parallel multi-lab orchestration |

### Supported Subscription Models

| Provider | CLI Backend | Ready-to-Use Models |
| :--- | :--- | :--- |
| **ChatGPT (OpenAI)** | `@openai/codex` (`codex login`) | `gpt-5.4`, `gpt-5.3-codex`, `gpt-5.4-mini`, `o3`, `o4-mini`, plus live model discovery & any custom model ID |
| **Claude (Anthropic)** | `@anthropic-ai/claude-code` (`claude auth login`) | `claude-opus-5-6`, `claude-sonnet-5-6`, `claude-opus-5-5`, `claude-sonnet-5-5`, `haiku`, plus any custom model ID |
| **Gemini (Google)** | Native Antigravity Host | Runs natively alongside your connected CLIs |

---

## 🧩 Plugin Structure

```text
teammates/
├── plugin.json           # Antigravity plugin manifest (v9.1.0)
├── mcp_config.json       # Local Node.js MCP server (${PLUGIN_ROOT}, ${PLUGIN_DATA})
├── hooks.json            # SessionStart & Stop lifecycle hooks (auto-resume / failover)
├── server/index.mjs      # Swarm orchestrator, CLI runners, Peer Jury & telemetry engine
├── ui/app.html           # Bundled offline Spatial Swarm Cockpit (zero external CDNs)
├── ui-src/               # Front-end source & build script
├── skills/               # /teammates, /chatgpt, and /claude skills
├── agents/               # chatgpt-subscription & claude-subscription subagents
└── rules/AGENTS.md       # Always-on scoping & offloading rules
```

---

## 🤝 Contributing & Support

Found a bug, want to add a new CLI provider, or have an idea for the spatial UI?
- **Star this repo** ⭐ if Teammates saves you API costs or levels up your multi-AI workflow.
- **Open an issue** or submit a **Pull Request** on [GitHub](https://github.com/BebinTailan/teammates).

## 📄 License

Distributed under the **MIT License**. See [LICENSE](LICENSE) for details.
