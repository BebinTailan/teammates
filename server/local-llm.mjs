/**
 * Optional 0-Quota Local Small-Model Helper (LM Studio / Ollama OpenAI-compatible endpoints).
 * Strictly intended for lightweight 1B-7B models: 1-line live activity summaries,
 * compact board digests, and Eco Debate consensus rollups (0 subscription tokens!).
 * Falls back transparently to deterministic local summarization if unavailable.
 */

const DEFAULT_ENDPOINTS = [
  { id: "lmstudio", label: "LM Studio", baseUrl: "http://127.0.0.1:1234/v1" },
  { id: "ollama", label: "Ollama", baseUrl: "http://127.0.0.1:11434/v1" },
];

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 1200) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function probeLocalLlmServers(customEndpoint = "") {
  const targets = [];
  if (customEndpoint && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(customEndpoint)) {
    targets.push({ id: "custom", label: "Local", baseUrl: customEndpoint.replace(/\/+$/, "") });
  }
  for (const ep of DEFAULT_ENDPOINTS) {
    if (!targets.some((t) => t.baseUrl === ep.baseUrl)) targets.push(ep);
  }

  const results = await Promise.all(
    targets.map(async (t) => {
      const data = await fetchJsonWithTimeout(`${t.baseUrl}/models`, {}, 700);
      if (!data) return { ...t, online: false, models: [] };
      const models = Array.isArray(data.data)
        ? data.data.map((m) => String(m.id || "").trim()).filter(Boolean)
        : [];
      return { ...t, online: true, models };
    })
  );

  const active = results.find((r) => r.online && r.models.length > 0) || results.find((r) => r.online) || null;
  return {
    online: Boolean(active),
    provider: active?.label || null,
    endpoint: active?.baseUrl || customEndpoint || DEFAULT_ENDPOINTS[0].baseUrl,
    models: active?.models || [],
    defaultModel: active?.models?.[0] || null,
    checked: results,
  };
}

/**
 * Deterministic zero-latency fallback summary extractor (strips markdown/prefixes, finds real action line).
 */
export function extractCrispSummary(rawText, maxLen = 115) {
  const cleaned = String(rawText || "")
    .replace(/^(?:@[a-z0-9_-]+\s+)+/i, "")
    .replace(/```[\s\S]*?```/g, " [code] ")
    .replace(/^\s*#{1,6}\s*/gm, "")
    .replace(/\*\*|__/g, "")
    .trim();

  if (!cleaned) return "";
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•>\d.)\s]+/, "").trim())
    .filter((l) => l.length >= 12 && !/^(teammates|audit|top \d|voici|ci-dessous|je recommande)/i.test(l));

  const best = lines[0] || cleaned.replace(/\s+/g, " ");
  const oneLine = best.replace(/\s+/g, " ").trim();
  return oneLine.length > maxLen ? `${oneLine.slice(0, maxLen - 1)}…` : oneLine;
}

/**
 * Summarizes an agent's output in 1 crisp French sentence using the local small LLM if enabled & online,
 * otherwise uses deterministic extraction (always 0 subscription tokens!).
 */
export async function summarizeWithLocalLlm(text, localCfg = null, maxChars = 115) {
  const fallback = extractCrispSummary(text, maxChars);
  if (!localCfg?.enabled || !text || text.length < 80) return fallback;

  const endpoint = String(localCfg.endpoint || DEFAULT_ENDPOINTS[0].baseUrl).replace(/\/+$/, "");
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(endpoint)) return fallback;

  let model = String(localCfg.model || "auto").trim();
  if (!model || model === "auto") {
    const probe = await probeLocalLlmServers(endpoint);
    if (!probe.online || !probe.defaultModel) return fallback;
    model = probe.defaultModel;
  }

  const snippet = String(text).slice(0, 1400);
  const body = {
    model,
    temperature: 0.1,
    max_tokens: 48,
    messages: [
      {
        role: "system",
        content: "Résume en 1 seule phrase courte en français (max 14 mots, sans guillemets ni préfixe) l'action ou la conclusion clé.",
      },
      { role: "user", content: snippet },
    ],
  };

  const resp = await fetchJsonWithTimeout(
    `${endpoint}/chat/completions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    3500
  );

  const out = resp?.choices?.[0]?.message?.content?.replace(/\s+/g, " ").trim();
  if (!out) return fallback;
  return out.length > maxChars ? `${out.slice(0, maxChars - 1)}…` : out;
}
