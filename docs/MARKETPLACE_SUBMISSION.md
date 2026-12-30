# Google Antigravity Plugin Marketplace — Submission Package

This document contains everything required to submit and verify **Teammates** on the **Google Antigravity Agent Marketplace** (`antigravity-plugins-partners`) via the official **[Antigravity Marketplace Partner Intake Form](https://forms.gle/2EX5RFYPoJe1UgxR9)**.

---

## 1. Marketplace Listing Metadata

| Field | Value |
| :--- | :--- |
| **Submission Form** | https://forms.gle/2EX5RFYPoJe1UgxR9 |
| **Plugin Name (`name`)** | `teammates` |
| **Display Name (`displayName`)** | `Teammates` |
| **Version (`version`)** | `11.1.2` |
| **License (`license`)** | `MIT` |
| **Author** | `BebinTailan` (`https://github.com/BebinTailan`) |
| **Repository** | `https://github.com/BebinTailan/teammates` |
| **Homepage** | `https://github.com/BebinTailan/teammates` |
| **Icon (`logo`)** | `assets/logo.svg` (128×128 1:1 original geometric triad SVG, ~10% safe padding, zero third-party trademarks) |
| **Minimum Runtime** | Node.js `>= 20.0.0` (zero `npm install`, zero Cargo/Rust required out of the box) |
| **Privacy Policy** | [`PRIVACY.md`](../PRIVACY.md) |
| **Security Policy** | [`SECURITY.md`](../SECURITY.md) |

### Suggested Starter Prompts (3)
1. `Open the Teammates cockpit on the right and run Doctor to verify my local setup`
2. `Enable Claude-Lite Guardian and run a pre-commit review playbook on my current git diff`
3. `Launch a balanced Eco-Swarm with isolated Git worktrees to audit this repository`

### Recommended GitHub Repository Topics
`antigravity-plugin`, `mcp`, `mcp-app`, `multi-agent`, `code-review`, `git-worktree`, `rust`, `developer-tools`

---

## 2. Out-of-the-Box Experience (Zero Build / Zero Cargo)

When installed directly from the Marketplace or GitHub archive:
- `ui/app.html` is pre-bundled (self-contained single-file MCP App, `< 700 KB`, strict CSP, `applyDocumentTheme` + `applyHostStyleVariables`).
- `server/index.mjs` uses only Node.js built-in modules (`node:*`) — **zero external runtime dependencies** (`node_modules` is never needed to run the plugin).
- If the optional native Rust sidecar (`bin/teammates-core`) is absent, `server/rust-bridge.mjs` transparently runs the **feature-parity JS Eco-Engine** with zero errors or build prompts.
- External CLIs (`codex`, `claude`) are strictly optional at install time: opening the cockpit, running `doctor`, `estimate_mission`, `list_playbooks`, and inspecting configuration all work locally with zero CLI logins or network calls.

---

## 3. Permissions, Hooks & Security Boundaries

- **MCP Server (`teammates_teammates`)**: Local stdio server (`node ${PLUGIN_ROOT}/server/index.mjs --data-dir=${PLUGIN_DATA}`). All persistent writes are confined to `${PLUGIN_DATA}`.
- **Hooks (`hooks.json`)**:
  - `SessionStart` writes only `{ sessionId, cwd, updatedAt }` to `${PLUGIN_DATA}/active_session.json`.
  - `Stop` is **opt-in OFF by default** (`autoRelayOnStop: false`) and scoped strictly to active Teammates sessions — ordinary conversations always receive `{}` with zero side effects.
- **No Bypass Flags**: Spawned CLIs never use `--dangerously-*`, `--yolo`, or `--full-auto`. Read-only analysis runs with `--sandbox read-only` / `--permission-mode plan` and zero-MCP isolation flags.
- **Playbook Isolation**: Repo playbooks (`.teammates/playbooks/*.json`) enforce a closed schema rejecting `allowWrite`, `verification`, `command`, `env`, `cwd`, and symlink escapes.
- **Worktree Verification Gate**: Runs only a strictly user-configured command (never agent-suggested commands) and halts with `WARN_SCRIPT_EDITED` if an agent modified `package.json`, `Cargo.toml`, `scripts/`, or test configs.
- **Non-Affiliation**: Independent open-source plugin; not affiliated with Google, OpenAI, or Anthropic.

---

## 4. Reviewer 2-Minute Verification Protocol

| Step | Action | Expected Result |
| :--- | :--- | :--- |
| **0:00 – 0:25** | Run `npm run validate` on a clean checkout (Node ≥ 20 only, no `npm install`, no Cargo) | Exits `0` with `0 errors, 0 warnings` — verifies manifest, logo, skills, hooks, zero leaked paths/secrets, and real MCP stdio handshake with space-containing `PLUGIN_DATA`. |
| **0:25 – 0:55** | Install the plugin in Antigravity and open **Teammates** from the side pane (`+` menu) or global sidebar | Cockpit opens cleanly, adapts to light & dark themes, displays `Rust` or `JS Eco` engine badge with zero console errors or external network fetches. |
| **0:55 – 1:25** | Run **Configuration → 🩺 Vérifier (Doctor)** (or `npm run doctor`) | Reports Node, Git, Worktree readiness, Rust/JS engine provenance, CLI availability, and 6 loaded playbooks (`0 warnings`). |
| **1:25 – 1:55** | Finish an ordinary conversation (and a default Teammates session) | `on-stop.mjs` returns `{}` with zero forced continuation and zero detached processes spawned. |
