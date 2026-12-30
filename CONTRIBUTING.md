# Contributing to Teammates

Thanks for considering contributing to **Teammates**! Contributions of all kinds — bug reports, Rust optimizations, new CLI provider adapters, UI polish, and tests — are warmly welcome.

## Local Development Setup

### Prerequisites
- **Node.js** `>= 20` (tested on Node 22 & 24)
- **Rust** (`cargo` / `rustc` stable) — optional if you only touch JS/UI, required for `rust-core/`

### Clone & Build

```bash
git clone https://github.com/BebinTailan/teammates.git
cd teammates

# Install UI bundler dependencies
cd ui-src && npm install && cd ..

# Build Rust release binary (bin/teammates-core) + single-file UI (ui/app.html)
npm run build

# Run the full Rust + Node.js / MCP test suite
npm test

# Install / update locally into ~/.gemini/config/plugins/teammates
npm run install:local
```

## Architecture Quick Map

- `rust-core/` — Zero-dependency `std`-only Rust optimization sidecar (`teammates-core`). Keep it zero-crate and warning-free!
- `server/` — Modular ES MCP server (`index.mjs`, `orchestrator.mjs`, `cli-runners.mjs`, `store.mjs`, `rust-bridge.mjs`, `discovery.mjs`, `worktree.mjs`, `local-llm.mjs`, `constants.mjs`).
- `ui-src/` — Single-file MCP App frontend (`app.js`, `build.mjs` → outputs offline `ui/app.html`).
- `scripts/` — Lifecycle hooks (`on-session.mjs`, `on-stop.mjs`), Rust builder, and local installer.
- `test/` — Node.js `node:test` integration & Rust/JS parity test suite.

## Pull Request Guidelines

1. **Branch off `main`** with a descriptive name (`feat/...`, `fix/...`, `perf/...`, `docs/...`).
2. **Use Conventional Commits** (`feat(rust): ...`, `fix(server): ...`, `feat(ui): ...`, `test: ...`, `docs: ...`).
3. **Keep Rust & JS parity**: any new Rust sidecar command must have a matching pure-JS fallback in `server/rust-bridge.mjs` and a test in `test/teammates.test.mjs`.
4. **Never commit secrets, `data/`, `bin/`, or `rust-core/target/`**.
5. Ensure `npm run build && npm test` passes cleanly before opening your PR.
