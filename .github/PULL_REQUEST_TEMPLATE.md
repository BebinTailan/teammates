## Summary

<!-- Briefly describe what this PR changes and why. -->

## Type of Change

- [ ] `feat`: New feature or optimization
- [ ] `fix`: Bug fix
- [ ] `perf`: Performance or token/quota efficiency improvement
- [ ] `docs`: Documentation / README / benchmarks
- [ ] `chore` / `ci`: Tooling, tests, or CI workflow

## Verification Checklist

- [ ] `npm run build` succeeds (Rust release binary + UI bundle)
- [ ] `npm test` passes (`cargo test` + `node --test`)
- [ ] Rust/JS fallback parity preserved (if modifying `rust-core/`)
- [ ] No secrets, `data/`, `bin/`, or `target/` artifacts committed
