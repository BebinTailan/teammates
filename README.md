# Teammates — Multi-Swarm & Subscription Models Plugin

**Teammates** connects your existing **ChatGPT** (`@openai/codex`) and **Claude** (`@anthropic-ai/claude-code`) subscriptions directly inside your workspace alongside your host model — **with zero paid API keys (`0 €` API billing)** and zero geographic restrictions.

## Features

- **All Subscription Models Ready on Install**:
  - **ChatGPT (`codex login`)**: `GPT-5.4`, `GPT-5.3 Codex`, `GPT-5.4 Mini`, `OpenAI o3`, `OpenAI o4-mini`, plus any custom model ID and thinking effort (`Low`, `Medium`, `High`).
  - **Claude (`claude auth login`)**: `Claude Opus 5.6`, `Claude Sonnet 5.6`, `Claude Opus 5.5`, `Claude Sonnet 5.5`, `Claude Haiku 4.5`, plus any custom model ID.
  - Use any model **1-on-1 directly** in the side pane (`0` host tokens), via `/chatgpt` and `/claude` slash skills, or pin it to the main chat.
- **Dynamic Per-Discussion Multi-Swarm (`0..N` Elastic Roster)**:
  - Every conversation gets its own isolated Swarm (`0` members on clean discussions).
  - Deploys tailored `1..N` specialist teams per task (e.g., `5 Claude + 4 GPT + 1 Host`), with live procedural Graph & Honeycomb Hive views, Cross-Swarm Peer Jury (`/10`), and V2 Auto-Adaptation.
- **Automatic Resume & 0-Token Failover**:
  - Lifecycle `Stop` hook automatically resumes interrupted turns and triggers a detached CLI relay (`runs/<session_id>.lock` lease-protected) when the host reaches quota limits.

## Installation (Public / GitHub)

```bash
# 1. Install official CLIs (once) and sign in with your subscriptions
npm install -g @openai/codex @anthropic-ai/claude-code
codex login
claude auth login

# 2. Install Teammates
agy plugin install https://github.com/bebintailan/teammates
```

*(Or click **Connecter ChatGPT** / **Connecter Claude** directly inside the Teammates side panel after installing!)*

## License

MIT
