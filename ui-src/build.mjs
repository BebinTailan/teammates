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

const pluginLogoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" fill="none">
  <rect x="8" y="8" width="112" height="112" rx="28" fill="#0B0B0E" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
  <path d="M64 36 L38 84 L90 84 Z" stroke="rgba(255,255,255,0.18)" stroke-width="1.4"/>
  <g transform="translate(50, 18) scale(1.16)" fill="#0A84FF">${geminiMonoInner}</g>
  <g transform="translate(20, 72) scale(1.12)" fill="#F5F5F7">${openaiInner}</g>
  <g transform="translate(80, 72) scale(1.12)">${claudeColorInner}</g>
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
    <symbol id="brand-chatgpt" viewBox="0 0 24 24"><g fill="#F5F5F7" fill-rule="evenodd">${openaiInner}</g></symbol>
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

// Apple Industrial Spatial Design System (v9.0 — macOS Sequoia Dark Glass & Precision Typography)
const css = `
:root, html[data-theme="dark"] {
  color-scheme: dark;
  --bg: #08080a;
  --glass: rgba(24, 24, 29, 0.78);
  --glass-solid: #141418;
  --surface: #121216;
  --surface-2: #1b1b21;
  --surface-3: #25252d;
  --fg: #f5f5f7;
  --muted: #9898a2;
  --subtle: #63636e;
  --hairline: rgba(255, 255, 255, 0.08);
  --hairline-strong: rgba(255, 255, 255, 0.15);
  --blue: #0a84ff;
  --blue-hover: #2993ff;
  --blue-tint: rgba(10, 132, 255, 0.14);
  --green: #30d158;
  --amber: #ff9f0a;
  --red: #ff453a;
  --purple: #bf5af2;
  --shadow-sheet: 0 24px 64px rgba(0, 0, 0, 0.78), 0 0 0 0.5px rgba(255, 255, 255, 0.14);
}

html[data-theme="light"] {
  color-scheme: light;
  --bg: #fbfbfd;
  --glass: rgba(255, 255, 255, 0.82);
  --glass-solid: #ffffff;
  --surface: #f5f5f7;
  --surface-2: #e8e8ed;
  --surface-3: #dcdce2;
  --fg: #1d1d1f;
  --muted: #6e6e73;
  --subtle: #86868b;
  --hairline: rgba(0, 0, 0, 0.08);
  --hairline-strong: rgba(0, 0, 0, 0.15);
  --blue: #0071e3;
  --blue-hover: #0077ed;
  --blue-tint: rgba(0, 113, 227, 0.10);
  --green: #248a3d;
  --amber: #c93400;
  --red: #d70015;
  --purple: #8944ab;
  --shadow-sheet: 0 20px 50px rgba(0, 0, 0, 0.16), 0 0 0 0.5px rgba(0, 0, 0, 0.10);
}

* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  background: var(--bg);
  color: var(--fg);
  font: 13px/1.45 -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", "Segoe UI", sans-serif;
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

/* Apple Frosted Glass Navigation Bar */
.ap-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  height: 44px;
  padding: 0 14px;
  border-bottom: 1px solid var(--hairline);
  background: var(--glass);
  backdrop-filter: blur(22px) saturate(180%);
  -webkit-backdrop-filter: blur(22px) saturate(180%);
  flex-shrink: 0;
  z-index: 20;
}

/* macOS Sequoia Segmented Control */
.ap-seg {
  display: inline-flex;
  align-items: center;
  padding: 2.5px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.06);
  border: 0.5px solid var(--hairline);
}
.ap-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 25px;
  padding: 0 11px;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: var(--muted);
  font: 500 12px/1 inherit;
  cursor: pointer;
  transition: all 0.14s ease;
  white-space: nowrap;
}
.ap-seg-btn:hover { color: var(--fg); }
.ap-seg-btn.active {
  background: var(--surface-3);
  color: var(--fg);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
}
.ap-cnt {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.ap-nav-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

/* Apple Capsule Pills & Buttons */
.ap-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 27px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--hairline);
  background: var(--surface);
  color: var(--fg);
  font: 500 11.5px/1 inherit;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s, border-color 0.14s, transform 0.08s;
}
.ap-pill:hover:not(:disabled) {
  background: var(--surface-2);
  border-color: var(--hairline-strong);
}
.ap-pill:disabled { opacity: 0.4; cursor: not-allowed; }
.ap-pill.is-blue {
  background: var(--blue-tint);
  border-color: rgba(10, 132, 255, 0.42);
  color: #70b7ff;
}
.ap-pill.is-ghost {
  background: transparent;
  border-color: transparent;
  color: var(--muted);
}
.ap-pill.is-ghost:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.06);
  color: var(--fg);
}
.ap-pill svg { width: 13px; height: 13px; flex-shrink: 0; }

.ap-meter-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 25px;
  padding: 0 9px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--hairline);
  font-size: 11px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.ap-meter-chip.is-off { opacity: 0.32; }
.ap-meter-chip svg { width: 12px; height: 12px; }

.st-dot {
  width: 6.5px;
  height: 6.5px;
  border-radius: 50%;
  display: inline-block;
  flex-shrink: 0;
}
.st-dot.working { background: var(--blue); box-shadow: 0 0 8px var(--blue); }
.st-dot.done, .st-dot.ok { background: var(--green); }
.st-dot.waiting { background: var(--subtle); }
.st-dot.warn, .st-dot.relayed { background: var(--amber); }
.st-dot.err, .st-dot.error { background: var(--red); }

/* Main Spatial Canvas */
.ap-body-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  position: relative;
  overflow: hidden;
}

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

.phase-track {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-wrap: wrap;
}
.phase-step {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 500;
  color: var(--subtle);
}
.phase-step.done { color: var(--green); }
.phase-step.active {
  color: #70b7ff;
  background: var(--blue-tint);
  font-weight: 600;
}

/* Spatial Micro-Dot Matrix Stage */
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
    radial-gradient(rgba(255, 255, 255, 0.055) 1px, transparent 1px);
  background-size: 100% 100%, 24px 24px;
}

.spatial-svg {
  display: block;
  width: 100%;
  height: auto;
  max-height: calc(100vh - 118px);
  transition: transform 0.15s ease;
  transform-origin: center center;
}

/* SVG Apple Squircle Node Styling */
.zone-hdr {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.11em;
  fill: var(--subtle);
}
.node-g { cursor: pointer; }
.node-card {
  fill: var(--glass-solid);
  stroke: rgba(255, 255, 255, 0.11);
  stroke-width: 1;
  transition: stroke 0.16s ease, fill 0.16s ease;
}
.node-g:hover .node-card {
  fill: var(--surface-2);
  stroke: rgba(255, 255, 255, 0.28);
}
.node-g.is-selected .node-card {
  stroke: var(--blue);
  stroke-width: 1.8;
}
.node-g.st-working .node-card {
  stroke: var(--blue);
  stroke-width: 1.6;
}
.node-tile {
  fill: rgba(255, 255, 255, 0.05);
  stroke: rgba(255, 255, 255, 0.07);
  stroke-width: 0.75;
}
.node-handle {
  fill: var(--fg);
  font: 600 12px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", sans-serif;
  letter-spacing: -0.015em;
}
.node-model {
  fill: var(--muted);
  font: 500 10.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", sans-serif;
}
.node-tok {
  fill: var(--subtle);
  font: 500 10px ui-monospace, "SF Mono", Menlo, Consolas, monospace;
}
.node-score-bg {
  fill: rgba(48, 209, 88, 0.12);
  stroke: rgba(48, 209, 88, 0.32);
  stroke-width: 0.8;
}
.node-score-txt {
  fill: var(--green);
  font: 600 9.5px ui-monospace, "SF Mono", Menlo, monospace;
}

.silk-edge {
  fill: none;
  cursor: pointer;
  transition: stroke-opacity 0.15s, stroke-width 0.15s;
}
.silk-edge:hover { stroke-opacity: 1 !important; stroke-width: 2.2 !important; }
.edge-badge-bg {
  fill: var(--glass-solid);
  stroke-width: 0.9;
}
.edge-badge-txt {
  fill: var(--fg);
  font: 600 9.2px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
}

/* Floating Zoom Pill Bottom-Left */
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
.zoom-btn:hover { background: rgba(255,255,255,0.08); color: var(--fg); }

/* Apple Split Workspace Row: Canvas auto-resizes cleanly when Inspector opens (zero covered nodes!) */
.ap-workspace-row {
  flex: 1;
  display: flex;
  min-height: 0;
  overflow: hidden;
  position: relative;
}

/* Apple Frosted Glass Agent Inspector Dock */
.ap-inspector {
  width: 344px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border-left: 1px solid var(--hairline-strong);
  z-index: 30;
  overflow: hidden;
}
@media (max-width: 620px) {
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
.ins-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 13px 15px 11px;
  border-bottom: 1px solid var(--hairline);
}
.ins-body {
  padding: 12px 15px 14px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ins-label {
  font-size: 11px;
  font-weight: 500;
  color: var(--muted);
}
.ins-resolved-hint {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: #70b7ff;
  padding: 4px 9px;
  border-radius: 8px;
  background: var(--blue-tint);
}
.ins-msg-box {
  max-height: 128px;
  overflow-y: auto;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(0, 0, 0, 0.28);
  border: 1px solid var(--hairline);
  font-size: 12px;
  line-height: 1.52;
  color: var(--fg);
  white-space: pre-wrap;
}
.ins-composer {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px 11px;
  border-radius: 16px;
  background: rgba(0, 0, 0, 0.32);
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

.ap-send-btn {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: none;
  background: var(--blue);
  color: #fff;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
}
.ap-send-btn:hover:not(:disabled) { background: var(--blue-hover); }
.ap-send-btn:disabled { opacity: 0.35; cursor: not-allowed; }

.ap-icon-x {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: none;
  background: rgba(255, 255, 255, 0.07);
  color: var(--muted);
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  font-size: 12px;
}
.ap-icon-x:hover { background: rgba(255, 255, 255, 0.14); color: var(--fg); }

/* Configuration & Traces Pages */
.ap-page {
  flex: 1;
  overflow-y: auto;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 980px;
  width: 100%;
  margin: 0 auto;
}
.ap-group-card {
  background: var(--surface);
  border: 1px solid var(--hairline);
  border-radius: 16px;
  padding: 15px 17px;
}
.ap-grid-2 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 10px;
}
.ap-input, .ap-select {
  width: 100%;
  height: 33px;
  padding: 0 11px;
  border-radius: 10px;
  border: 1px solid var(--hairline-strong);
  background: var(--bg);
  color: var(--fg);
  font: 12.5px inherit;
  outline: none;
}
.ap-input:focus, .ap-select:focus { border-color: var(--blue); }

.strat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(215px, 1fr));
  gap: 10px;
}
.strat-tile {
  text-align: left;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid var(--hairline);
  background: var(--bg);
  color: var(--fg);
  cursor: pointer;
  transition: border-color 0.14s, background 0.14s;
}
.strat-tile:hover { border-color: var(--hairline-strong); background: var(--surface-2); }
.strat-tile.active { border-color: var(--blue); background: var(--blue-tint); }

.meter-bar {
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: var(--surface-3);
  overflow: hidden;
}
.meter-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.3s ease;
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 0;
}

.trace-item {
  padding: 12px 0;
  border-bottom: 1px solid var(--hairline);
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.trace-item:last-child { border-bottom: none; }
.trace-item.flash { background: var(--blue-tint); border-radius: 10px; padding: 10px; }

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
`;

const html = `<!doctype html>
<html lang="fr" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Teammates</title>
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
