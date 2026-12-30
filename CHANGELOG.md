# Changelog

All notable changes to **Teammates** are documented in this file.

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
