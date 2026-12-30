//! Quota-aware Eco-Router & Claude-Lite Guardian solver.
//! Computes optimal provider weights, model ceilings, token budgets, and 300-minute rolling window pressure.

#[derive(Debug, Clone)]
pub struct RouteRequest {
    pub prompt: String,
    pub strategy: String, // "claude_lite" | "eco_upstream" | "smart_balance" | "handoff_preserve"
    pub claude_lite_enabled: bool,
    pub claude_max_tier: String, // "haiku" | "sonnet" | "opus"
    pub claude_max_share_pct: usize,
    pub chatgpt_pressure_pct: usize,
    pub claude_pressure_pct: usize,
    pub chatgpt_enabled: bool,
    pub claude_enabled: bool,
    pub gemini_enabled: bool,
    pub chatgpt_cooldown: bool,
    pub claude_cooldown: bool,
    pub exec_mode: String, // "auto" | "swarm" | "normal"
}

#[derive(Debug, Clone)]
pub struct RouteDecision {
    pub resolved_exec_mode: String,
    pub primary_domain: String,
    pub secondary_domain: String,
    pub complexity: String, // "low" | "medium" | "high"
    pub claude_allowed: bool,
    pub claude_max_workers: usize,
    pub claude_tier_cap: String,
    pub claude_block_implicit_wake: bool,
    pub chatgpt_workers: usize,
    pub recommended_context_budget_tokens: usize,
    pub jury_mode: String, // "off" | "lite_chatgpt" | "cross_swarm"
    pub estimated_savings_pct: usize,
    pub rationale: String,
}

pub fn detect_domains(prompt: &str) -> (String, String) {
    let t = prompt.to_lowercase();
    let mut scores: Vec<(&str, i32)> = vec![
        ("architecture", 1),
        ("implementation", 2),
        ("security", 1),
        ("algorithms", 1),
        ("frontend_ux", 1),
        ("debugging", 1),
    ];

    let bump = |scores: &mut Vec<(&str, i32)>, key: &str, delta: i32| {
        if let Some(entry) = scores.iter_mut().find(|(k, _)| *k == key) {
            entry.1 += delta;
        }
    };

    if has_any(&t, &["architect", "structure", "design", "schema", "system", "plugin", "module", "plan", "api"]) {
        bump(&mut scores, "architecture", 4);
    }
    if has_any(&t, &["code", "implement", "create", "build", "write", "refactor", "feature", "script", "rust", "node", "typescript"]) {
        bump(&mut scores, "implementation", 4);
    }
    if has_any(&t, &["secur", "sécur", "auth", "token", "vuln", "permission", "xss", "csrf", "inject", "audit", "safe"]) {
        bump(&mut scores, "security", 5);
    }
    if has_any(&t, &["algo", "optim", "perf", "latenc", "fast", "scale", "cache", "concurren", "parallel", "bm25", "quota"]) {
        bump(&mut scores, "algorithms", 4);
    }
    if has_any(&t, &["ui", "ux", "interface", "css", "style", "layout", "theme", "thème", "visuel", "frontend", "html", "svg"]) {
        bump(&mut scores, "frontend_ux", 5);
    }
    if has_any(&t, &["bug", "fix", "erreur", "error", "crash", "test", "verif", "vérif", "debug", "fail"]) {
        bump(&mut scores, "debugging", 5);
    }

    scores.sort_by(|a, b| b.1.cmp(&a.1));
    (scores[0].0.to_string(), scores[1].0.to_string())
}

fn has_any(haystack: &str, needles: &[&str]) -> bool {
    needles.iter().any(|n| haystack.contains(n))
}

