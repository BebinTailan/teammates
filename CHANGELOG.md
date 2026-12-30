# Changelog

All notable changes to **Teammates** are documented in this file.

## [11.1.2] - 2026-12-30

### Fixed
- **Strict `https://antigravity.google/schemas/v1/plugin.json` Conformance (`additionalProperties: false`)**: removed non-schema `"category"` key from `plugin.json`, tightened `description` to 145 characters (within the 120–160 Marketplace card guideline), enforced the exact official allowlist in `scripts/validate-plugin.mjs`, and added the official partner intake form URL to `docs/MARKETPLACE_SUBMISSION.md`.

## [11.1.1] - 2026-12-30

### Hardened (Zero Behavioral Changes — Marketplace Final Polish)
- **Pinned Real Cross-Platform Release SHA-256 Checksums (`rust-core/checksums.json`)**: populated exact SHA-256 digests and byte sizes from GitHub Actions `v11.1.0` release assets (`win32-x64`, `linux-x64`, `darwin-arm64`) while distinguishing `local_trust` dev builds from strictly verified distributed binaries.
- **MCP Tool Safety Annotations (`server/index.mjs`)**: declared standard MCP `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) on all 11 tools.
- **UI & Hook Hygiene**: added single-quote escaping (`&#39;`) and `..` link guards in `ui-src/app.js`, persisted `autoRelayOnStop: false` in `server/store.mjs`, removed legacy dev string, set `0o600` mode in `scripts/on-session.mjs`, and added empty-args `teammates_open({})` (< 1 MiB) + non-git archive scan checks in `scripts/validate-plugin.mjs`.

## [11.1.0] - 2026-12-30

### Added
- **Antigravity Plugin Marketplace Readiness & Strict Validator (`scripts/validate-plugin.mjs`, `npm run validate`)**:
  - Zero-dependency Marketplace pre-flight validator wired into cross-platform CI: verifies `plugin.json` schema/semver parity, 1:1 clean SVG logo, `mcp_config.json`, `hooks.json` dry-run, `skills/` & `agents/` frontmatter/enums, secret/path leak scan, and a live **Node-only zero-Cargo MCP stdio handshake smoke test** with space-containing `PLUGIN_DATA`.
  - Added **[PRIVACY.md](PRIVACY.md)** (local `${PLUGIN_DATA}` inventory, retention/deletion, honest provider CLI disclosures) and **[docs/MARKETPLACE_SUBMISSION.md](docs/MARKETPLACE_SUBMISSION.md)** (listing metadata + 2-minute reviewer verification protocol).
- **Original Trademark-Free 1:1 Geometric Emblem (`assets/logo.svg`)**:
  - Replaced third-party trademarked logos in the plugin icon with a crisp original 128×128 geometric triad SVG (~10% safe padding, high contrast on light & dark themes).

### Changed & Hardened
- **Least-Privilege Opt-In `Stop` Hook (`scripts/on-stop.mjs`)**: disabled by default (`autoRelayOnStop: false`) and strictly scoped to active Teammates sessions so unrelated conversations always receive `{}` with zero side effects.
- **Manifest, Skills, Agents & Rules Alignment**: upgraded `plugin.json` with structured `author`, `license`, `category`, `keywords`, and English `suggestedPrompts`; fixed `tab: "board"` → `tab: "swarm"` and `"auto"` model defaults across `skills/chatgpt`, `skills/claude`, `skills/teammates`, `agents/*`, and `rules/AGENTS.md`.

## [11.0.0] - 2026-12-30

### Added
- **Durable Crash-Proof JSONL Runtime & Selective Resume (`server/journal.mjs`)**:
  - Append-only per-session event journal (`runs/<sessionId>.jsonl`) with `fsync` durability and truncated-tail crash tolerance.
  - Automatic read-time reconciliation (`reconcileInterruptedRun`) marks lost in-flight workers as `interrupted` while strictly preserving all completed (`done`) worker outputs.
  - **1-Click `⚡ Reprendre échoués` (`resume_failed_only`)** restarts ONLY `error` / `cancelled` / `interrupted` workers — never wasting quota re-running already-completed workers — plus safe `cleanup_orphan_worktrees` confined strictly inside the managed temp worktree root.
