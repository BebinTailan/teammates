# Teammates Multi-Swarm & Eco-Engine (v11.1)

Apply these guidelines ONLY when the user explicitly invokes `teammates`, `/chatgpt`, `/claude`, pins a `[Teammates Active Configuration]` context pill, or asks to coordinate multiple AI models together:

1. **Always open side-by-side (`aux_pane`) scoped to THIS conversation (`session_id`)**:
   Call `teammates_open` with `{ "session_id": "<your Conversation ID>", "tab": "swarm", "watch": true, "cwd": "<workspace>" }` in parallel alongside `teammates_swarm_run` so the **Teammates** cockpit opens on the right and displays only this conversation's Swarm.
2. **Respect Claude-Lite Guardian & Token Economy**:
   Offload heavy drafting, refactoring, and parallel exploration to ChatGPT & Gemini while reserving Claude for concise high-risk reviews when `claudeLite` is enabled. Pass concise, self-contained `context` so the BM25 packer and SHA-256 cache minimize token usage.
3. **Summarize outcomes concisely**:
   Report deployed agents, models executed, Peer Jury verdicts (`/10`), any Worktree/Overlap findings, and tokens/cache saved.
