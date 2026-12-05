// AI-generated with Claude Code, 2026-12-06
// Runs at the end of prepack: stops npm pack / npm publish when the build is missing a file the package needs.
// 0.6.0 went out without dist/viewer/, which broke every HTML export ("No viewer build found").
import { statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const NEEDED = ["dist/index.html", "dist/favicon.svg", "dist/viewer/viewer.js", "dist/viewer/viewer.css"];

const missing = NEEDED.filter((f) => {
  try {
    return statSync(path.join(ROOT, f)).size === 0;
  } catch {
    return true;
  }
});
if (missing.length) {
  console.error(`pack-check: the build is missing ${missing.join(", ")}. Nothing was packed. Make sure no other build is running in this folder, then try again.`);
  process.exit(1);
}
