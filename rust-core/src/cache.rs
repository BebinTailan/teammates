//! Content-addressed SHA-256 disk response cache with TTL, atomic writes, and savings ledger.

use crate::json::{self, JsonValue};
use crate::sha256::sha256_hex;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const CACHE_SCHEMA_VERSION: &str = "v10-cache-1";
const MAX_CACHE_ENTRIES: usize = 250;

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn compute_cache_key(
    provider: &str,
    model: &str,
    effort: &str,
    role_header: &str,
    prompt: &str,
    context_hash: &str,
    workspace_fp: &str,
) -> String {
    let norm_prompt = prompt.split_whitespace().collect::<Vec<_>>().join(" ");
    let material = format!(
        "{}|{}|{}|{}|{}|{}|{}",
        CACHE_SCHEMA_VERSION,
        provider.trim().to_lowercase(),
        model.trim().to_lowercase(),
        effort.trim().to_lowercase(),
        sha256_hex(role_header.trim().as_bytes()),
        sha256_hex(norm_prompt.as_bytes()),
        format!("{}::{}", context_hash.trim(), workspace_fp.trim())
    );
    sha256_hex(material.as_bytes())
}

fn cache_file(cache_dir: &Path, key: &str) -> PathBuf {
    let safe: String = key.chars().filter(|c| c.is_ascii_hexdigit()).take(64).collect();
    cache_dir.join(format!("{}.json", safe))
}

#[derive(Debug, Clone)]
pub struct CacheHit {
    pub text: String,
    pub actual_model: String,
    pub saved_tokens: u64,
    pub age_secs: u64,
    pub hit_count: u64,
}

pub fn cache_get(cache_dir: &Path, key: &str) -> Option<CacheHit> {
    let path = cache_file(cache_dir, key);
    let raw = fs::read_to_string(&path).ok()?;
    let val = json::parse(&raw).ok()?;
    let now = now_secs();
    let expires_at = val.get("expiresAt").and_then(|v| v.as_u64()).unwrap_or(0);
    if expires_at <= now {
        let _ = fs::remove_file(&path);
        return None;
    }
    let text = val.get("text")?.as_str()?.to_string();
    let actual_model = val
        .get("actualModel")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let saved_tokens = val.get("totalTokens").and_then(|v| v.as_u64()).unwrap_or(0);
    let created_at = val.get("createdAt").and_then(|v| v.as_u64()).unwrap_or(now);
    let hits = val.get("hits").and_then(|v| v.as_u64()).unwrap_or(0) + 1;

    // Update hit counter & lastAccess atomically (best-effort)
    let updated = json::obj(vec![
        ("schema", JsonValue::String(CACHE_SCHEMA_VERSION.to_string())),
        ("key", JsonValue::String(key.to_string())),
        ("text", JsonValue::String(text.clone())),
        ("actualModel", JsonValue::String(actual_model.clone())),
        ("totalTokens", JsonValue::Number(saved_tokens as f64)),
        ("createdAt", JsonValue::Number(created_at as f64)),
        ("lastAccess", JsonValue::Number(now as f64)),
        ("expiresAt", JsonValue::Number(expires_at as f64)),
        ("hits", JsonValue::Number(hits as f64)),
    ]);
    let _ = atomic_write(&path, &updated.to_json_string());

    Some(CacheHit {
        text,
        actual_model,
        saved_tokens,
        age_secs: now.saturating_sub(created_at),
        hit_count: hits,
    })
}

pub fn cache_put(
    cache_dir: &Path,
    key: &str,
    text: &str,
    actual_model: &str,
    total_tokens: u64,
    ttl_secs: u64,
) -> bool {
    if text.trim().is_empty() || ttl_secs == 0 {
        return false;
    }
    if fs::create_dir_all(cache_dir).is_err() {
        return false;
    }
    let now = now_secs();
    let entry = json::obj(vec![
        ("schema", JsonValue::String(CACHE_SCHEMA_VERSION.to_string())),
        ("key", JsonValue::String(key.to_string())),
        ("text", JsonValue::String(text.to_string())),
        ("actualModel", JsonValue::String(actual_model.to_string())),
        ("totalTokens", JsonValue::Number(total_tokens as f64)),
        ("createdAt", JsonValue::Number(now as f64)),
        ("lastAccess", JsonValue::Number(now as f64)),
        ("expiresAt", JsonValue::Number(now.saturating_add(ttl_secs) as f64)),
        ("hits", JsonValue::Number(0.0)),
    ]);
    let path = cache_file(cache_dir, key);
    let ok = atomic_write(&path, &entry.to_json_string()).is_ok();
    if ok {
        prune_lru(cache_dir);
    }
    ok
}

