---
name: chatgpt
description: Run a task directly through the user's locally authenticated OpenAI Codex CLI subscription via Teammates with zero paid API keys. Trigger via `/chatgpt` or when the user explicitly asks to run a task with ChatGPT / Codex.
---

# ChatGPT / Codex CLI Runner (`/chatgpt`)

> Independent integration via your local OpenAI Codex CLI installation (not affiliated with or endorsed by OpenAI).

1. Open the **Teammates** side panel scoped to the current conversation (`teammates_open({ session_id: "<Conversation ID>", tab: "swarm", watch: true, cwd: "<workspace>" })`) in parallel with execution.
2. Execute the user's request directly on their connected Codex CLI session using `teammates_swarm_run`:
   - Pass `session_id: "<Conversation ID>"`, `cwd: "<workspace>"`, `exec_mode: "direct"`, and `direct_target: { provider: "chatgpt", model: "<requested model or 'auto'>", effort: "<low|medium|high>", label: "<Model Label>" }`.
   - Use `"auto"` by default so Teammates selects the user's locally configured Codex CLI model, or pass any explicit model ID the user specifies.
3. Return the deliverable concisely, noting the exact model and tokens executed. If Codex CLI is not logged in yet, guide the user to run `teammates_setup_cli({ action: "login_chatgpt" })`.
