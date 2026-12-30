//! teammates-core — Zero-dependency Rust optimization sidecar for Teammates v10.0.0.
//! Supports both one-shot CLI subcommands and persistent JSON-lines stdio daemon (`serve`).

mod cache;
mod compressor;
mod json;
mod router;
mod scanner;
mod sha256;
mod simhash;
mod tokenizer;

use crate::compressor::ContextSection;
use crate::json::{obj, JsonValue};
use crate::router::RouteRequest;
use std::io::{self, BufRead, Write};
use std::path::Path;
use std::time::Instant;

const CORE_VERSION: &str = "10.4.0";

fn handle_command(cmd: &str, params: &JsonValue) -> Result<JsonValue, String> {
    let t0 = Instant::now();
    let res = match cmd {
        "ping" | "hello" => Ok(obj(vec![
            ("engine", JsonValue::String("teammates-core-rust".to_string())),
            ("version", JsonValue::String(CORE_VERSION.to_string())),
            ("ok", JsonValue::Bool(true)),
        ])),

        "estimate_tokens" => {
            let text = params.get("text").and_then(|v| v.as_str()).unwrap_or("");
            let cal = params.get("calibration").and_then(|v| v.as_f64()).unwrap_or(1.0);
            let tokens = tokenizer::estimate_tokens(text, cal);
            Ok(obj(vec![
                ("tokens", JsonValue::Number(tokens as f64)),
                ("chars", JsonValue::Number(text.chars().count() as f64)),
                ("bytes", JsonValue::Number(text.len() as f64)),
            ]))
        }

        "pack_context" => {
            let prompt = params.get("prompt").and_then(|v| v.as_str()).unwrap_or("");
            let max_tokens = params.get("maxTokens").and_then(|v| v.as_usize()).unwrap_or(3000);
            let aggressiveness = params
                .get("aggressiveness")
                .and_then(|v| v.as_str())
                .unwrap_or("balanced");
            let cal = params.get("calibration").and_then(|v| v.as_f64()).unwrap_or(1.0);

            let mut sections = Vec::new();
            if let Some(arr) = params.get("sections").and_then(|v| v.as_array()) {
                for (i, item) in arr.iter().enumerate() {
                    let id = item
                        .get("id")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| format!("sec-{}", i));
                    let text = item
                        .get("text")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    let priority = item
                        .get("priority")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0)
                        .min(2) as u8;
                    sections.push(ContextSection { _id: id, text, priority });
                }
            }

            let packed = compressor::pack_context(prompt, &sections, max_tokens, aggressiveness, cal);
            let hash = sha256::sha256_hex(packed.packed_text.as_bytes());
            Ok(obj(vec![
                ("packedText", JsonValue::String(packed.packed_text)),
                ("packedHash", JsonValue::String(hash[..24].to_string())),
                ("rawTokens", JsonValue::Number(packed.raw_tokens as f64)),
                ("packedTokens", JsonValue::Number(packed.packed_tokens as f64)),
                ("savedTokens", JsonValue::Number(packed.saved_tokens as f64)),
                ("compressionPct", JsonValue::Number(packed.compression_pct)),
                ("keptSections", JsonValue::Number(packed.kept_sections as f64)),
                ("droppedSections", JsonValue::Number(packed.dropped_sections as f64)),
                ("dedupedChunks", JsonValue::Number(packed.deduped_chunks as f64)),
            ]))
        }

        "scan_workspace" => {
            let cwd = params.get("cwd").and_then(|v| v.as_str()).unwrap_or("");
            let max_files = params.get("maxFiles").and_then(|v| v.as_usize()).unwrap_or(180);
            let max_depth = params.get("maxDepth").and_then(|v| v.as_usize()).unwrap_or(4);
            let scan = scanner::scan_workspace(cwd, max_files, max_depth);
            let langs = scan
                .languages
                .into_iter()
                .map(|(k, v)| (k, JsonValue::Number(v as f64)))
                .collect();
            Ok(obj(vec![
                ("fingerprint", JsonValue::String(scan.fingerprint)),
                ("fileCount", JsonValue::Number(scan.file_count as f64)),
                ("symbolsExtracted", JsonValue::Number(scan.symbols_extracted as f64)),
                ("languages", JsonValue::Object(langs)),
                ("compactMap", JsonValue::String(scan.compact_map)),
            ]))
        }

        "cache_key" => {
            let key = cache::compute_cache_key(
                params.get("provider").and_then(|v| v.as_str()).unwrap_or(""),
                params.get("model").and_then(|v| v.as_str()).unwrap_or(""),
                params.get("effort").and_then(|v| v.as_str()).unwrap_or(""),
                params.get("roleHeader").and_then(|v| v.as_str()).unwrap_or(""),
                params.get("prompt").and_then(|v| v.as_str()).unwrap_or(""),
                params.get("contextHash").and_then(|v| v.as_str()).unwrap_or(""),
                params.get("workspaceFp").and_then(|v| v.as_str()).unwrap_or(""),
            );
            Ok(obj(vec![("key", JsonValue::String(key))]))
        }

        "cache_get" => {
            let dir = params.get("cacheDir").and_then(|v| v.as_str()).unwrap_or("");
            let key = params.get("key").and_then(|v| v.as_str()).unwrap_or("");
            if dir.is_empty() || key.is_empty() {
                return Ok(obj(vec![("hit", JsonValue::Bool(false))]));
            }
            match cache::cache_get(Path::new(dir), key) {
                Some(hit) => Ok(obj(vec![
                    ("hit", JsonValue::Bool(true)),
                    ("text", JsonValue::String(hit.text)),
                    ("actualModel", JsonValue::String(hit.actual_model)),
                    ("savedTokens", JsonValue::Number(hit.saved_tokens as f64)),
                    ("ageSecs", JsonValue::Number(hit.age_secs as f64)),
                    ("hitCount", JsonValue::Number(hit.hit_count as f64)),
                ])),
                None => Ok(obj(vec![("hit", JsonValue::Bool(false))])),
            }
        }

        "cache_put" => {
            let dir = params.get("cacheDir").and_then(|v| v.as_str()).unwrap_or("");
            let key = params.get("key").and_then(|v| v.as_str()).unwrap_or("");
            let text = params.get("text").and_then(|v| v.as_str()).unwrap_or("");
            let model = params.get("actualModel").and_then(|v| v.as_str()).unwrap_or("");
            let total_tokens = params.get("totalTokens").and_then(|v| v.as_u64()).unwrap_or(0);
            let ttl_secs = params.get("ttlSecs").and_then(|v| v.as_u64()).unwrap_or(1800);
            let provider = params.get("provider").and_then(|v| v.as_str()).unwrap_or("");
            let ws_fp = params.get("workspaceFp").and_then(|v| v.as_str()).unwrap_or("");
            let prompt = params.get("prompt").and_then(|v| v.as_str()).unwrap_or("");
            let stored = !dir.is_empty()
                && !key.is_empty()
                && cache::cache_put(
                    Path::new(dir),
                    key,
                    text,
                    model,
                    total_tokens,
                    ttl_secs,
                    Some((provider, ws_fp, prompt)),
                );
            Ok(obj(vec![("stored", JsonValue::Bool(stored))]))
        }

        "cache_find_similar" => {
            let dir = params.get("cacheDir").and_then(|v| v.as_str()).unwrap_or("");
            let provider = params.get("provider").and_then(|v| v.as_str()).unwrap_or("");
            let ws_fp = params.get("workspaceFp").and_then(|v| v.as_str()).unwrap_or("");
            let prompt = params.get("prompt").and_then(|v| v.as_str()).unwrap_or("");
            if dir.is_empty() || prompt.is_empty() {
                return Ok(obj(vec![("found", JsonValue::Bool(false))]));
            }
            match cache::cache_find_similar(Path::new(dir), provider, ws_fp, prompt) {
                Some(hit) => Ok(obj(vec![
                    ("found", JsonValue::Bool(true)),
                    ("key", JsonValue::String(hit.key)),
                    ("similarityPct", JsonValue::Number(hit.similarity_pct as f64)),
                    ("hamming", JsonValue::Number(hit.hamming as f64)),
                    ("actualModel", JsonValue::String(hit.actual_model)),
                    ("savedTokens", JsonValue::Number(hit.saved_tokens as f64)),
                    ("promptPreview", JsonValue::String(hit.prompt_preview)),
                ])),
                None => Ok(obj(vec![("found", JsonValue::Bool(false))])),
            }
        }

        "simhash" => {
            let a = params.get("text").and_then(|v| v.as_str()).unwrap_or("");
            let b = params.get("other").and_then(|v| v.as_str()).unwrap_or("");
            let ha = simhash::simhash64(a);
            if b.is_empty() {
                Ok(obj(vec![("simhash", JsonValue::String(format!("{:016x}", ha)))]))
            } else {
                let hb = simhash::simhash64(b);
                let dist = simhash::hamming_distance(ha, hb);
                let jacc = simhash::jaccard_similarity(a, b);
                let safe = simhash::polarity_and_constraints_compatible(a, b);
                Ok(obj(vec![
                    ("simhashA", JsonValue::String(format!("{:016x}", ha))),
                    ("simhashB", JsonValue::String(format!("{:016x}", hb))),
                    ("hamming", JsonValue::Number(dist as f64)),
                    ("jaccard", JsonValue::Number((jacc * 1000.0).round() / 1000.0)),
                    ("polaritySafe", JsonValue::Bool(safe)),
                ]))
            }
        }

        "cache_clear" => {
            let dir = params.get("cacheDir").and_then(|v| v.as_str()).unwrap_or("");
            let removed = if dir.is_empty() {
                0
            } else {
                cache::cache_clear(Path::new(dir))
            };
            Ok(obj(vec![("removed", JsonValue::Number(removed as f64))]))
        }

        "cache_stats" => {
            let dir = params.get("cacheDir").and_then(|v| v.as_str()).unwrap_or("");
            let (entries, hits, bytes) = if dir.is_empty() {
                (0, 0, 0)
            } else {
                cache::cache_stats(Path::new(dir))
            };
            Ok(obj(vec![
                ("entries", JsonValue::Number(entries as f64)),
                ("hits", JsonValue::Number(hits as f64)),
                ("bytes", JsonValue::Number(bytes as f64)),
            ]))
        }

        "route" => {
            let req = RouteRequest {
                prompt: params.get("prompt").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                strategy: params
                    .get("strategy")
                    .and_then(|v| v.as_str())
                    .unwrap_or("smart_balance")
                    .to_string(),
                claude_lite_enabled: params
                    .get("claudeLiteEnabled")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
                claude_max_tier: params
                    .get("claudeMaxTier")
                    .and_then(|v| v.as_str())
                    .unwrap_or("haiku")
                    .to_string(),
                claude_max_share_pct: params
                    .get("claudeMaxSharePct")
                    .and_then(|v| v.as_usize())
                    .unwrap_or(20),
                chatgpt_pressure_pct: params
                    .get("chatgptPressurePct")
                    .and_then(|v| v.as_usize())
                    .unwrap_or(0),
                claude_pressure_pct: params
                    .get("claudePressurePct")
                    .and_then(|v| v.as_usize())
                    .unwrap_or(0),
                chatgpt_enabled: params
                    .get("chatgptEnabled")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true),
                claude_enabled: params
                    .get("claudeEnabled")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true),
                gemini_enabled: params
                    .get("geminiEnabled")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true),
                chatgpt_cooldown: params
                    .get("chatgptCooldown")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
                claude_cooldown: params
                    .get("claudeCooldown")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
                exec_mode: params
                    .get("execMode")
                    .and_then(|v| v.as_str())
                    .unwrap_or("auto")
                    .to_string(),
            };
            let d = router::solve_route(&req);
            Ok(obj(vec![
                ("resolvedExecMode", JsonValue::String(d.resolved_exec_mode)),
                ("primaryDomain", JsonValue::String(d.primary_domain)),
                ("secondaryDomain", JsonValue::String(d.secondary_domain)),
                ("complexity", JsonValue::String(d.complexity)),
                ("claudeAllowed", JsonValue::Bool(d.claude_allowed)),
                ("claudeMaxWorkers", JsonValue::Number(d.claude_max_workers as f64)),
                ("claudeTierCap", JsonValue::String(d.claude_tier_cap)),
                ("claudeBlockImplicitWake", JsonValue::Bool(d.claude_block_implicit_wake)),
                ("chatgptWorkers", JsonValue::Number(d.chatgpt_workers as f64)),
                (
                    "recommendedContextBudgetTokens",
                    JsonValue::Number(d.recommended_context_budget_tokens as f64),
                ),
                ("juryMode", JsonValue::String(d.jury_mode)),
                ("estimatedSavingsPct", JsonValue::Number(d.estimated_savings_pct as f64)),
                ("rationale", JsonValue::String(d.rationale)),
            ]))
        }

        _ => Err(format!("Unknown command: {}", cmd)),
    };

    let elapsed_us = t0.elapsed().as_micros() as u64;
    match res {
        Ok(mut val) => {
            if let JsonValue::Object(ref mut map) = val {
                map.insert("elapsedUs".to_string(), JsonValue::Number(elapsed_us as f64));
            }
            Ok(val)
        }
        Err(e) => Err(e),
    }
}

