// AI-generated with Claude Code, 2026-12-03, reviewed by Hyun Park
// One-click update, where Easel can replace itself (an npx cache or a global install; see update.mjs installKind): npm installs
// easel-canvas@<x.y.z> into the prefix this copy runs from, the version on disk is checked, and only then is the canvas handed over to
// the new files (bin/server.mjs: the old server closes its port, starts the new one on the same port and folder, and goes back to
// listening if the new one does not answer). Nothing from the registry reaches a shell: the version must be x.y.z and npm is spawned
// with an argument array. EASEL_UPDATE_INSTALLER (a JSON argument array, as DESIGN_CANVAS_AGENT_CMD) stands in for npm in tests.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { TOOL_ROOT } from "./args.mjs";
import { installKind, validVersion } from "./update.mjs";

/** How to run npm without a shell: node + npm-cli.js beside this node when it is there (also on Windows, where npm is a .cmd), else npm */
export function npmCommand({ execPath = process.execPath, exists = existsSync, platform = process.platform } = {}) {
  const dir = path.dirname(execPath);
  for (const cli of [path.join(dir, "node_modules/npm/bin/npm-cli.js"), path.join(dir, "../lib/node_modules/npm/bin/npm-cli.js")]) if (exists(cli)) return [execPath, cli];
  return platform === "win32" ? null : ["npm"];
}

/** npm's arguments for this install kind: into npx's cache dir as its own package, or -g into the global prefix this copy lives under */
export function installArgs(kind, prefix, version) {
  if (!validVersion(version)) throw new Error(`Not a release version: ${String(version).slice(0, 40)}`);
  if (!prefix || !path.isAbsolute(prefix)) throw new Error("No install folder");
  const common = ["--no-audit", "--no-fund", "--loglevel=error"];
  if (kind === "npx") return ["install", `easel-canvas@${version}`, "--prefix", prefix, ...common];
  if (kind === "global") return ["install", "-g", `easel-canvas@${version}`, "--prefix", prefix, ...common];
  throw new Error(`Easel cannot update itself here (${kind})`);
}

/** Why an install failed, in a word the page turns into plain words (strings.update.why): permission, network or failed */
export function classifyInstallFailure(text = "", code = null) {
  if (/EACCES|EPERM|permission denied|operation not permitted/i.test(text)) return "permission";
  if (/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|ECONNREFUSED|network|fetch failed|ENETUNREACH/i.test(text)) return "network";
  if (code === "ENOENT") return "nonpm";
  return "failed";
}

/** The version in <root>/package.json, or null */
export function versionOnDisk(root) {
  try {
    const v = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
    return validVersion(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * Installs easel-canvas@version where the copy at root came from. Resolves to { ok: true, root } (the folder to start the new server
 * from, its package.json at that version) or { ok: false, why, detail }; never throws. Times out after `timeout` (npm hanging on a
 * registry that does not answer).
 */
export async function install({ version, root = TOOL_ROOT, env = process.env, spawnImpl = spawn, timeout = 180_000, npm = npmCommand() } = {}) {
  try {
    const { kind, prefix } = installKind(root);
    const args = installArgs(kind, prefix, version);
    let cmd;
    if (env.EASEL_UPDATE_INSTALLER) {
      const fake = JSON.parse(env.EASEL_UPDATE_INSTALLER);
      if (!Array.isArray(fake) || !fake.every((a) => typeof a === "string")) throw new Error("EASEL_UPDATE_INSTALLER is not an argument array");
      cmd = [...fake, ...args];
    } else {
      if (!npm) return { ok: false, why: "nonpm", detail: "npm was not found beside node" };
      cmd = [...npm, ...args];
    }
    const out = await new Promise((resolve) => {
      let text = "";
      const p = spawnImpl(cmd[0], cmd.slice(1), { stdio: ["ignore", "pipe", "pipe"], env: { ...env, npm_config_update_notifier: "false" }, windowsHide: true });
      const t = setTimeout(() => (p.kill("SIGTERM"), (text += "\nTimed out (network)")), timeout);
      p.stdout?.on("data", (d) => (text += d));
      p.stderr?.on("data", (d) => (text += d));
      p.on("error", (e) => (clearTimeout(t), resolve({ code: e.code ?? "error", text: text + String(e.message) })));
      p.on("close", (code) => (clearTimeout(t), resolve({ code, text })));
    });
    if (out.code !== 0) return { ok: false, why: classifyInstallFailure(out.text, out.code), detail: out.text.trim().split("\n").slice(-3).join("\n").slice(0, 400) };
    const got = versionOnDisk(root);
    if (got !== version) return { ok: false, why: "failed", detail: `After the install ${root} holds ${got ?? "no version"}, not ${version}` };
    if (!existsSync(path.join(root, "bin", "server.mjs"))) return { ok: false, why: "failed", detail: "The new copy has no bin/server.mjs" };
    return { ok: true, root };
  } catch (e) {
    return { ok: false, why: "failed", detail: String(e?.message ?? e) };
  }
}

/** Polls http://127.0.0.1:port/api/health until a server with another pid answers, or the time is up; false if `alive()` says the new process died */
export async function waitForNew({ port, pid, ms = 30_000, alive = () => true, fetchImpl = fetch }) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!alive()) return false;
    try {
      const r = await fetchImpl(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1000) });
      if (r.ok && (await r.json()).pid !== pid) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}
