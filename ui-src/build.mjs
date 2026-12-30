import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outHtmlPath = path.resolve(__dirname, "..", "ui", "app.html");
const logoOutPath = path.resolve(__dirname, "..", "assets", "logo.svg");
const iconsDir = path.join(__dirname, "node_modules", "@lobehub", "icons-static-svg", "icons");

function extractInnerSvg(file) {
  const raw = fs.readFileSync(path.join(iconsDir, file), "utf8");
  return raw
    .replace(/^[\s\S]*?<svg[^>]*>/i, "")
    .replace(/<\/svg>\s*$/i, "")
    .replace(/<title>[\s\S]*?<\/title>/gi, "")
    .trim();
}

const openaiInner = extractInnerSvg("openai.svg");
const claudeColorInner = extractInnerSvg("claude-color.svg");
const geminiMonoInner = extractInnerSvg("gemini.svg");

// Original 1:1 geometric Teammates emblem (no third-party trademark glyphs, ~10% safe margin, high contrast on light & dark themes)
const pluginLogoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" fill="none">
  <defs>
    <linearGradient id="tm-bg" x1="14" y1="12" x2="114" y2="116" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#141824"/>
      <stop offset="100%" stop-color="#0A0C12"/>
    </linearGradient>
    <linearGradient id="tm-ring" x1="28" y1="24" x2="100" y2="104" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0A84FF"/>
      <stop offset="52%" stop-color="#30D158"/>
      <stop offset="100%" stop-color="#FF9F0A"/>
    </linearGradient>
  </defs>
  <rect x="12" y="12" width="104" height="104" rx="26" fill="url(#tm-bg)" stroke="#2A3244" stroke-width="2"/>
  <circle cx="64" cy="66" r="30" stroke="url(#tm-ring)" stroke-width="2.5" stroke-opacity="0.45"/>
  <path d="M64 36 L38 82 L90 82 Z" stroke="#E5E9F2" stroke-opacity="0.32" stroke-width="2.2" stroke-linejoin="round"/>
  <circle cx="64" cy="36" r="10.5" fill="#0A84FF" stroke="#0B0F1A" stroke-width="2.5"/>
  <circle cx="38" cy="82" r="10.5" fill="#30D158" stroke="#0B0F1A" stroke-width="2.5"/>
  <circle cx="90" cy="82" r="10.5" fill="#FF9F0A" stroke="#0B0F1A" stroke-width="2.5"/>
  <circle cx="64" cy="66" r="5" fill="#F5F5F7"/>
</svg>
`;
fs.mkdirSync(path.dirname(logoOutPath), { recursive: true });
fs.writeFileSync(logoOutPath, pluginLogoSvg, "utf8");

const brandDefsObj = {
  gemini: `<svg viewBox="0 0 24 24" width="15" height="15" fill="#4DA3FF" aria-hidden="true">${geminiMonoInner}</svg>`,
  chatgpt: `<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" fill-rule="evenodd" aria-hidden="true">${openaiInner}</svg>`,
  claude: `<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">${claudeColorInner}</svg>`,
  svgSymbols: `
    <symbol id="brand-gemini" viewBox="0 0 24 24"><g fill="#4DA3FF">${geminiMonoInner}</g></symbol>
    <symbol id="brand-chatgpt" viewBox="0 0 24 24"><g fill="currentColor" fill-rule="evenodd">${openaiInner}</g></symbol>
    <symbol id="brand-claude" viewBox="0 0 24 24">${claudeColorInner}</symbol>
  `,
};

const result = await esbuild.build({
  entryPoints: [path.join(__dirname, "app.js")],
  bundle: true,
  minify: true,
  format: "iife",
  write: false,
  target: ["es2022"],
  define: {
    __BRAND_ASSETS__: JSON.stringify(brandDefsObj),
  },
});

const bundledJs = result.outputFiles[0].text;

