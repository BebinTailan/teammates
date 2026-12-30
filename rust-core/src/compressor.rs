//! Context compression, deduplication, and BM25 token-budget packer.
//! Keeps selected chunks in deterministic source order to maximize LLM prompt-cache hits.

use crate::sha256::sha256_hex;
use crate::tokenizer::estimate_tokens;
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone)]
pub struct ContextSection {
    pub _id: String,
    pub text: String,
    pub priority: u8, // 0=normal, 1=high, 2=pinned (always included if fits)
}

#[derive(Debug, Clone)]
pub struct PackedResult {
    pub packed_text: String,
    pub raw_tokens: usize,
    pub packed_tokens: usize,
    pub saved_tokens: usize,
    pub compression_pct: f64,
    pub kept_sections: usize,
    pub dropped_sections: usize,
    pub deduped_chunks: usize,
}

pub fn strip_ansi_and_noise(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == 0x1B && i + 1 < bytes.len() && bytes[i + 1] == b'[' {
            i += 2;
            while i < bytes.len() && !(0x40..=0x7E).contains(&bytes[i]) {
                i += 1;
            }
            if i < bytes.len() {
                i += 1;
            }
        } else {
            // Safe UTF-8 step
            let ch = input[i..].chars().next().unwrap();
            out.push(ch);
            i += ch.len_utf8();
        }
    }

    // Collapse 3+ blank lines to 1 blank line and trim trailing spaces per line
    let mut cleaned = String::with_capacity(out.len());
    let mut blank_run = 0usize;
    for line in out.lines() {
        let trimmed_end = line.trim_end();
        if trimmed_end.is_empty() {
            blank_run += 1;
            if blank_run <= 1 {
                cleaned.push('\n');
            }
        } else {
            blank_run = 0;
            // Collapse ultra-long minified / base64 / lockfile integrity lines
            if trimmed_end.len() > 600 && !trimmed_end.contains(' ') {
                cleaned.push_str(&trimmed_end[..120]);
                cleaned.push_str("…[trimmed-blob]");
            } else {
                cleaned.push_str(trimmed_end);
            }
            cleaned.push('\n');
        }
    }
    cleaned.trim().to_string()
}

fn tokenize_terms(text: &str) -> Vec<String> {
    let mut terms = Vec::new();
    let mut cur = String::new();
    for ch in text.chars() {
        if ch.is_alphanumeric() || ch == '_' {
            for lc in ch.to_lowercase() {
                cur.push(lc);
            }
        } else if !cur.is_empty() {
            if cur.len() >= 2 {
                terms.push(std::mem::take(&mut cur));
            } else {
                cur.clear();
            }
        }
    }
    if cur.len() >= 2 {
        terms.push(cur);
    }
    terms
}

fn split_into_chunks(text: &str, max_chunk_chars: usize, seen_paras: &mut HashSet<String>, deduped: &mut usize) -> Vec<String> {
    let mut chunks = Vec::new();
    let mut current = String::new();

    for para in text.split("\n\n") {
        let p = para.trim();
        if p.is_empty() {
            continue;
        }
        let para_norm: String = p.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase();
        let para_hash = sha256_hex(para_norm.as_bytes());
        if !seen_paras.insert(para_hash) {
            *deduped += 1;
            continue;
        }
        if p.len() > max_chunk_chars {
            if !current.is_empty() {
                chunks.push(std::mem::take(&mut current));
            }
            // Split large paragraph on line boundaries
            let mut sub = String::new();
            for line in p.lines() {
                if !sub.is_empty() && sub.len() + line.len() + 1 > max_chunk_chars {
                    chunks.push(std::mem::take(&mut sub));
                }
                if !sub.is_empty() {
                    sub.push('\n');
                }
                sub.push_str(line);
            }
            if !sub.is_empty() {
                chunks.push(sub);
            }
        } else if !current.is_empty() && current.len() + p.len() + 2 > max_chunk_chars {
            chunks.push(std::mem::take(&mut current));
            current.push_str(p);
        } else {
            if !current.is_empty() {
                current.push_str("\n\n");
            }
            current.push_str(p);
        }
    }
    if !current.is_empty() {
        chunks.push(current);
    }
    chunks
}

