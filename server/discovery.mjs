import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { IS_WIN } from "./constants.mjs";

export function fileExists(p) {
  try {
    return Boolean(p) && fs.existsSync(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

export function compareSemverDesc(a, b) {
  const parse = (s) => {
    const m = String(s || "").match(/(\d+)\.(\d+)\.(\d+)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
  };
  const va = parse(a);
  const vb = parse(b);
  for (let i = 0; i < 3; i++) {
    if (vb[i] !== va[i]) return vb[i] - va[i];
  }
  return String(b).localeCompare(String(a));
}

export function findInPath(command) {
  const finder = IS_WIN ? "where.exe" : "which";
  const res = spawnSync(finder, [command], { encoding: "utf8", windowsHide: true });
  if (res.status === 0 && res.stdout) {
    const lines = res.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (IS_WIN) {
      const exe = lines.find((l) => /\.exe$/i.test(l) && fileExists(l));
      if (exe) return exe;
      const cmd = lines.find((l) => /\.(cmd|bat)$/i.test(l) && fileExists(l));
      if (cmd) return cmd;
    }
    const valid = lines.find((l) => fileExists(l));
    if (valid) return valid;
  }
  return null;
}

/**
 * Discovers official native binaries bundled inside VS Code / Cursor / Antigravity extensions,
 * sorted by descending semantic version. NEVER inspects the user's project workspace!
 */
export function findInEditorExtensions(which) {
  const home = os.homedir();
  const extRoots = [
    path.join(home, ".vscode", "extensions"),
    path.join(home, ".vscode-insiders", "extensions"),
    path.join(home, ".cursor", "extensions"),
    path.join(home, ".antigravity", "extensions"),
  ];

  const archTag =
    process.platform === "win32"
      ? process.arch === "arm64"
        ? "windows-aarch64"
        : "windows-x86_64"
      : process.platform === "darwin"
        ? process.arch === "arm64"
          ? "macos-aarch64"
          : "macos-x86_64"
        : process.arch === "arm64"
          ? "linux-aarch64"
          : "linux-x86_64";

  const exeName = IS_WIN ? `${which}.exe` : which;
  const prefix = which === "claude" ? "anthropic.claude-code-" : "openai.chatgpt-";
  const matches = [];

  for (const root of extRoots) {
    try {
      if (!fs.existsSync(root)) continue;
      const dirs = fs
        .readdirSync(root, { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name.toLowerCase().startsWith(prefix))
        .map((d) => d.name)
        .sort(compareSemverDesc);

      for (const dirName of dirs) {
        const base = path.join(root, dirName);
        const candidates =
          which === "claude"
            ? [
                path.join(base, "resources", "native-binary", exeName),
                path.join(base, "bin", archTag, exeName),
              ]
            : [
                path.join(base, "bin", archTag, exeName),
                path.join(base, "resources", "bin", exeName),
              ];
        for (const c of candidates) {
          if (fileExists(c)) {
            matches.push({ dirName, bin: c });
            break;
          }
        }
      }
    } catch {
      // ignore inaccessible extension folders
    }
  }

  matches.sort((a, b) => compareSemverDesc(a.dirName, b.dirName));
  return matches[0]?.bin || null;
}

export function resolveBinary(which) {
  const envKey = which === "claude" ? "CLAUDE_BIN" : "CODEX_BIN";
  if (process.env[envKey] && fileExists(process.env[envKey])) {
    return process.env[envKey];
  }

  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");

  // 1. Direct native binaries in user home / npm
  const nativeFirst =
    which === "claude"
      ? IS_WIN
        ? [path.join(home, ".local", "bin", "claude.exe"), path.join(appData, "npm", "claude.exe")]
        : [path.join(home, ".local", "bin", "claude")]
      : IS_WIN
        ? [path.join(home, ".local", "bin", "codex.exe"), path.join(appData, "npm", "codex.exe")]
        : [path.join(home, ".local", "bin", "codex")];

  for (const candidate of nativeFirst) {
    if (fileExists(candidate)) return candidate;
  }

  // 2. System PATH (never workspace-relative)
  const fromPath = findInPath(which);
  if (fromPath) return fromPath;

  // 3. VS Code / Cursor / Antigravity bundled native binaries (sorted by highest semver)
  const fromExt = findInEditorExtensions(which);
  if (fromExt) return fromExt;

  // 4. Platform shims / Homebrew fallbacks
  const fallbacks =
    which === "claude"
      ? IS_WIN
        ? [path.join(appData, "npm", "claude.cmd")]
        : ["/usr/local/bin/claude", "/opt/homebrew/bin/claude"]
      : IS_WIN
        ? [path.join(appData, "npm", "codex.cmd")]
        : ["/usr/local/bin/codex", "/opt/homebrew/bin/codex"];

  for (const candidate of fallbacks) {
    if (fileExists(candidate)) return candidate;
  }
  return null;
}

export function discoverLocalCliModels() {
  const home = os.homedir();
  let codexDefault = "gpt-5.4";
  let codexFast = "gpt-5.4-mini";
  const codexModels = [];

  try {
    const cfgPath = path.join(home, ".codex", "config.toml");
    if (fs.existsSync(cfgPath)) {
      const cfgRaw = fs.readFileSync(cfgPath, "utf8");
      const m = cfgRaw.match(/^\s*model\s*=\s*"([^"]+)"/m);
      if (m && m[1]) codexDefault = m[1].trim();
    }
  } catch {
    // ignore
  }

  try {
    const cachePath = path.join(home, ".codex", "models_cache.json");
    if (fs.existsSync(cachePath)) {
      const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8"));
      if (Array.isArray(parsed?.models)) {
        for (const item of parsed.models) {
          const slug = String(item?.slug || "").trim();
          if (!slug || slug === "codex-auto-review") continue;
          const display = String(item?.display_name || slug).trim();
          const desc = String(item?.description || "").trim();
          const isFast = /sol|reserve|luna|mini|fast/i.test(slug);
          codexModels.push({
            id: `chatgpt:${slug}`,
            group: "chatgpt",
            provider: "chatgpt",
            model: slug,
            label: display,
            badge: slug === codexDefault ? "Défaut" : isFast ? "Agile" : "",
            efforts: ["low", "medium", "high"],
            desc,
          });
        }
      }
    }
  } catch {
    // ignore
  }

  if (codexModels.length > 0) {
    if (!codexModels.some((m) => m.model === codexDefault)) {
      codexDefault = codexModels[0].model;
    }
    const fastCandidate = codexModels.find((m) => /6\.2-sol|reserve|6\.1-sol|luna|mini/i.test(m.model));
    codexFast = fastCandidate ? fastCandidate.model : codexModels[Math.min(1, codexModels.length - 1)].model;
  }

  const codexDefaultLabel = codexModels.find((m) => m.model === codexDefault)?.label || codexDefault;
  const codexFastLabel = codexModels.find((m) => m.model === codexFast)?.label || codexFast;

  const fallbackChatGpt =
    codexModels.length > 0
      ? codexModels
      : [
          { id: "chatgpt:gpt-5.4", group: "chatgpt", provider: "chatgpt", model: "gpt-5.4", label: "GPT-5.4", badge: "Défaut", efforts: ["low", "medium", "high"], desc: "Modèle principal OpenAI" },
          { id: "chatgpt:gpt-5.3-codex", group: "chatgpt", provider: "chatgpt", model: "gpt-5.3-codex", label: "GPT-5.3 Codex", badge: "Code", efforts: ["low", "medium", "high"], desc: "Ingénierie logicielle" },
          { id: "chatgpt:gpt-5.4-mini", group: "chatgpt", provider: "chatgpt", model: "gpt-5.4-mini", label: "GPT-5.4 Mini", badge: "Agile", efforts: ["low", "medium"], desc: "Rapide & économe" },
          { id: "chatgpt:o3", group: "chatgpt", provider: "chatgpt", model: "o3", label: "OpenAI o3", badge: "Reasoning", efforts: ["medium", "high"], desc: "Raisonnement profond" },
        ];

  const catalog = [
    { id: "gemini:auto", group: "gemini", provider: "gemini", model: "auto", label: "Auto → Modèle actif Antigravity", badge: "Auto", efforts: ["low", "medium", "high", "xhigh"], desc: "Suit le modèle sélectionné à gauche" },
    { id: "gemini:gemini-neon", group: "gemini", provider: "gemini", model: "gemini-neon", label: "Gemini Neon", badge: "Flagship", efforts: ["low", "medium", "high", "xhigh"], desc: "Raisonnement profond Antigravity" },
    { id: "gemini:gemini-carbon", group: "gemini", provider: "gemini", model: "gemini-carbon", label: "Gemini Carbon", badge: "", efforts: ["low", "medium", "high"], desc: "Modèle frontier équilibré" },
    { id: "gemini:gemini-helium", group: "gemini", provider: "gemini", model: "gemini-helium", label: "Gemini Helium", badge: "Agile", efforts: ["low", "medium", "high", "xhigh"], desc: "Haute vitesse & sous-agents" },
    { id: "gemini:gemini-hydrogen", group: "gemini", provider: "gemini", model: "gemini-hydrogen", label: "Gemini Hydrogen", badge: "Éco", efforts: ["low", "medium", "high", "xhigh"], desc: "Léger & économe" },
    { id: "gemini:orchestrator", group: "gemini", provider: "gemini", model: "orchestrator", label: "Orchestrator (Neon)", badge: "Plan+Exec", efforts: ["high"], desc: "Planificateur Neon + Exécuteur" },
    {
      id: "chatgpt:auto",
      group: "chatgpt",
      provider: "chatgpt",
      model: "auto",
      label: `Auto → ${codexDefaultLabel} / ${codexFastLabel}`,
      badge: "Auto",
      efforts: ["low", "medium", "high"],
      desc: `Maître : ${codexDefaultLabel} · Swarm : ${codexFastLabel}`,
    },
    ...fallbackChatGpt,
    { id: "claude:auto", group: "claude", provider: "claude", model: "auto", label: "Auto → Sonnet 5.6 / Haiku 4.5 (Lite)", badge: "Auto", efforts: ["low", "medium", "high"], desc: "Protège le quota 5h Claude automatiquement" },
    { id: "claude:haiku", group: "claude", provider: "claude", model: "haiku", label: "Claude Haiku 4.5", badge: "Éco Lite", efforts: ["low", "medium"], desc: "Ultra-rapide & −80% quota Claude" },
    { id: "claude:claude-sonnet-5-6", group: "claude", provider: "claude", model: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", badge: "Équilibré", efforts: ["low", "medium", "high"], desc: "Idéal code & économie quota 5h" },
    { id: "claude:claude-opus-5-6", group: "claude", provider: "claude", model: "claude-opus-5-6", label: "Claude Opus 5.6", badge: "Flagship", efforts: ["low", "medium", "high"], desc: "Plus puissant modèle Anthropic" },
    { id: "claude:claude-opus-5-5", group: "claude", provider: "claude", model: "claude-opus-5-5", label: "Claude Opus 5.5", badge: "", efforts: ["low", "medium", "high"], desc: "Génération Opus 5.5" },
    { id: "claude:claude-sonnet-5-5", group: "claude", provider: "claude", model: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", badge: "", efforts: ["low", "medium", "high"], desc: "Génération Sonnet 5.5" },
    { id: "claude:claude-opus-4-6", group: "claude", provider: "claude", model: "claude-opus-4-6", label: "Claude Opus 4.6", badge: "", efforts: ["low", "medium", "high"], desc: "Génération Opus 4.6" },
    { id: "claude:claude-sonnet-4-6", group: "claude", provider: "claude", model: "claude-sonnet-4-6", label: "Claude Sonnet 4.6", badge: "", efforts: ["low", "medium", "high"], desc: "Génération Sonnet 4.6" },
  ];

  return {
    catalog,
    resolvedDefaults: {
      chatgpt: {
        master: codexDefault,
        masterLabel: codexDefaultLabel,
        worker: codexFast,
        workerLabel: codexFastLabel,
      },
      claude: {
        master: "claude-opus-5-6",
        masterLabel: "Claude Opus 5.6",
        masterEco: "claude-sonnet-5-6",
        masterEcoLabel: "Claude Sonnet 5.6",
        worker: "claude-sonnet-5-6",
        workerLabel: "Claude Sonnet 5.6",
        judge: "haiku",
        judgeLabel: "Claude Haiku 4.5",
      },
      gemini: {
        master: "gemini-auto",
        masterLabel: "Gemini Actif",
        worker: "gemini-helium",
        workerLabel: "Gemini Helium",
      },
    },
  };
}