// Apple Industrial Spatial Design System (v10.0 — macOS Sequoia Glass + Eco-Telemetry)
const css = `
:root, html[data-theme="dark"] {
  color-scheme: dark;
  --bg: var(--color-background-primary, #08080a);
  --glass: rgba(24, 24, 29, 0.80);
  --glass-solid: #141418;
  --surface: var(--color-background-secondary, #121216);
  --surface-2: var(--color-background-tertiary, #1b1b21);
  --surface-3: #25252d;
  --fg: var(--color-text-primary, #f5f5f7);
  --muted: var(--color-text-secondary, #9898a2);
  --subtle: var(--color-text-tertiary, #63636e);
  --hairline: var(--color-border-primary, rgba(255, 255, 255, 0.08));
  --hairline-strong: var(--color-border-secondary, rgba(255, 255, 255, 0.15));
  --blue: #0a84ff;
  --blue-hover: #2993ff;
  --blue-tint: rgba(10, 132, 255, 0.14);
  --green: #30d158;
  --green-tint: rgba(48, 209, 88, 0.13);
  --amber: #ff9f0a;
  --amber-tint: rgba(255, 159, 10, 0.14);
  --red: #ff453a;
  --red-tint: rgba(255, 69, 58, 0.14);
  --purple: #bf5af2;
  --rust: #f97316;
  --rust-tint: rgba(249, 115, 22, 0.14);
  --shadow-sheet: 0 24px 64px rgba(0, 0, 0, 0.78), 0 0 0 0.5px rgba(255, 255, 255, 0.14);
  --dot-grid: rgba(255, 255, 255, 0.055);
  --code-bg: rgba(0, 0, 0, 0.36);
}

html[data-theme="light"] {
  color-scheme: light;
  --bg: var(--color-background-primary, #fbfbfd);
  --glass: rgba(255, 255, 255, 0.86);
  --glass-solid: #ffffff;
  --surface: var(--color-background-secondary, #f5f5f7);
  --surface-2: var(--color-background-tertiary, #e8e8ed);
  --surface-3: #dcdce2;
  --fg: var(--color-text-primary, #1d1d1f);
  --muted: var(--color-text-secondary, #6e6e73);
  --subtle: var(--color-text-tertiary, #86868b);
  --hairline: var(--color-border-primary, rgba(0, 0, 0, 0.08));
  --hairline-strong: var(--color-border-secondary, rgba(0, 0, 0, 0.15));
  --blue: #0071e3;
  --blue-hover: #0077ed;
  --blue-tint: rgba(0, 113, 227, 0.10);
  --green: #248a3d;
  --green-tint: rgba(36, 138, 61, 0.11);
  --amber: #c93400;
  --amber-tint: rgba(201, 52, 0, 0.10);
  --red: #d70015;
  --red-tint: rgba(215, 0, 21, 0.10);
  --purple: #8944ab;
  --rust: #c2410c;
  --rust-tint: rgba(194, 65, 12, 0.10);
  --shadow-sheet: 0 20px 50px rgba(0, 0, 0, 0.16), 0 0 0 0.5px rgba(0, 0, 0, 0.10);
  --dot-grid: rgba(0, 0, 0, 0.07);
  --code-bg: rgba(0, 0, 0, 0.05);
}

* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  background: var(--bg);
  color: var(--fg);
  font: 13px/1.45 var(--font-sans, -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", "Segoe UI", sans-serif);
  letter-spacing: -0.011em;
  -webkit-font-smoothing: antialiased;
}

.ap-shell {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100vh;
  background: var(--bg);
  overflow: hidden;
}

/* Frosted Glass Navigation Bar */
.ap-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 44px;
  padding: 6px 12px;
  border-bottom: 1px solid var(--hairline);
  background: var(--glass);
  backdrop-filter: blur(22px) saturate(180%);
  -webkit-backdrop-filter: blur(22px) saturate(180%);
  flex-shrink: 0;
  flex-wrap: wrap;
  z-index: 20;
}

.ap-seg {
  display: inline-flex;
  align-items: center;
  padding: 2.5px;
  border-radius: 9px;
  background: rgba(127, 127, 140, 0.12);
  border: 0.5px solid var(--hairline);
}
.ap-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 25px;
  padding: 0 10px;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: var(--muted);
  font: 500 11.8px/1 inherit;
  cursor: pointer;
  transition: all 0.14s ease;
  white-space: nowrap;
}
.ap-seg-btn:hover { color: var(--fg); }
.ap-seg-btn.active {
  background: var(--glass-solid);
  color: var(--fg);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
}
.ap-cnt {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 999px;
  background: rgba(127, 127, 140, 0.16);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.ap-cnt.is-green { background: var(--green-tint); color: var(--green); font-weight: 600; }

.ap-nav-right {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.ap-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--hairline);
  background: var(--surface);
  color: var(--fg);
  font: 500 11.2px/1 inherit;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s, border-color 0.14s, transform 0.08s;
}
.ap-pill:hover:not(:disabled) { background: var(--surface-2); border-color: var(--hairline-strong); }
.ap-pill:disabled { opacity: 0.4; cursor: not-allowed; }
.ap-pill.is-blue { background: var(--blue-tint); border-color: rgba(10, 132, 255, 0.42); color: #5caeff; }
.ap-pill.is-green { background: var(--green-tint); border-color: rgba(48, 209, 88, 0.42); color: var(--green); }
.ap-pill.is-amber { background: var(--amber-tint); border-color: rgba(255, 159, 10, 0.42); color: var(--amber); }
.ap-pill.is-rust { background: var(--rust-tint); border-color: rgba(249, 115, 22, 0.40); color: var(--rust); }
.ap-pill.is-ghost { background: transparent; border-color: transparent; color: var(--muted); }
.ap-pill.is-ghost:hover:not(:disabled) { background: rgba(127, 127, 140, 0.12); color: var(--fg); }
.ap-pill svg { width: 13px; height: 13px; flex-shrink: 0; }

.st-dot { width: 6.5px; height: 6.5px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
.st-dot.working { background: var(--blue); box-shadow: 0 0 8px var(--blue); }
.st-dot.done, .st-dot.ok { background: var(--green); }
.st-dot.waiting { background: var(--subtle); }
.st-dot.warn, .st-dot.relayed { background: var(--amber); }
.st-dot.err, .st-dot.error { background: var(--red); }

.ap-body-wrap { flex: 1; display: flex; flex-direction: column; min-height: 0; position: relative; overflow: hidden; }

.ap-subtoolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 14px;
  border-bottom: 1px solid var(--hairline);
  background: var(--bg);
  flex-wrap: wrap;
}

.stale-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  background: var(--amber-tint);
  border-bottom: 1px solid rgba(255, 159, 10, 0.35);
  font-size: 12px;
  color: var(--fg);
}

.phase-track { display: inline-flex; align-items: center; gap: 3px; flex-wrap: wrap; }
.phase-step { display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 10.5px; font-weight: 500; color: var(--subtle); }
.phase-step.done { color: var(--green); }
.phase-step.active { color: var(--blue); background: var(--blue-tint); font-weight: 600; }

.ap-stage {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  overflow: auto;
  position: relative;
  background-color: var(--bg);
  background-image:
    radial-gradient(circle at 50% 0%, rgba(10, 132, 255, 0.055), transparent 52%),
    radial-gradient(var(--dot-grid) 1px, transparent 1px);
  background-size: 100% 100%, 24px 24px;
}

.spatial-svg { display: block; width: 100%; height: auto; max-height: calc(100vh - 122px); transition: transform 0.15s ease; transform-origin: center center; }

.zone-hdr { font-size: 10px; font-weight: 600; letter-spacing: 0.11em; fill: var(--subtle); }
.node-g { cursor: pointer; color: var(--fg); }
.node-card { fill: var(--glass-solid); stroke: var(--hairline-strong); stroke-width: 1; transition: stroke 0.16s ease, fill 0.16s ease; }
.node-g:hover .node-card { fill: var(--surface-2); stroke: var(--blue); }
.node-g.is-selected .node-card { stroke: var(--blue); stroke-width: 1.9; }
.node-g.st-working .node-card { stroke: var(--blue); stroke-width: 1.7; }
.node-tile { fill: rgba(127, 127, 140, 0.10); stroke: var(--hairline); stroke-width: 0.75; }
.node-handle { fill: var(--fg); font: 600 12px inherit; letter-spacing: -0.015em; }
.node-model { fill: var(--muted); font: 500 10.3px inherit; }
.node-tok { fill: var(--subtle); font: 500 10px ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
.node-score-bg { fill: var(--green-tint); stroke: rgba(48, 209, 88, 0.42); stroke-width: 0.8; }
.node-score-txt { fill: var(--green); font: 600 9.5px ui-monospace, "SF Mono", Menlo, monospace; }

.silk-edge { fill: none; cursor: pointer; transition: stroke-opacity 0.15s, stroke-width 0.15s; }
.silk-edge:hover { stroke-opacity: 1 !important; stroke-width: 2.2 !important; }
.edge-badge-bg { fill: var(--glass-solid); stroke-width: 0.9; }
.edge-badge-txt { fill: var(--fg); font: 600 9.2px inherit; }

.zoom-dock {
  position: absolute;
  left: 14px;
  bottom: 14px;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  background: var(--glass);
  backdrop-filter: blur(18px);
  border: 0.5px solid var(--hairline-strong);
  z-index: 15;
}
.zoom-btn {
  width: 24px;
  height: 24px;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: var(--muted);
  font-size: 12px;
  cursor: pointer;
  display: grid;
  place-items: center;
}
.zoom-btn:hover { background: rgba(127, 127, 140, 0.16); color: var(--fg); }

.ap-workspace-row { flex: 1; display: flex; min-height: 0; overflow: hidden; position: relative; }

.ap-inspector {
  width: 356px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border-left: 1px solid var(--hairline-strong);
  z-index: 30;
  overflow: hidden;
}
@media (max-width: 640px) {
  .ap-inspector {
    position: fixed;
    right: 12px;
    bottom: 12px;
    width: calc(100vw - 24px);
    max-height: calc(100vh - 76px);
    border-radius: 20px;
    border: 0.5px solid var(--hairline-strong);
    background: var(--glass);
    backdrop-filter: blur(28px) saturate(190%);
    box-shadow: var(--shadow-sheet);
  }
}
.ins-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px 10px; border-bottom: 1px solid var(--hairline); }
.ins-body { padding: 12px 14px 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 11px; flex: 1; }
.ins-label { font-size: 11px; font-weight: 500; color: var(--muted); }
.ins-resolved-hint { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--blue); padding: 3px 8px; border-radius: 8px; background: var(--blue-tint); }
.ins-msg-box {
  max-height: 190px;
  overflow-y: auto;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--code-bg);
  border: 1px solid var(--hairline);
  font-size: 12px;
  line-height: 1.54;
  color: var(--fg);
}
.ins-composer {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px 11px;
  border-radius: 15px;
  background: var(--code-bg);
  border: 1px solid var(--hairline-strong);
}
.ins-composer:focus-within { border-color: var(--blue); }
.ins-ta {
  all: unset;
  display: block;
  width: 100%;
  min-height: 20px;
  max-height: 84px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font: 12.5px/1.45 inherit;
  color: var(--fg);
}
.ins-ta::placeholder { color: var(--subtle); }

.ap-send-btn { width: 26px; height: 26px; border-radius: 50%; border: none; background: var(--blue); color: #fff; display: inline-grid; place-items: center; cursor: pointer; flex-shrink: 0; }
.ap-send-btn:hover:not(:disabled) { background: var(--blue-hover); }
.ap-send-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.ap-icon-x { width: 24px; height: 24px; border-radius: 50%; border: none; background: rgba(127, 127, 140, 0.14); color: var(--muted); display: inline-grid; place-items: center; cursor: pointer; font-size: 12px; }
.ap-icon-x:hover { background: rgba(127, 127, 140, 0.25); color: var(--fg); }

/* Pages, Cards & KPI Grids */
.ap-page { flex: 1; overflow-y: auto; padding: 14px 16px 24px; display: flex; flex-direction: column; gap: 13px; max-width: 1020px; width: 100%; margin: 0 auto; }
.ap-group-card { background: var(--surface); border: 1px solid var(--hairline); border-radius: 16px; padding: 14px 16px; }
.ap-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
.ap-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 10px; }
.ap-kpi {
  padding: 13px 14px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--hairline);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ap-kpi-val { font-size: 20px; font-weight: 700; letter-spacing: -0.025em; font-variant-numeric: tabular-nums; }
.ap-kpi-lbl { font-size: 11px; color: var(--muted); font-weight: 500; }
.ap-kpi-sub { font-size: 10.8px; color: var(--subtle); }

.ap-input, .ap-select {
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--hairline-strong);
  background: var(--bg);
  color: var(--fg);
  font: 12.2px inherit;
  outline: none;
}
.ap-input:focus, .ap-select:focus { border-color: var(--blue); }

.strat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 9px; }
.strat-tile { text-align: left; padding: 11px 13px; border-radius: 14px; border: 1px solid var(--hairline); background: var(--bg); color: var(--fg); cursor: pointer; transition: border-color 0.14s, background 0.14s; }
.strat-tile:hover { border-color: var(--hairline-strong); background: var(--surface-2); }
.strat-tile.active { border-color: var(--blue); background: var(--blue-tint); }
.strat-tile.is-lite.active { border-color: var(--green); background: var(--green-tint); }

.meter-bar { width: 100%; height: 6px; border-radius: 999px; background: var(--surface-3); overflow: hidden; }
.meter-fill { height: 100%; border-radius: 999px; transition: width 0.3s ease; }

.row-between { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 0; }

/* Competence Heatmap */
.hm-table { width: 100%; border-collapse: collapse; font-size: 11.8px; }
.hm-table th, .hm-table td { padding: 7px 8px; border-bottom: 1px solid var(--hairline); text-align: left; }
.hm-table th { color: var(--muted); font-weight: 600; font-size: 11px; }
.hm-pill { display: inline-flex; align-items: center; justify-content: center; min-width: 38px; padding: 2px 7px; border-radius: 8px; font-weight: 600; font-variant-numeric: tabular-nums; font-size: 11px; }

/* Markdown Rendering inside Traces & Inspector */
.md-body p { margin: 0 0 6px; }
.md-body p:last-child { margin-bottom: 0; }
.md-body pre { margin: 6px 0; padding: 8px 10px; border-radius: 9px; background: var(--code-bg); border: 1px solid var(--hairline); overflow-x: auto; font: 11.5px/1.45 ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
.md-body code { padding: 1px 5px; border-radius: 5px; background: var(--code-bg); font: 11.5px ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
.md-body pre code { padding: 0; background: transparent; }
.md-body ul { margin: 4px 0 6px; padding-left: 18px; }
.md-body li { margin: 2px 0; }

.trace-item { padding: 12px 0; border-bottom: 1px solid var(--hairline); display: flex; flex-direction: column; gap: 6px; }
.trace-item:last-child { border-bottom: none; }
.trace-item.flash { background: var(--blue-tint); border-radius: 10px; padding: 10px; }

/* Command Palette Modal (Cmd/Ctrl+K) */
.cmd-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(8px);
  display: grid;
  place-items: start center;
  padding-top: 64px;
  z-index: 90;
}
.cmd-sheet {
  width: min(540px, calc(100vw - 28px));
  border-radius: 18px;
  background: var(--glass-solid);
  border: 1px solid var(--hairline-strong);
  box-shadow: var(--shadow-sheet);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

@media (prefers-reduced-motion: no-preference) {
  .edge-live { stroke-dasharray: 5 4; animation: edgeFlow 0.8s linear infinite; }
  @keyframes edgeFlow { to { stroke-dashoffset: -18; } }
}

.toast {
  position: fixed;
  bottom: 18px;
  left: 50%;
  transform: translateX(-50%);
  padding: 7px 15px;
  border-radius: 999px;
  background: var(--glass);
  backdrop-filter: blur(20px);
  border: 0.5px solid var(--hairline-strong);
  color: var(--fg);
  font-size: 12px;
  font-weight: 500;
  box-shadow: var(--shadow-sheet);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.16s;
  z-index: 100;
}
.toast.show { opacity: 1; }

/* Bottom Live Quick-Composer Dock (Swarm Tab) */
.qc-dock {
  flex-shrink: 0;
  padding: 8px 12px 10px;
  border-top: 1px solid var(--hairline);
  background: var(--glass);
  backdrop-filter: blur(22px) saturate(180%);
  -webkit-backdrop-filter: blur(22px) saturate(180%);
  display: flex;
  flex-direction: column;
  gap: 6px;
  position: relative;
  z-index: 22;
}
.qc-presets {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.qc-chip {
  height: 21px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--hairline);
  background: var(--surface);
  color: var(--muted);
  font: 500 10.6px/1 inherit;
  cursor: pointer;
  transition: all 0.12s;
}
.qc-chip:hover { color: var(--fg); border-color: var(--hairline-strong); background: var(--surface-2); }
.qc-box {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 14px;
  background: var(--bg);
  border: 1px solid var(--hairline-strong);
  transition: border-color 0.14s;
}
.qc-box:focus-within { border-color: var(--blue); }
.qc-input {
  all: unset;
  flex: 1;
  min-height: 20px;
  max-height: 76px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font: 12.5px/1.45 inherit;
  color: var(--fg);
}
.qc-input::placeholder { color: var(--subtle); }
.qc-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 10.8px;
  color: var(--muted);
}
.qc-ac-menu {
  position: absolute;
  left: 12px;
  bottom: calc(100% + 4px);
  min-width: 210px;
  max-width: 300px;
  border-radius: 12px;
  background: var(--glass-solid);
  border: 1px solid var(--hairline-strong);
  box-shadow: var(--shadow-sheet);
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 40;
}
.qc-ac-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 9px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--fg);
  font: 500 11.8px inherit;
  cursor: pointer;
  text-align: left;
}
.qc-ac-item:hover, .qc-ac-item.active { background: var(--blue-tint); color: var(--blue); }

/* Live Stream Box in Inspector */
.live-stream-box {
  max-height: 170px;
  overflow-y: auto;
  padding: 9px 11px;
  border-radius: 12px;
  background: var(--blue-tint);
  border: 1px solid rgba(10, 132, 255, 0.35);
  font: 11.8px/1.5 ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  color: var(--fg);
  white-space: pre-wrap;
  word-break: break-word;
}
.sparkline-svg { width: 100%; height: 42px; display: block; margin-top: 2px; }

/* Live Session Telemetry Strip */
.session-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 14px;
  border-bottom: 1px solid var(--hairline);
  background: var(--surface);
  font-size: 11.2px;
  flex-wrap: wrap;
}
.session-stat {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.session-stat strong { color: var(--fg); font-weight: 600; }

/* Pulsing Thinking Ring on Active SVG Nodes */
.node-note {
  fill: var(--subtle);
  font: 400 9.6px inherit;
}
.node-timer-bg { fill: var(--blue-tint); stroke: rgba(10, 132, 255, 0.55); stroke-width: 0.9; }
.node-timer-txt { fill: var(--blue); font: 600 9.2px ui-monospace, "SF Mono", Menlo, monospace; }

@media (prefers-reduced-motion: no-preference) {
  .node-pulse-ring {
    fill: none;
    stroke: var(--blue);
    stroke-width: 2;
    animation: nodePulse 1.6s ease-out infinite;
    transform-box: fill-box;
    transform-origin: center;
  }
  @keyframes nodePulse {
    0% { stroke-opacity: 0.85; stroke-width: 2.2; }
    70% { stroke-opacity: 0.15; stroke-width: 5.5; }
    100% { stroke-opacity: 0; stroke-width: 6.5; }
  }
  .dot-pulse { animation: dotBlink 1.1s ease-in-out infinite; }
  @keyframes dotBlink { 0%,100% { opacity: 1; } 50% { opacity: 0.35; } }
}

/* Live Notes Board ("Fil en direct") */
.live-feed-pane {
  height: 172px;
  flex-shrink: 0;
  border-top: 1px solid var(--hairline-strong);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.live-feed-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 12px;
  border-bottom: 1px solid var(--hairline);
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
}
.live-feed-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.note-card {
  padding: 6px 9px;
  border-radius: 10px;
  background: var(--bg);
  border: 1px solid var(--hairline);
  display: flex;
  flex-direction: column;
  gap: 3px;
  cursor: pointer;
  transition: border-color 0.12s, background 0.12s;
}
.note-card:hover { border-color: var(--hairline-strong); background: var(--surface-2); }
.note-card.is-live { border-color: rgba(10, 132, 255, 0.48); background: var(--blue-tint); }
.note-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.2px;
  flex-wrap: wrap;
}
.note-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(127, 127, 140, 0.14);
  color: var(--muted);
  font-weight: 600;
}
.note-badge.is-blue { background: var(--blue-tint); color: var(--blue); }
.note-badge.is-green { background: var(--green-tint); color: var(--green); }
.note-badge.is-amber { background: var(--amber-tint); color: var(--amber); }
.note-body {
  font-size: 11.4px;
  line-height: 1.38;
  color: var(--muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Human-in-the-Loop Approval Gate Banner */
.gate-banner {
  padding: 10px 14px;
  background: var(--blue-tint);
  border-bottom: 1px solid rgba(10, 132, 255, 0.38);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* Debate Consensus & Worktree Review Strips */
.panel-strip {
  flex-shrink: 0;
  max-height: 190px;
  overflow-y: auto;
  padding: 8px 12px;
  border-top: 1px solid var(--hairline-strong);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.debate-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 7px;
}
.debate-card {
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--bg);
  border: 1px solid var(--hairline);
  font-size: 11.3px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.vote-pill {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
}
.vote-pill.PRO { background: var(--green-tint); color: var(--green); }
.vote-pill.CON { background: var(--red-tint); color: var(--red); }
.vote-pill.HYBRID { background: var(--amber-tint); color: var(--amber); }

.wt-card {
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--bg);
  border: 1px solid var(--hairline-strong);
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 11.5px;
}
.wt-patch {
  max-height: 170px;
  overflow: auto;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--code-bg);
  font: 10.5px/1.42 ui-monospace, "SF Mono", Menlo, Consolas, monospace;
}
.diff-ln { display: block; white-space: pre; padding: 0 4px; border-radius: 3px; }
.diff-ln.add { background: rgba(48, 209, 88, 0.14); color: var(--green); }
.diff-ln.del { background: rgba(255, 69, 58, 0.14); color: var(--red); }
.diff-ln.hunk { color: var(--blue); font-weight: 600; margin-top: 3px; }
.file-chip-link {
  color: var(--blue);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
  font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  font-size: 11px;
}
.v-badge { font-size: 10px; font-weight: 700; padding: 1px 6px; border-radius: 999px; }
.v-badge.PASS { background: var(--green-tint); color: var(--green); }
.v-badge.FAIL, .v-badge.TIMEOUT, .v-badge.INFRA_ERROR { background: var(--red-tint); color: var(--red); }
.v-badge.WARN_SCRIPT_EDITED { background: var(--amber-tint); color: var(--amber); }
`;

const html = `<!doctype html>
<html lang="fr" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Teammates v10 · Eco-Swarm Cockpit</title>
  <style>${css}</style>
</head>
<body>
  <div id="root"></div>
  <div id="tm-toast" class="toast" role="status" aria-live="polite"></div>
  <script>${bundledJs}</script>
</body>
</html>`;

fs.mkdirSync(path.dirname(outHtmlPath), { recursive: true });
fs.writeFileSync(outHtmlPath, html, "utf8");
console.log(`Built ${outHtmlPath} (${Buffer.byteLength(html)} bytes) + updated logo.svg`);