- **Shareable Repo Playbooks (`server/playbooks.mjs` + `.teammates/playbooks/*.json`)**:
  - Closed-schema validator rejecting privilege escalation keys (`allowWrite`, `verification`, `command`, `env`, `cwd`), symlink escapes, and duplicate IDs.
  - Ships 3 built-in + repo-committed playbooks (`pre-commit-review`, `security-pr-audit`, `rust-perf-pass`), launchable in 1 click from `⌘K` Command Palette or `teammates_eco_control(action="run_playbook")`.
- **Cross-Worker Overlap Detector (`detectWorktreeOverlaps` in `server/worktree.mjs`)**:
  - Pure unified-diff hunk parser (`0` extra LLM calls) detecting `path_conflict` (delete vs edit, conflicting renames), `line_overlap` (exact colliding line intervals & insertion gaps), and `same_file` disjoint edits across parallel worktrees — surfaced inline in the Worktrees dock.
- **Zero-Cargo SHA-256 Verified Rust Core Distribution & `npm run doctor`**:
  - Repo-pinned `rust-core/checksums.json`, atomic streaming SHA-256 fetcher (`scripts/fetch-rust-core.mjs`) that refuses unverified/tampered binaries before execution, and `npm run doctor` (`--json` + live `Configuration` diagnostics card).

## [10.4.0] - 2026-12-30

### Added
- **Per-Worker Runtime Control (`⏹ Stop` + `↻ Retry` + Idempotent Finalization)**:
  - Central `activeWorkers` registry with `AbortController`, Windows process-tree `taskkill /T /F`, and immutable `attemptId` guard (prevents stale stream writes & double quota billing).
  - Cancel a single slow/runaway worker or retry just one failed worker (bypassing cache) directly from the Agent Inspector.
- **Verified Worktrees, Per-File Cherry-Pick & 1-Click Rollback**:
  - Colorized `+/-` syntax-tinted Worktree Diff viewer with **per-file checkboxes** (`git diff -- <selectedFiles>` + `git apply --check`).
  - **1-Click Undo (`↩ Annuler patch`)** via verified reverse apply (`git apply -R --check`).
  - **Opt-In Verification Gate** (`verifyWorktreeWithCommand`): runs a strictly user-configured test command inside the isolated worktree, redacts secrets, and blocks with `WARN_SCRIPT_EDITED` before executing if an agent modified `package.json`, `Cargo.toml`, or `scripts/`.
- **1-Click Diff Review & Native File Links**:
  - `🔍 Revoir diff` toolbar button launches a focused review of the current `git diff`.
  - File paths in Traces & Inspector open natively in Antigravity via `com.google.antigravity/toggle-aux-pane`.
- **Reproducible Zero-Token Benchmark Suite (`npm run bench`)** & pinned CLI binary path diagnostics in `Configuration`.

## [10.3.0] - 2026-12-30

### Added
- **Clean Color-Only Graph & Crisp Live Summaries**:
  - Removed noisy `Livrable` / `Mission` text pills from graph arrows (pure color-coded flow: Blue = dispatch/plan, Green = response, Amber = relay, Purple = V2; badges shown only for numeric Jury scores and relays).
  - Upgraded card & live-feed summaries (`extractCrispSummary`) to strip markdown headers/boilerplate and display concise real-time action summaries.
- **Human-in-the-Loop Approval Gate + Instant Auto Mode Toggle**:
  - Top-bar `⚡ Auto` / `✋ Validation` toggle. When in `Validation` mode, pauses cleanly before CLI execution (`0` tokens spent) with an inline Approval Banner (`▶ Approuver & Lancer`, `⚡ Approuver + Auto`, `✕ Annuler`, plus optional steering note).
- **Isolated Parallel Git Worktree Mode (`server/worktree.mjs`)**:
  - When `worktreeMode` + `allowWrite` are enabled in a Git repo, each worker edits its own detached Git worktree (zero file conflicts), surfacing inline Diff Cards with 1-click **✓ Appliquer** (`git apply`) or **✕ Rejeter** (`git worktree remove --force`).
