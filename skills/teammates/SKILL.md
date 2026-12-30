---
name: teammates
description: Orchestrate Gemini (Antigravity), ChatGPT (Codex CLI), and Claude (Claude Code CLI) side-by-side in the right pane (`aux_pane`) using connected subscriptions ($0 API keys). Features a zero-dependency Rust Eco-Engine (BM25 context packing, SHA-256 response cache, fast workspace indexing), Claude-Lite Guardian quota protection, 300-minute rolling 5h quota tracking, and elastic 0..N per-discussion Swarms.
---

# Teammates v10.0 — Rust-Accelerated Eco-Swarm

## Mandatory Side-Pane & Per-Discussion Scoping
1. **Pass `session_id: "<Conversation ID>"`** on every `teammates_open`, `teammates_swarm_run`, `teammates_eco_control`, and `teammates_panel` call so each discussion stays cleanly isolated.
2. **Auto-open on the right side pane at start**: Call `teammates_open({ session_id, tab: "swarm", watch: true, cwd })` in parallel with `teammates_swarm_run`.
3. **Eco & Claude-Lite Controls**: Use `teammates_eco_control` to toggle Claude-Lite Guardian, inspect Rust core latency/savings, clear the SHA-256 cache, or export a session to Markdown/JSON.