fn run_serve_loop() {
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());

    for line_res in stdin.lock().lines() {
        let Ok(line) = line_res else {
            break; // Clean exit on EOF
        };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let resp = match json::parse(trimmed) {
            Ok(req) => {
                let id = req.get("id").cloned().unwrap_or(JsonValue::Null);
                let cmd = req.get("cmd").and_then(|v| v.as_str()).unwrap_or("");
                let params = req.get("params").cloned().unwrap_or_else(|| obj(vec![]));
                match handle_command(cmd, &params) {
                    Ok(result) => obj(vec![
                        ("id", id),
                        ("ok", JsonValue::Bool(true)),
                        ("result", result),
                    ]),
                    Err(msg) => obj(vec![
                        ("id", id),
                        ("ok", JsonValue::Bool(false)),
                        ("error", JsonValue::String(msg)),
                    ]),
                }
            }
            Err(e) => obj(vec![
                ("id", JsonValue::Null),
                ("ok", JsonValue::Bool(false)),
                ("error", JsonValue::String(e.to_string())),
            ]),
        };

        let _ = writeln!(out, "{}", resp.to_json_string());
        let _ = out.flush();
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() >= 2 && (args[1] == "--version" || args[1] == "version") {
        println!("teammates-core {}", CORE_VERSION);
        return;
    }
    if args.len() >= 2 && args[1] == "serve" {
        run_serve_loop();
        return;
    }

    // One-shot stdin JSON invocation: `teammates-core <cmd>` with JSON params on stdin
    if args.len() >= 2 {
        let cmd = &args[1];
        let mut buf = String::new();
        let _ = io::Read::read_to_string(&mut io::stdin(), &mut buf);
        let params = if buf.trim().is_empty() {
            obj(vec![])
        } else {
            match json::parse(buf.trim()) {
                Ok(v) => v,
                Err(e) => {
                    eprintln!("Invalid JSON params: {}", e);
                    std::process::exit(2);
                }
            }
        };
        match handle_command(cmd, &params) {
            Ok(v) => println!("{}", v.to_json_string()),
            Err(e) => {
                eprintln!("{}", e);
                std::process::exit(1);
            }
        }
        return;
    }

    eprintln!("Usage: teammates-core [version | serve | <cmd>]");
    std::process::exit(2);
}