pub fn solve_route(req: &RouteRequest) -> RouteDecision {
    let (primary, secondary) = detect_domains(&req.prompt);
    let len = req.prompt.chars().count();
    let is_high_risk = primary == "security"
        || secondary == "security"
        || has_any(
            &req.prompt.to_lowercase(),
            &["migration", "production", "audit", "swarm", "architect", "refactor", "critique"],
        );

    let complexity = if len > 320 || is_high_risk {
        "high"
    } else if len > 110 {
        "medium"
    } else {
        "low"
    };

    let resolved_exec_mode = match req.exec_mode.as_str() {
        "swarm" => "swarm",
        "normal" => "normal",
        _ => {
            if complexity == "high" {
                "swarm"
            } else {
                "normal"
            }
        }
    };

    let claude_lite = req.claude_lite_enabled || req.strategy == "claude_lite";
    let eco_mode = claude_lite || req.strategy == "eco_upstream";

    // Claude-Lite Guardian logic:
    // - Never implicitly wake Claude on failover/jury/resume
    // - Cap Claude to at most 1 worker (or 0 on low-complexity tasks when ChatGPT is healthy)
    // - Enforce model ceiling (default "haiku" or "sonnet", never "opus" unless unlocked)
    let claude_tier_cap = if claude_lite {
        match req.claude_max_tier.as_str() {
            "sonnet" => "sonnet",
            "opus" => "sonnet", // Claude-Lite caps Opus automatically
            _ => "haiku",
        }
    } else if req.strategy == "eco_upstream" || req.claude_pressure_pct >= 50 {
        "sonnet"
    } else {
        "opus"
    };

    let claude_healthy = req.claude_enabled && !req.claude_cooldown;
    let chatgpt_healthy = req.chatgpt_enabled && !req.chatgpt_cooldown;

    let (claude_allowed, claude_max_workers) = if !claude_healthy {
        (false, 0)
    } else if claude_lite {
        if req.claude_max_share_pct == 0 {
            (false, 0)
        } else if complexity == "low" && chatgpt_healthy {
            // Offload trivial tasks 100% away from Claude!
            (false, 0)
        } else if req.claude_pressure_pct >= 70 && chatgpt_healthy {
            (false, 0)
        } else {
            (true, 1)
        }
    } else if resolved_exec_mode == "swarm" {
        (true, if req.claude_pressure_pct >= 60 { 1 } else { 2 })
    } else {
        (true, 1)
    };

    let chatgpt_workers = if !chatgpt_healthy {
        0
    } else if req.chatgpt_pressure_pct >= 80 {
        1
    } else if resolved_exec_mode == "swarm" {
        2
    } else {
        1
    };

    let recommended_context_budget_tokens = if claude_lite {
        1800
    } else if eco_mode {
        2400
    } else if complexity == "high" {
        5200
    } else {
        3400
    };

    let jury_mode = if resolved_exec_mode != "swarm" {
        "off"
    } else if claude_lite {
        if chatgpt_healthy { "lite_chatgpt" } else { "off" }
    } else if eco_mode {
        "lite_chatgpt"
    } else {
        "cross_swarm"
    };

    let estimated_savings_pct = if claude_lite {
        if !claude_allowed { 85 } else { 72 }
    } else if req.strategy == "eco_upstream" {
        62
    } else if req.strategy == "smart_balance" {
        38
    } else {
        15
    };

    let rationale = if claude_lite {
        format!(
            "Claude-Lite Guardian actif (plafond {}, max {} agent Claude, Gemini={}, contexte ≤ {} tok, jury={}).",
            claude_tier_cap, claude_max_workers, if req.gemini_enabled { "ON" } else { "0-Token" }, recommended_context_budget_tokens, jury_mode
        )
    } else {
        format!(
            "Stratégie {} · complexité {} · Gemini={} · budget contexte {} tok.",
            req.strategy, complexity, if req.gemini_enabled { "ON" } else { "0-Token" }, recommended_context_budget_tokens
        )
    };

    RouteDecision {
        resolved_exec_mode: resolved_exec_mode.to_string(),
        primary_domain: primary,
        secondary_domain: secondary,
        complexity: complexity.to_string(),
        claude_allowed,
        claude_max_workers,
        claude_tier_cap: claude_tier_cap.to_string(),
        claude_block_implicit_wake: claude_lite,
        chatgpt_workers,
        recommended_context_budget_tokens,
        jury_mode: jury_mode.to_string(),
        estimated_savings_pct,
        rationale,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn claude_lite_offloads_low_complexity_to_chatgpt() {
        let dec = solve_route(&RouteRequest {
            prompt: "Rename variable foo to bar".into(),
            strategy: "claude_lite".into(),
            claude_lite_enabled: true,
            claude_max_tier: "haiku".into(),
            claude_max_share_pct: 20,
            chatgpt_pressure_pct: 10,
            claude_pressure_pct: 15,
            chatgpt_enabled: true,
            claude_enabled: true,
            gemini_enabled: true,
            chatgpt_cooldown: false,
            claude_cooldown: false,
            exec_mode: "auto".into(),
        });
        assert!(!dec.claude_allowed);
        assert_eq!(dec.claude_max_workers, 0);
        assert!(dec.claude_block_implicit_wake);
        assert_eq!(dec.claude_tier_cap, "haiku");
    }

    #[test]
    fn claude_lite_caps_high_risk_to_single_worker() {
        let dec = solve_route(&RouteRequest {
            prompt: "Security audit of authentication token validation and SQL injection vectors".into(),
            strategy: "claude_lite".into(),
            claude_lite_enabled: true,
            claude_max_tier: "sonnet".into(),
            claude_max_share_pct: 25,
            chatgpt_pressure_pct: 20,
            claude_pressure_pct: 20,
            chatgpt_enabled: true,
            claude_enabled: true,
            gemini_enabled: true,
            chatgpt_cooldown: false,
            claude_cooldown: false,
            exec_mode: "swarm".into(),
        });
        assert!(dec.claude_allowed);
        assert_eq!(dec.claude_max_workers, 1);
        assert_eq!(dec.claude_tier_cap, "sonnet");
        assert_eq!(dec.jury_mode, "lite_chatgpt");
    }
}
