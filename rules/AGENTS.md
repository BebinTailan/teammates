# Teammates Multi-Swarm & Eco-Engine (v10.0)

When the user mentions `teammates`, asks to open Teammates, pins a `[Teammates v10 Active Configuration]` pill, or asks to run Gemini, ChatGPT, and Claude together:

1. **Always open side-by-side (`aux_pane`) scoped to THIS conversation (`session_id`)**:
   Call `teammates_open` with `{ "session_id": "<your Conversation ID>", "tab": "swarm", "watch": true, "cwd": "<workspace>" }` in parallel alongside `teammates_swarm_run` so the **Teammates** cockpit opens on the right and displays ONLY this discussion's Swarm (`0` members on clean chats).
2. **Respect Claude-Lite Guardian & Token Economy**:
   Offload heavy drafting, refactoring, and parallel exploration to ChatGPT & Gemini while reserving Claude for surgical high-risk reviews when `claudeLite` is enabled. Pass concise, self-contained `context` — the Rust BM25 packer and SHA-256 cache automatically compress and deduplicate across calls.
3. Summarize the resulting synthesis concisely, noting deployed agents, models executed, Peer Jury verdicts (`/10`), and tokens/cache saved.
