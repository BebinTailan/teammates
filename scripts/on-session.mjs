#!/usr/bin/env node
/**
 * Records the active conversationId on SessionStart so opening Teammates via `+`
 * in a brand-new discussion automatically starts with a clean 0-member state.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, "..");

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => {
  raw += c;
});
process.stdin.on("end", () => {
  try {
    const payload = raw.trim() ? JSON.parse(raw) : {};
    const sid = String(payload.conversationId || "")
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 72);
    if (sid) {
      const dataDir = process.env.PLUGIN_DATA || path.join(PLUGIN_ROOT, "data");
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(
        path.join(dataDir, "active_session.json"),
        JSON.stringify({
          sessionId: sid,
          cwd: String(payload.cwd || ""),
          updatedAt: new Date().toISOString(),
        }),
        { encoding: "utf8", mode: 0o600 }
      );
    }
  } catch {
    // fail open
  }
  process.stdout.write("{}\n");
});
