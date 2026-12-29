---
name: chatgpt
description: Use your connected ChatGPT subscription (via OpenAI Codex CLI) with any OpenAI model (`gpt-5.4`, `gpt-5.3-codex`, `gpt-5.4-mini`, `o3`, `o4-mini`, or custom model ID) directly inside your session without paid API keys. Trigger via `/chatgpt` or when the user asks to run a task specifically with ChatGPT / GPT / o3 / Codex.
---

# ChatGPT Subscription Runner (`/chatgpt`)

1. Open the **Teammates** side panel scoped to the current conversation (`teammates_open({ session_id: "<Conversation ID>", tab: "board", watch: true, cwd: "<workspace>" })`) in parallel with execution.
2. Execute the user's request directly on their connected ChatGPT subscription using `teammates_swarm_run`:
   - Pass `session_id: "<Conversation ID>"`, `cwd: "<workspace>"`, `exec_mode: "direct"`, and `direct_target: { provider: "chatgpt", model: "<requested model or 'gpt-5.4'>", effort: "<low|medium|high>", label: "<Model Label>" }`.
   - Supported preset models include `gpt-5.4`, `gpt-5.3-codex`, `gpt-5.4-mini`, `o3`, `o4-mini`, `auto`, or any custom OpenAI model ID requested by the user.
3. Return ChatGPT's deliverable clearly, noting the model and real subscription tokens executed. If ChatGPT is not logged in yet, call `teammates_setup_cli({ action: "login_chatgpt" })` to open the browser login flow.
