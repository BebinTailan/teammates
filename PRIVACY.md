# Privacy Policy — Teammates

*Last updated: December 30, 2026*

Teammates is an independent, open-source, local-first Antigravity plugin. It operates **zero Teammates-owned backend servers, zero analytics, and zero remote telemetry**.

---

## 1. Data Processed & Where It Goes

| Flow | Trigger | Data Involved | Destination |
| :--- | :--- | :--- | :--- |
| **Local UI & Eco-Engine** | Opening the cockpit, running `doctor`, `bench`, `estimate_mission`, or BM25 packing | Workspace file map (symbol outlines), session metadata, token estimates | **Local machine only** (Node.js MCP server + optional local `teammates-core` binary) |
| **OpenAI Codex CLI** | Only when you run a ChatGPT/Swarm turn or `/chatgpt` | Your prompt and packed context slice | Sent directly by your local `codex` CLI to **OpenAI** under your own ChatGPT/Codex subscription terms |
| **Claude Code CLI** | Only when you run a Claude/Swarm turn or `/claude` | Your prompt and packed context slice (capped by Claude-Lite Guardian when enabled) | Sent directly by your local `claude` CLI to **Anthropic** under your own Claude subscription terms |
| **Optional Local LLM Helper** | Only when explicitly enabled in **Configuration** | Short text snippets for live summaries / Eco Debate synthesis | **Loopback only** (`127.0.0.1` / `localhost` — LM Studio or Ollama); remote hosts are rejected |
| **Optional Rust Binary Fetch** | Only when manually running `npm run fetch:rust` | None (HTTPS GET of release asset verified against repo-pinned SHA-256) | `https://github.com/BebinTailan/teammates/releases` (HTTPS-only; never triggered automatically at install) |

> **Important**: Prompts and workspace context you explicitly dispatch to ChatGPT or Claude leave your machine via your authenticated `codex` or `claude` CLI to OpenAI or Anthropic respectively. If you enable **`✋ Validation` (`approvalMode: "gate"`)**, Teammates pauses before every external CLI dispatch so you can inspect the roster and token estimate first.

---

## 2. Credentials & API Keys

- Teammates **does not ask for, store, or log** OpenAI or Anthropic API keys.
- `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` are explicitly stripped from spawned CLI subprocess environments so your local CLI uses your existing subscription auth.
- Live previews, verification outputs, and Markdown exports pass through `redactSecrets()` (`server/store.mjs`) to mask common key patterns (`sk-*`, `ghp_*`, `github_pat_*`, `AIza*`, `AKIA*`, `Bearer *`) as defense-in-depth.

---

## 3. Local Storage, Retention & Deletion

All persistent plugin state is stored locally inside `${PLUGIN_DATA}` (provided by Antigravity) or `data/` during local development:

| Path under `${PLUGIN_DATA}` | Purpose | How to Clear / Delete |
| :--- | :--- | :--- |
| `store.json` | Project profiles, Claude-Lite settings, 5h quota counters, ADR notes | Delete file or reset in **Configuration** |
| `run-<sessionId>.json` & `runs/<sessionId>.jsonl` | Per-conversation Swarm board state and durable crash-recovery journal | Click **Effacer** in Swarm tab or delete files |
| `cache/` | SHA-256 compressed response cache (TTL-bounded) | Click **Vider le cache** in **Économie** tab or delete folder |
| `active_session.json` | Last active Antigravity `conversationId` (written by `SessionStart` hook) | Delete file |
| `<os.tmpdir>/teammates-worktrees/` | Temporary detached Git worktrees when Worktree Mode is enabled | Click **🧹 Orphelins** or **✕ Rejeter** in Swarm tab |

Uninstalling the plugin and removing its `${PLUGIN_DATA}` directory completely removes all local state.

---

## 4. Lifecycle Hooks (`hooks.json`)

- **`SessionStart` (`scripts/on-session.mjs`)**: Records only `conversationId` and `cwd` into `${PLUGIN_DATA}/active_session.json` so new conversations open with a clean 0-agent Swarm. Makes zero network calls.
- **`Stop` (`scripts/on-stop.mjs`)**: **Disabled by default** (`autoRelayOnStop: false`). Emits `{}` immediately with zero side effects on all ordinary conversations and default Teammates sessions.

---

## 5. Non-Affiliation & Contact

Teammates is an independent open-source project maintained by **BebinTailan** and is **not affiliated with, endorsed by, or sponsored by Google, OpenAI, or Anthropic**.

For privacy or security inquiries, open a private security advisory at https://github.com/BebinTailan/teammates/security.