- **Eco Debate & Consensus Mode (`exec_mode: "debate"` / `⚖️ Débat Éco` preset)**:
  - Single-pass ultra-compact structured ballot (`≤ 100 words` JSON per AI, zero extra synthesis LLM call!) rendered in a visual Consensus % comparison grid (`PRO` / `HYBRID` / `CON`).
- **Optional 0-Quota Local Small-LLM Helper (`server/local-llm.mjs`)**:
  - Tailored for lightweight 1B–7B models on **LM Studio** or **Ollama** (`127.0.0.1` only) strictly for crisp live summaries & debate rollups — auto-probes and gracefully falls back to deterministic extraction when offline.

## [10.2.0] - 2026-12-30

### Added
- **Ultra-Lean Zero-MCP CLI Isolation (−95% to −98% Real Token Burn!)**:
  - Claude Code CLI now launches with `--strict-mcp-config --disable-slash-commands --no-chrome --tools "" --system-prompt <role>` in isolated mode, cutting system/plugin bloat from **~198k tokens down to ~4.5k tokens** per call (and defaulting Claude-Lite to **Haiku 5.5**).
  - Codex CLI now launches with `--ephemeral --ignore-user-config --ignore-rules --no-read-memories --no-subagents --web-search disabled --reasoning-summary concise --verbosity low/medium`, cutting non-cached input bloat by **~95%** while streaming live concise reasoning summaries.
- **Live Notes Board ("Fil en direct") + Animated Thinking Nodes**:
  - Pulsing blue halo ring + live ticking stopwatch (`12s`) + live 3rd-line thought/note preview right on every Swarm node card (`CARD_W = 228` — zero handle truncation, zero header overlap).
  - Descriptive intent pills on **every** graph arrow (`📋 Mission`, `💡 Plan`, `✅ Livrable`, `★ 9.0/10`, `🔄 V2`, `⚡ Relais`, `🏁 Synthèse`) so you immediately see who asks what to whom.
  - Docked **Fil en direct** live notes feed right below the Spatial Graph (toggleable via `📝 Notes`), displaying active thinking cards at top and chronological sender → recipient mini-notes below.
- **Live Session Telemetry Bar**:
  - Displays live thinking count, exact **session new tokens used** (`GPT` / `Claude`), separate **prompt-cached tokens**, and **real session tokens saved** (`Isolation Zero-MCP + BM25 + Prompt-Cache + Cache SHA-256 + Claude-Lite`).

## [10.1.0] - 2026-12-30

### Added
- **True Real-Time CLI Streaming & Secret Redaction**:
  - Incremental UTF-8 `StringDecoder` + CRLF-safe JSONL line streaming in `spawnCli()` (`onLine` callback) with Windows process-tree timeout cleanup and stdin `EPIPE` safety.
  - Streams live Codex phases (`turn.started`, `item.started`, `agent_message`) and Claude `stream-json` partial text deltas directly into `nodeStates[id].livePreview` (~250ms throttled flush, ~420ms active UI polling with targeted DOM patching).
  - Automatic secret redaction (`sk-*`, `ghp_*`, `AIza*`, `AKIA*`, `Bearer *`) before streaming previews to the UI or exporting Markdown.
- **Git Diff Priority Packer & Content-Hashed Workspace Fingerprint**:
  - Captures compact `git diff --unified=2` hunks (priority=2 with reserved 65% floor in Rust BM25 packer, excluding lockfiles/binaries) and hashes the diff content into `workspaceFp`.
- **Pre-Flight Zero-Cost Mission Estimator (`teammates_eco_control` -> `estimate_mission`)**:
  - Estimates input/output tokens, BM25 compression %, diff hunks included, expected Claude/ChatGPT calls, and quota units locally in `<5ms` with zero CLI invocations.
- **Advisory Rust SimHash Near-Duplicate Detector (`rust-core/src/simhash.rs`)**:
  - 64-bit FNV-1a SimHash + Hamming distance + Jaccard similarity + polarity/negation & numeric constraint safety guard (`add auth` vs `remove auth` blocked) running in advisory/shadow mode.
