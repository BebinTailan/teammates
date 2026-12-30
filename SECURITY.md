# Security Policy

## Security Model & Execution Boundaries

Teammates orchestrates local AI CLI tools (`claude`, `codex`) and optional local inference servers (`127.0.0.1` only) on behalf of the developer inside Google Antigravity. Understanding its exact trust boundaries is essential:

1. **No Workspace Binary Execution**: CLI binary discovery (`server/discovery.mjs`) searches explicit environment overrides (`CLAUDE_BIN`, `CODEX_BIN`), standard user/system paths, and official editor extension directories (`~/.vscode/extensions`, `~/.cursor/extensions`, `~/.antigravity/extensions`) sorted by semantic version. It **never** executes binaries discovered inside a cloned repository workspace.
2. **Subscription Auth Only (No API Keys Logged)**: `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` are explicitly stripped from spawned CLI environments so tools use your authenticated CLI subscription session rather than accidentally billing API keys.
3. **Secret Redaction Before UI / Export**: Live streaming previews and Markdown exports pass through `redactSecrets()` (`server/store.mjs`) to mask common API key formats (`sk-*`, `ghp_*`, `github_pat_*`, `AIza*`, `AKIA*`, `Bearer *`) before rendering or export. Note that regex redaction is defense-in-depth and cannot guarantee catching custom secret formats.
4. **Git Worktree Isolation Scope**: Isolated Git worktrees (`server/worktree.mjs`) isolate **file edits** per worker so parallel agents do not overwrite each other's files. Worktrees do **not** provide OS-level process or network sandboxing beyond each CLI's own sandbox (`--sandbox read-only` / `workspace-write`), and merge conflicts can still surface when applying a patch via `git apply`.
5. **Approval Gate vs Auto Mode**:
   - In **`✋ Validation` (`approvalMode: "gate"`)**, Teammates pauses before invoking external CLIs so you can inspect the roster and estimated token impact.
   - In **`⚡ Auto` (`approvalMode: "auto"`)**, human approval is bypassed for speed.
6. **Local Small-LLM Helper Loopback Restriction**: Custom Local LLM endpoints are strictly validated against `^https?://(127\.0\.0\.1|localhost)(:\d+)?` to prevent accidental data exfiltration to remote hosts.
7. **Hardened Rust JSON Parser**: The zero-dependency Rust sidecar enforces strict payload size (`8 MiB`) and nesting depth (`32`) caps.

## Supported Versions

| Version | Supported |
| :--- | :---: |
| `10.x` | ✅ |
| `< 10.0` | ❌ |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.
Instead, use GitHub's **Private Vulnerability Reporting** ("Security" → "Advisories" → "Report a vulnerability") on [BebinTailan/teammates](https://github.com/BebinTailan/teammates/security) or contact the maintainer directly with reproduction steps.
