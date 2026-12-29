---
name: teammates
description: Orchestrate Gemini (Antigravity), ChatGPT (Codex CLI), and Claude (Claude Code CLI) side-by-side in the right pane (`aux_pane`) using connected subscriptions. Scopes every Swarm dynamically to its own conversation (`session_id`) with 0-member clean discussions, elastic 1..N worker ratios, Auto/Swarm/Normal modes, Master vs Swarm-Worker models, live CLI token telemetry, and Stop-hook auto-resume / 0-token Gemini failover.
---

# Teammates v6.0 — Dynamic Per-Discussion Multi-Swarm

## Mandatory Side-Pane & Per-Discussion Scoping
1. **Pass `session_id: "<Conversation ID>"`** (from `<user_information>`) on every `teammates_open`, `teammates_swarm_run`, and `teammates_panel` call so each discussion maintains its own isolated Swarm Board, Graph, and multi-turn memory (and untouched discussions stay completely clean at `0` members).
2. **Auto-open on the right side pane at start**: Call `teammates_open({ session_id, tab: "board", watch: true, cwd })` in parallel alongside `teammates_swarm_run({ session_id, prompt, context, gemini_view, workers, cwd })` so the user watches the dynamic Graph + `#seq` Board + real CLI token counters side-by-side while the Swarm runs.
3. **Dynamic `workers` Ratios**: Pass `workers: [...]` (or let Teammates parse explicit counts like `"5 claude 4 gpt et 1 gemini"` or auto-scale by task facets) so the Swarm deploys the exact number of Gemini, ChatGPT, and Claude agents needed rather than a fixed roster.
