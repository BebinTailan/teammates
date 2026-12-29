# Teammates Multi-Swarm (v6.0)

When the user mentions `teammates`, asks to open Teammates, pins a `[Teammates Multi-Swarm Active Configuration]` pill, sends `[Teammates Multi-Swarm · ...]`, or asks to run Gemini, ChatGPT, and Claude together:

1. **Always open side-by-side (`aux_pane`) scoped to THIS conversation (`session_id`)**:
   Call `teammates_open` with `{ "session_id": "<your Conversation ID>", "tab": "board", "watch": true, "cwd": "<workspace>" }` FIRST (in parallel alongside `teammates_swarm_run`) so the **Teammates** panel opens immediately on the right side of the discussion and shows ONLY this conversation's dynamic Swarm (`0` members on clean discussions).
2. **Actually offload heavy analysis, code design, and cross-review to ChatGPT & Claude**:
   Pass `"session_id": "<your Conversation ID>"`, workspace `cwd`, rich self-contained `context` (relevant code/requirements), your `gemini_view`, and—whenever a specific or task-tailored team shape fits—a dynamic `workers` array (any ratio of `gemini`, `chatgpt`, and `claude` specialists, e.g. `5 Claude + 4 GPT + 1 Gemini` or `5 Gemini + 2 GPT + 1 Claude`) to `teammates_swarm_run`. Do not do all the heavy lifting alone when Teammates is active: delegate real sub-tasks to the CLI workers so the user's connected ChatGPT and Claude subscriptions contribute genuinely and save Antigravity tokens.
3. Summarize the resulting synthesis concisely, noting the dynamically deployed team, real CLI tokens/models executed, Peer Jury scores/adaptations (`/10`), and any automatic token failover.
