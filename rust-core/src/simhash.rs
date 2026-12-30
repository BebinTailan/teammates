//! 64-bit deterministic SimHash, Hamming distance, Jaccard similarity,
//! and polarity/negation safety guard for advisory near-duplicate cache matching.

use std::collections::HashSet;

const NEGATION_WORDS: &[&str] = &[
    "no", "not", "never", "without", "dont", "don't", "remove", "delete", "disable", "drop",
    "revert", "undo", "ne", "pas", "jamais", "sans", "supprime", "retire", "desactive", "désactive",
];

fn fnv1a_64(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

pub fn tokenize_shingles(text: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut cur = String::new();
    for ch in text.chars() {
        if ch.is_alphanumeric() || ch == '_' || ch == '\'' {
            for lc in ch.to_lowercase() {
                cur.push(lc);
            }
        } else if !cur.is_empty() {
            if cur.len() >= 2 {
                words.push(std::mem::take(&mut cur));
            } else {
                cur.clear();
            }
        }
    }
    if cur.len() >= 2 {
        words.push(cur);
    }

    let mut shingles = Vec::with_capacity(words.len() * 2);
    for w in &words {
        shingles.push(w.clone());
    }
    for pair in words.windows(2) {
        shingles.push(format!("{} {}", pair[0], pair[1]));
    }
    shingles
}

pub fn simhash64(text: &str) -> u64 {
    let shingles = tokenize_shingles(text);
    if shingles.is_empty() {
        return 0;
    }
    let mut acc = [0i32; 64];
    for sh in shingles {
        let h = fnv1a_64(sh.as_bytes());
        for bit in 0..64 {
            if (h >> bit) & 1 == 1 {
                acc[bit] += 1;
            } else {
                acc[bit] -= 1;
            }
        }
    }
    let mut out = 0u64;
    for bit in 0..64 {
        if acc[bit] > 0 {
            out |= 1u64 << bit;
        }
    }
    out
}

pub fn hamming_distance(a: u64, b: u64) -> u32 {
    (a ^ b).count_ones()
}

pub fn jaccard_similarity(a: &str, b: &str) -> f64 {
    let sa: HashSet<String> = tokenize_shingles(a).into_iter().collect();
    let sb: HashSet<String> = tokenize_shingles(b).into_iter().collect();
    if sa.is_empty() && sb.is_empty() {
        return 1.0;
    }
    if sa.is_empty() || sb.is_empty() {
        return 0.0;
    }
    let inter = sa.intersection(&sb).count() as f64;
    let union = sa.union(&sb).count() as f64;
    if union == 0.0 { 0.0 } else { inter / union }
}

/// Guards against dangerous near-duplicate false positives where negations,
/// numeric constraints, or file paths differ (e.g. "add auth" vs "remove auth").
pub fn polarity_and_constraints_compatible(a: &str, b: &str) -> bool {
    let extract_markers = |s: &str| -> (HashSet<String>, HashSet<String>) {
        let mut negs = HashSet::new();
        let mut nums = HashSet::new();
        for tok in s.split(|c: char| !c.is_alphanumeric() && c != '_' && c != '\'' && c != '.' && c != '/') {
            let low = tok.to_lowercase();
            if low.is_empty() {
                continue;
            }
            if NEGATION_WORDS.contains(&low.as_str()) {
                negs.insert(low.clone());
            }
            if low.chars().any(|c| c.is_ascii_digit()) || low.contains('/') {
                nums.insert(low);
            }
        }
        (negs, nums)
    };
    let (neg_a, num_a) = extract_markers(a);
    let (neg_b, num_b) = extract_markers(b);
    neg_a == neg_b && num_a == num_b
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn similar_prompts_match_and_opposite_polarity_is_blocked() {
        let p1 = "Optimize Rust BM25 context packer and token budget for Teammates";
        let p2 = "Optimize the Rust BM25 context packer and token budget for Teammates";
        let d = hamming_distance(simhash64(p1), simhash64(p2));
        let j = jaccard_similarity(p1, p2);
        assert!(d <= 8, "hamming={}", d);
        assert!(j >= 0.65, "jaccard={}", j);
        assert!(polarity_and_constraints_compatible(p1, p2));

        let add_auth = "Add authentication check on admin endpoint";
        let rem_auth = "Remove authentication check on admin endpoint";
        assert!(!polarity_and_constraints_compatible(add_auth, rem_auth));

        let n1 = "Set timeout to 30 seconds";
        let n2 = "Set timeout to 90 seconds";
        assert!(!polarity_and_constraints_compatible(n1, n2));
    }
}
