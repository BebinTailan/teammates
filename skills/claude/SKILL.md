---
name: claude
description: Use your connected Claude subscription (via Claude Code CLI) with any Anthropic model (`claude-opus-5-6`, `claude-sonnet-5-6`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-opus-4-6`, `claude-sonnet-4-6`, `haiku`, or custom model ID) directly inside your session without paid API keys. Trigger via `/claude` or when the user asks to run a task specifically with Claude / Opus / Sonnet.
---

# Claude Subscription Runner (`/claude`)

1. Open the **Teammates** side panel scoped to the current conversation (`teammates_open({ session_id: "<Conversation ID>", tab: "board", watch: true, cwd: "<workspace>" })`) in parallel with execution.
2. Execute the user's request directly on their connected Claude subscription using `teammates_swarm_run`:
   - Pass `session_id: "<Conversation ID>"`, `cwd: "<workspace>"`, `exec_mode: "direct"`, and `direct_target: { provider: "claude", model: "<requested model or 'claude-opus-5-6'>", effort: "<low|medium|high>", label: "<Model Label>" }`.
   - Supported preset models include `claude-opus-5-6`, `claude-sonnet-5-6`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-opus-4-6`, `claude-sonnet-4-6`, `haiku`, or any custom Anthropic model ID requested by the user.
3. Return Claude's deliverable clearly, noting the model and real subscription tokens executed. If Claude is not logged in yet, call `teammates_setup_cli({ action: "login_claude" })` to open the browser login flow.