pub fn pack_context(
    prompt: &str,
    sections: &[ContextSection],
    max_tokens: usize,
    aggressiveness: &str,
    calibration: f64,
) -> PackedResult {
    let raw_total: usize = sections
        .iter()
        .map(|s| estimate_tokens(&s.text, calibration))
        .sum();

    if sections.is_empty() || raw_total == 0 {
        return PackedResult {
            packed_text: String::new(),
            raw_tokens: 0,
            packed_tokens: 0,
            saved_tokens: 0,
            compression_pct: 0.0,
            kept_sections: 0,
            dropped_sections: 0,
            deduped_chunks: 0,
        };
    }

    let chunk_limit = match aggressiveness {
        "aggressive" => 700,
        "off" => 4000,
        _ => 1200,
    };
    let effective_budget = match aggressiveness {
        "aggressive" => ((max_tokens as f64) * 0.65).max(300.0) as usize,
        "off" => max_tokens.max(raw_total),
        _ => max_tokens.max(400),
    };

    // Flatten into deduplicated chunks preserving original order index
    struct Chunk {
        orig_idx: usize,
        priority: u8,
        text: String,
        tokens: usize,
        terms: Vec<String>,
        term_set: HashSet<String>,
    }

    let mut seen_hashes: HashSet<String> = HashSet::new();
    let mut seen_paras: HashSet<String> = HashSet::new();
    let mut chunks: Vec<Chunk> = Vec::new();
    let mut deduped = 0usize;
    let mut orig_idx = 0usize;

    for sec in sections {
        let cleaned = strip_ansi_and_noise(&sec.text);
        if cleaned.is_empty() {
            continue;
        }
        for part in split_into_chunks(&cleaned, chunk_limit, &mut seen_paras, &mut deduped) {
            let norm: String = part
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
                .to_lowercase();
            let h = sha256_hex(norm.as_bytes());
            if !seen_hashes.insert(h) {
                deduped += 1;
                continue;
            }
            let tokens = estimate_tokens(&part, calibration);
            let terms = tokenize_terms(&part);
            let term_set: HashSet<String> = terms.iter().cloned().collect();
            chunks.push(Chunk {
                orig_idx,
                priority: sec.priority,
                text: part,
                tokens,
                terms,
                term_set,
            });
            orig_idx += 1;
        }
    }

    if chunks.is_empty() {
        return PackedResult {
            packed_text: String::new(),
            raw_tokens: raw_total,
            packed_tokens: 0,
            saved_tokens: raw_total,
            compression_pct: 100.0,
            kept_sections: 0,
            dropped_sections: 0,
            deduped_chunks: deduped,
        };
    }

    // BM25 scoring against query prompt
    let query_terms: Vec<String> = tokenize_terms(prompt);
    let n_docs = chunks.len() as f64;
    let avg_dl = (chunks.iter().map(|c| c.terms.len()).sum::<usize>() as f64 / n_docs).max(1.0);

    let mut df: HashMap<&str, usize> = HashMap::new();
    for c in &chunks {
        for t in &c.term_set {
            *df.entry(t.as_str()).or_insert(0) += 1;
        }
    }

    let k1 = 1.5_f64;
    let b = 0.75_f64;

    let mut scored: Vec<(usize, f64)> = Vec::with_capacity(chunks.len());
    for (idx, c) in chunks.iter().enumerate() {
        let mut tf_map: HashMap<&str, usize> = HashMap::new();
        for t in &c.terms {
            *tf_map.entry(t.as_str()).or_insert(0) += 1;
        }
        let dl = c.terms.len() as f64;
        let mut bm25 = 0.0_f64;
        for qt in &query_terms {
            if let Some(&tf_u) = tf_map.get(qt.as_str()) {
                let df_u = *df.get(qt.as_str()).unwrap_or(&1) as f64;
                let idf = ((n_docs - df_u + 0.5) / (df_u + 0.5) + 1.0).ln().max(0.05);
                let tf = tf_u as f64;
                bm25 += idf * (tf * (k1 + 1.0)) / (tf + k1 * (1.0 - b + b * dl / avg_dl));
            }
        }
        let priority_boost = match c.priority {
            2 => 1000.0,
            1 => 8.0,
            _ => 0.0,
        };
        // Score density: relevance per log-token cost so crisp, high-signal chunks win
        let density = (bm25 + 0.5 + priority_boost) / (1.0 + (c.tokens as f64).ln().max(0.5));
        scored.push((idx, density));
    }

    scored.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

    // Greedy selection with:
    // 1) Reserved budget pass for priority==2 pinned/critical sections (git diffs, ADRs)
    // 2) BM25 relevance x novelty pass for remaining budget
    let mut selected_indices: Vec<usize> = Vec::new();
    let mut selected_set: HashSet<usize> = HashSet::new();
    let mut covered_terms: HashSet<String> = HashSet::new();
    let mut used_tokens = 0usize;

    let pinned_budget_cap = ((effective_budget as f64) * 0.65).max(200.0) as usize;
    for (idx, _base_score) in &scored {
        let c = &chunks[*idx];
        if c.priority < 2 {
            continue;
        }
        if used_tokens + c.tokens <= pinned_budget_cap || selected_indices.is_empty() {
            selected_indices.push(*idx);
            selected_set.insert(*idx);
            used_tokens = used_tokens.saturating_add(c.tokens);
            for t in &c.term_set {
                covered_terms.insert(t.clone());
            }
        }
    }

    for (idx, _base_score) in &scored {
        if selected_set.contains(idx) {
            continue;
        }
        let c = &chunks[*idx];
        if used_tokens + c.tokens > effective_budget {
            continue;
        }
        // Check overlap novelty for non-pinned chunks in balanced/aggressive mode
        if c.priority < 2 && aggressiveness != "off" && !c.term_set.is_empty() && !covered_terms.is_empty() {
            let overlap = c.term_set.iter().filter(|t| covered_terms.contains(*t)).count();
            let ratio = (overlap as f64) / (c.term_set.len() as f64);
            let max_overlap = if aggressiveness == "aggressive" { 0.72 } else { 0.86 };
            if ratio > max_overlap {
                deduped += 1;
                continue;
            }
        }
        selected_indices.push(*idx);
        selected_set.insert(*idx);
        used_tokens += c.tokens;
        for t in &c.term_set {
            covered_terms.insert(t.clone());
        }
    }

    // CRITICAL: Restore deterministic original order to maximize LLM prompt-cache prefix reuse!
    selected_indices.sort_by_key(|&i| chunks[i].orig_idx);

    let mut packed_parts: Vec<String> = Vec::with_capacity(selected_indices.len());
    for &i in &selected_indices {
        let txt = &chunks[i].text;
        if estimate_tokens(txt, calibration) > effective_budget && selected_indices.len() == 1 {
            let char_cap = (effective_budget * 3).min(txt.len());
            let safe_end = txt
                .char_indices()
                .take_while(|(byte_i, _)| *byte_i <= char_cap)
                .last()
                .map(|(byte_i, ch)| byte_i + ch.len_utf8())
                .unwrap_or(txt.len());
            packed_parts.push(format!("{}…", &txt[..safe_end]));
        } else {
            packed_parts.push(txt.clone());
        }
    }

    let packed_text = packed_parts.join("\n\n");
    let packed_tokens = estimate_tokens(&packed_text, calibration);
    let saved_tokens = raw_total.saturating_sub(packed_tokens);
    let compression_pct = if raw_total > 0 {
        ((saved_tokens as f64) * 100.0 / (raw_total as f64) * 10.0).round() / 10.0
    } else {
        0.0
    };

    PackedResult {
        packed_text,
        raw_tokens: raw_total,
        packed_tokens,
        saved_tokens,
        compression_pct,
        kept_sections: selected_indices.len(),
        dropped_sections: chunks.len().saturating_sub(selected_indices.len()),
        deduped_chunks: deduped,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deduplicates_and_packs_relevant_chunks() {
        let sections = vec![
            ContextSection {
                _id: "s1".into(),
                text: "Rust BM25 packer optimizes token budget for Claude Lite.\n\nDuplicate block.\n\nDuplicate block.".into(),
                priority: 1,
            },
            ContextSection {
                _id: "s2".into(),
                text: "Unrelated weather forecast about sunny beaches in Mallorca ".repeat(30),
                priority: 0,
            },
            ContextSection {
                _id: "s3".into(),
                text: "SHA-256 cache prevents redundant CLI calls and saves 5h quota.".into(),
                priority: 0,
            },
        ];
        let res = pack_context("optimize Claude token budget and SHA-256 cache", &sections, 80, "balanced", 1.0);
        assert!(res.packed_text.contains("BM25"));
        assert!(res.packed_text.contains("SHA-256"));
        assert!(res.deduped_chunks >= 1);
        assert!(res.saved_tokens > 0);
        assert!(res.packed_tokens <= 90);
    }

    #[test]
    fn strips_ansi_escapes() {
        let s = "\x1b[31mError:\x1b[0m quota\n\n\n\nline2   ";
        assert_eq!(strip_ansi_and_noise(s), "Error: quota\n\nline2");
    }
}