pub fn cache_clear(cache_dir: &Path) -> usize {
    let Ok(entries) = fs::read_dir(cache_dir) else {
        return 0;
    };
    let mut removed = 0usize;
    for e in entries.flatten() {
        let p = e.path();
        if p.extension().and_then(|s| s.to_str()) == Some("json") && fs::remove_file(&p).is_ok() {
            removed += 1;
        }
    }
    removed
}

pub fn cache_stats(cache_dir: &Path) -> (usize, u64, u64) {
    let Ok(entries) = fs::read_dir(cache_dir) else {
        return (0, 0, 0);
    };
    let now = now_secs();
    let mut count = 0usize;
    let mut total_hits = 0u64;
    let mut total_bytes = 0u64;
    for e in entries.flatten() {
        let p = e.path();
        if p.extension().and_then(|s| s.to_str()) != Some("json") {
            continue;
        }
        if let Ok(raw) = fs::read_to_string(&p) {
            total_bytes += raw.len() as u64;
            if let Ok(v) = json::parse(&raw) {
                let exp = v.get("expiresAt").and_then(|x| x.as_u64()).unwrap_or(0);
                if exp > now {
                    count += 1;
                    total_hits += v.get("hits").and_then(|x| x.as_u64()).unwrap_or(0);
                } else {
                    let _ = fs::remove_file(&p);
                }
            }
        }
    }
    (count, total_hits, total_bytes)
}

fn atomic_write(path: &Path, content: &str) -> std::io::Result<()> {
    let pid = std::process::id();
    let ts = now_secs();
    let tmp = path.with_extension(format!("json.{}.{}.tmp", pid, ts));
    fs::write(&tmp, content.as_bytes())?;
    if fs::rename(&tmp, path).is_err() {
        fs::write(path, content.as_bytes())?;
        let _ = fs::remove_file(&tmp);
    }
    Ok(())
}

fn prune_lru(cache_dir: &Path) {
    let Ok(entries) = fs::read_dir(cache_dir) else {
        return;
    };
    let mut files: Vec<(PathBuf, u64)> = Vec::new();
    for e in entries.flatten() {
        let p = e.path();
        if p.extension().and_then(|s| s.to_str()) != Some("json") {
            continue;
        }
        let mtime = e
            .metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        files.push((p, mtime));
    }
    if files.len() > MAX_CACHE_ENTRIES {
        files.sort_by_key(|(_, ts)| *ts);
        let to_drop = files.len() - MAX_CACHE_ENTRIES;
        for (p, _) in files.into_iter().take(to_drop) {
            let _ = fs::remove_file(p);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn put_get_and_clear_cache() {
        let dir = std::env::temp_dir().join(format!("tm-cache-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let key = compute_cache_key("chatgpt", "gpt-6.3-astra", "medium", "role", "hello   world", "ctx1", "fp1");
        let key2 = compute_cache_key("chatgpt", "gpt-6.3-astra", "medium", "role", "hello world", "ctx1", "fp1");
        assert_eq!(key, key2);

        assert!(cache_put(&dir, &key, "Cached answer", "gpt-6.3-astra", 1200, 300));
        let hit = cache_get(&dir, &key).expect("expected cache hit");
        assert_eq!(hit.text, "Cached answer");
        assert_eq!(hit.saved_tokens, 1200);
        assert_eq!(hit.hit_count, 1);

        let (cnt, hits, _) = cache_stats(&dir);
        assert_eq!(cnt, 1);
        assert_eq!(hits, 1);
        assert_eq!(cache_clear(&dir), 1);
        let _ = fs::remove_dir_all(&dir);
    }
}
