//! Fast, .gitignore-aware workspace scanner, content fingerprinter, and multi-language symbol map.

use crate::sha256::Sha256;
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

const IGNORED_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    "build",
    ".next",
    ".nuxt",
    ".venv",
    "venv",
    "__pycache__",
    ".cache",
    "coverage",
    "vendor",
    "data",
];

#[derive(Debug, Clone)]
pub struct WorkspaceScan {
    pub fingerprint: String,
    pub file_count: usize,
    pub languages: BTreeMap<String, usize>,
    pub compact_map: String,
    pub symbols_extracted: usize,
}

fn load_gitignore_names(root: &Path) -> HashSet<String> {
    let mut set = HashSet::new();
    let gi = root.join(".gitignore");
    if let Ok(raw) = fs::read_to_string(gi) {
        for line in raw.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with('!') {
                continue;
            }
            let clean = trimmed.trim_start_matches('/').trim_end_matches('/');
            if !clean.contains('*') && !clean.contains('/') && !clean.is_empty() {
                set.insert(clean.to_string());
            }
        }
    }
    set
}

fn lang_for_ext(ext: &str) -> Option<&'static str> {
    match ext {
        "rs" => Some("Rust"),
        "ts" | "tsx" => Some("TypeScript"),
        "js" | "mjs" | "cjs" | "jsx" => Some("JavaScript"),
        "py" => Some("Python"),
        "go" => Some("Go"),
        "java" => Some("Java"),
        "cs" => Some("C#"),
        "cpp" | "cc" | "h" | "hpp" => Some("C++"),
        "json" => Some("JSON"),
        "toml" | "yaml" | "yml" => Some("Config"),
        "md" => Some("Markdown"),
        "html" | "css" => Some("Web"),
        _ => None,
    }
}

fn extract_symbols(ext: &str, content: &str, max_syms: usize) -> Vec<String> {
    let mut syms = Vec::new();
    for line in content.lines().take(500) {
        if syms.len() >= max_syms {
            break;
        }
        let t = line.trim();
        if t.is_empty() || t.starts_with("//") || t.starts_with('#') || t.starts_with('*') {
            continue;
        }
        let candidate = match ext {
            "rs" => extract_after_keywords(t, &["pub fn ", "pub async fn ", "fn ", "pub struct ", "struct ", "pub enum ", "pub trait "]),
            "js" | "mjs" | "cjs" | "ts" | "tsx" | "jsx" => extract_after_keywords(
                t,
                &[
                    "export async function ",
                    "export function ",
                    "async function ",
                    "function ",
                    "export class ",
                    "class ",
                    "export interface ",
                    "export type ",
                ],
            ),
            "py" => extract_after_keywords(t, &["async def ", "def ", "class "]),
            "go" => extract_after_keywords(t, &["func ", "type "]),
            _ => None,
        };
        if let Some(name) = candidate {
            if !syms.contains(&name) {
                syms.push(name);
            }
        }
    }
    syms
}

fn extract_after_keywords(line: &str, prefixes: &[&str]) -> Option<String> {
    for p in prefixes {
        if let Some(rest) = line.strip_prefix(p) {
            let ident: String = rest
                .chars()
                .take_while(|c| c.is_alphanumeric() || *c == '_')
                .collect();
            if ident.len() >= 2 {
                return Some(ident);
            }
        }
    }
    None
}

pub fn scan_workspace(root_path: &str, max_files: usize, max_depth: usize) -> WorkspaceScan {
    let root = Path::new(root_path);
    if !root.exists() || !root.is_dir() {
        return WorkspaceScan {
            fingerprint: "missing".to_string(),
            file_count: 0,
            languages: BTreeMap::new(),
            compact_map: String::new(),
            symbols_extracted: 0,
        };
    }

    let gi_names = load_gitignore_names(root);
    let mut stack: Vec<(std::path::PathBuf, usize)> = vec![(root.to_path_buf(), 0)];
    let mut rel_files: Vec<(String, std::path::PathBuf, u64, u64)> = Vec::new();
    let mut languages: BTreeMap<String, usize> = BTreeMap::new();

    while let Some((dir, depth)) = stack.pop() {
        if depth > max_depth || rel_files.len() >= max_files {
            continue;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        let mut children: Vec<_> = entries.filter_map(|e| e.ok()).collect();
        children.sort_by_key(|e| e.file_name());

        for entry in children {
            if rel_files.len() >= max_files {
                break;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') && name != ".github" {
                continue;
            }
            if IGNORED_DIRS.contains(&name.as_str()) || gi_names.contains(&name) {
                continue;
            }
            let path = entry.path();
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if meta.is_dir() {
                if depth < max_depth {
                    stack.push((path, depth + 1));
                }
            } else if meta.is_file() {
                let rel = path
                    .strip_prefix(root)
                    .unwrap_or(&path)
                    .to_string_lossy()
                    .replace('\\', "/");
                let ext = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                if let Some(lang) = lang_for_ext(&ext) {
                    *languages.entry(lang.to_string()).or_insert(0) += 1;
                }
                let mtime = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                rel_files.push((rel, path, meta.len(), mtime));
            }
        }
    }

    rel_files.sort_by(|a, b| a.0.cmp(&b.0));

    let mut hasher = Sha256::new();
    let mut map_lines: Vec<String> = Vec::new();
    let mut symbols_extracted = 0usize;

    let lang_summary: Vec<String> = languages
        .iter()
        .map(|(k, v)| format!("{}:{}", k, v))
        .collect();
    map_lines.push(format!(
        "Repo Map ({} files | {}):",
        rel_files.len(),
        lang_summary.join(", ")
    ));

    for (rel, full_path, len, mtime) in &rel_files {
        hasher.update(rel.as_bytes());
        hasher.update(&len.to_le_bytes());
        hasher.update(&mtime.to_le_bytes());

        let ext = full_path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();

        if map_lines.len() <= 38 {
            if matches!(ext.as_str(), "rs" | "ts" | "tsx" | "js" | "mjs" | "py" | "go") && *len <= 250_000 {
                if let Ok(raw) = fs::read_to_string(full_path) {
                    let syms = extract_symbols(&ext, &raw, 8);
                    symbols_extracted += syms.len();
                    if !syms.is_empty() {
                        map_lines.push(format!("- {} [{}]", rel, syms.join(", ")));
                    } else {
                        map_lines.push(format!("- {}", rel));
                    }
                    continue;
                }
            }
            map_lines.push(format!("- {}", rel));
        }
    }

    WorkspaceScan {
        fingerprint: hasher.finalize_hex()[..24].to_string(),
        file_count: rel_files.len(),
        languages,
        compact_map: map_lines.join("\n"),
        symbols_extracted,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_js_and_rust_symbols() {
        let js = "export async function bootApp() {}\nfunction helper(x) {}\nexport class Engine {}";
        assert_eq!(extract_symbols("mjs", js, 5), vec!["bootApp", "helper", "Engine"]);

        let rs = "pub fn compute_route() {}\nstruct QuotaState {}\npub async fn serve() {}";
        assert_eq!(extract_symbols("rs", rs, 5), vec!["compute_route", "QuotaState", "serve"]);
    }
}
