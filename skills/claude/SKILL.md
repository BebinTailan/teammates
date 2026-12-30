---
name: claude
description: Run a task directly through the user's locally authenticated Claude Code CLI subscription via Teammates with zero paid API keys. Trigger via `/claude` or when the user explicitly asks to run a task with Claude.
---

# Claude Code CLI Runner (`/claude`)

> Independent integration via your local Claude Code CLI installation (not affiliated with or endorsed by Anthropic).

1. Open the **Teammates** side panel scoped to the current conversation (`teammates_open({ session_id: "<Conversation ID>", tab: "swarm", watch: true, cwd: "<workspace>" })`) in parallel with execution.
2. Execute the user's request directly on their connected Claude Code CLI session using `teammates_swarm_run`:
   - Pass `session_id: "<Conversation ID>"`, `cwd: "<workspace>"`, `exec_mode: "direct"`, and `direct_target: { provider: "claude", model: "<requested model or 'auto'>", effort: "<low|medium|high>", label: "<Model Label>" }`.
   - Use `"auto"` by default (respecting Claude-Lite Guardian when enabled) or pass any explicit Claude model ID requested by the user.
3. Return the deliverable concisely, noting the exact model and tokens executed. If Claude Code CLI is not logged in yet, guide the user to run `teammates_setup_cli({ action: "login_claude" })`.