- **Live Spatial UX Upgrades**:
  - Always-on sleek **Bottom Swarm Quick-Composer** with `@handle` autocomplete, 4 quick presets, live debounced pre-flight cost chip, and double-submit lock.
  - **300-Minute 5h Local Quota Recovery Sparkline SVG** + exact next-recovery countdown in the `Économie` tab.
  - **Live Streaming Feed** inside the Agent Inspector Dock (smart auto-scroll only when anchored at bottom).

## [10.0.0] - 2026-12-30

### Added
- **Zero-Dependency Rust Core Sidecar (`rust-core/` → `teammates-core`)**:
  - Persistent JSON-lines stdio daemon (`teammates-core serve`) with automatic transparent pure-JS fallback.
  - Hardened bounded JSON parser (max depth 32, max 8 MiB payload, full UTF-16 surrogate pair support).
  - Multi-script Unicode/code-aware BPE token estimator calibrated via EMA against observed CLI `usage`.
  - BM25 relevance × novelty context budget packer with ANSI/boilerplate stripping, paragraph deduplication, and deterministic source ordering (maximizing provider prompt-cache hits).
  - Fast `.gitignore`-aware workspace scanner with multi-language symbol outlines (`.rs`, `.ts`, `.js`, `.mjs`, `.py`, `.go`) and SHA-256 workspace fingerprinting.
  - Content-addressed SHA-256 disk response cache with TTL, LRU eviction, atomic writes, and in-flight singleflight coalescing.
  - Deterministic Quota & Eco-Router solver (`route`).
- **Claude-Lite Guardian Mode**:
  - Dedicated `claude_lite` strategy and one-click top-bar shield (`🛡 Claude Lite`).
  - Enforces Claude model tier ceiling (`haiku` / `sonnet`), caps Claude worker share, trims Claude-bound context, and blocks implicit wake-ups on failover, peer jury, and auto-resume.
- **300-Minute Rolling Quota Tracker**:
  - Replaces v9's 120-event truncated list with 300 1-minute sliding buckets + pre-call atomic reservations and post-call reconciliation.
- **4-Tab Apple Spatial Cockpit (`ui-src/` → `ui/app.html`)**:
  - New **Économie** tab with savings KPIs, Claude-Lite Guardian controls, BM25 compression & cache controls, 5h quota gauges, and live auto-learned **Competence Matrix Heatmap**.
  - **Command Palette (`⌘K` / `Ctrl+K`)** with one-click Mission Presets and keyboard shortcuts (`Esc`, `+`, `-`, `0`).
  - **Project Profile CRUD**, **Shared ADR Memory editor**, **Session Switcher**, **Trace Search**, safe **Markdown renderer**, and **Markdown/JSON Export**.
  - Full Antigravity host theme integration (`applyHostStyleVariables` + `applyDocumentTheme`).
- **New MCP Tool**: `teammates_eco_control` (telemetry, cache clear, Claude-Lite toggle, Markdown/JSON export, explicit stale-run resume).
- **DevOps & Quality**:
  - Modularized 4,267-line monolith into 7 focused ES modules under `server/`.
  - Automated Rust (`cargo test`) + Node.js (`node --test`) parity & MCP integration test suites.
  - Cross-platform GitHub Actions CI & automated release binary workflow (`.github/workflows/ci.yml`).
  - Clean local installer (`npm run install:local`).

### Fixed
- **VS Code / Cursor / Antigravity Binary Auto-Discovery**: `resolveBinary()` now discovers native `codex` and `claude` binaries bundled inside editor extensions sorted by highest semantic version (never searching inside the user's project workspace).
- **Stop Hook False Positives (`scripts/on-stop.mjs`)**: Tightened quota regex to genuine quota exhaustion (`429`, `RESOURCE_EXHAUSTED`, `rate_limit`, etc.) instead of matching generic `"Unexpected token"` / `"limit"` errors, and added per-conversation+prompt dedup locks capped at 1 relay hop.
- **Read-Only UI State (`buildUiState`)**: Removed silent background auto-resume on UI reads/polls; stale runs now surface a clear manual **Reprendre** banner instead of silently spending quota.

## [9.1.0] - 2026-12-29
- Initial public release of Teammates plugin with Spatial 3-AI Swarm UI, live Codex model discovery, Peer Jury, and 5h quota load balancing.
