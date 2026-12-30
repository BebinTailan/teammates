---
name: teammates
description: Orchestrate Gemini (Antigravity), ChatGPT (Codex CLI), and Claude (Claude Code CLI) side-by-side in the right pane (`aux_pane`) using existing subscriptions ($0 API keys). Includes a zero-dependency Rust Eco-Engine (with automatic JS fallback), Claude-Lite Guardian, isolated Git worktrees with overlap detection and 1-click rollback, durable JSONL crash recovery, and shareable repo playbooks.
---

# Teammates v11.1 — Spatial Multi-Model Cockpit & Eco-Engine

## Mandatory Side-Pane & Per-Discussion Scoping
1. **Pass `session_id: "<Conversation ID>"`** on every `teammates_open`, `teammates_swarm_run`, `teammates_eco_control`, and `teammates_panel` call so each discussion stays cleanly isolated.
2. **Auto-open in the right side pane at start**: Call `teammates_open({ session_id, tab: "swarm", watch: true, cwd })` in parallel with `teammates_swarm_run`. Valid `tab` values are strictly `"swarm"`, `"eco"`, `"config"`, and `"traces"`.
3. **Eco, Worktree, Playbook & Diagnostics Controls**: Use `teammates_eco_control` for `toggle_claude_lite`, `clear_cache`, `export_session`, `estimate_mission`, `diff_review`, `verify_worktree`, `apply_worktree`, `rollback_worktree`, `cancel_worker`, `retry_worker`, `resume_failed_only`, `cleanup_orphan_worktrees`, `list_playbooks`, `run_playbook`, and `doctor`.
