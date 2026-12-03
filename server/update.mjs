// AI-generated with Claude Code, 2026-11-15, reviewed by Hyun Park
// New-version notice: npx keeps the copy it cached, so nothing tells people a newer Easel exists. The canvas asks the npm registry
// for easel-canvas's latest version (only that: one GET, nothing about the project) when the page loads and every few hours while it
// runs, keeping the answer an hour, and when it is newer says how this install updates: in one click where Easel can replace itself
// (npx's cache, a global install; see selfupdate.mjs), else the command to run. Silent whenever it cannot ask:
// EASEL_NO_UPDATE_CHECK=1, CI, a source checkout (git clone or submodule: updated with git), offline, a slow or broken registry.
import { accessSync, constants, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { TOOL_ROOT } from "./args.mjs";
import { easelHome } from "./registry.mjs";

export const HOUR = 60 * 60 * 1000;
/** How long an answer from the registry is kept (in memory and in <EASEL_HOME>/update.json) */
export const CACHE_MS = HOUR;
/** How often a running canvas asks again on its own (a page load asks too, when the answer is older than CACHE_MS) */
export const EVERY_MS = 3 * HOUR;
const REGISTRY = "https://registry.npmjs.org/easel-canvas/latest";

/** A plain release version, x.y.z: the only thing ever passed on to npm (never a tag, a range or a URL) */
export const validVersion = (v) => typeof v === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,6}$/.test(v);

/** a > b for x.y.z versions; a pre-release (0.3.0-beta.1) is older than its release and never offered */
export function isNewer(a, b) {
  const parse = (v) => String(v).replace(/^v/, "").split("-")[0].split(".").map((n) => parseInt(n, 10) || 0);
  if (/-/.test(String(a))) return false;
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return /-/.test(String(b)); // 0.3.0 is newer than 0.3.0-beta.1
}

/**
 * Where the running copy comes from, and so how it updates:
 * npx (npx's cache, <prefix>/_npx/<hash>/node_modules/easel-canvas): installs into that prefix in place, so plain `npx easel-canvas` starts
 * the new one too; global (<prefix>/lib/node_modules, or <prefix>\node_modules on Windows): `npm i -g` into that prefix; project (a
 * project's node_modules: its lockfile is the owner's call) and source (a checkout: git) only say the command; other: as npx.
 */
export function installKind(root = TOOL_ROOT) {
  const p = root.split(path.sep).join("/").replace(/\/+$/, "");
  if (existsSync(path.join(root, "app")) || existsSync(path.join(root, ".git"))) return { kind: "source", prefix: null };
  const m = p.match(/^(.*\/_npx\/[^/]+)\/node_modules\/easel-canvas$/);
  if (m) return { kind: "npx", prefix: m[1].split("/").join(path.sep) };
  const g = p.match(/^(.*)\/lib\/node_modules\/easel-canvas$/) ?? p.match(/^(.*\/npm)\/node_modules\/easel-canvas$/i);
  if (g) return { kind: "global", prefix: g[1].split("/").join(path.sep) };
  if (/\/node_modules\/easel-canvas$/.test(p)) return { kind: "project", prefix: null };
  return { kind: "other", prefix: null };
}

/** The command that updates the copy running from root: npx's cache, a project's node_modules, or a global install */
export function updateCommand(root = TOOL_ROOT) {
  const { kind } = installKind(root);
  return kind === "global" ? "npm i -g easel-canvas@latest" : kind === "project" ? "npm i -D easel-canvas@latest" : kind === "source" ? "git pull" : "npx easel-canvas@latest";
}

/** Whether Easel can replace this copy itself, and if not, why (shown under the row in plain words; see strings.update.why) */
export function selfUpdatable(root = TOOL_ROOT) {
  const { kind } = installKind(root);
  if (kind === "npx") return { self: true };
  if (kind === "global") {
    try {
      accessSync(path.dirname(root), constants.W_OK); // …/lib/node_modules: npm writes there
      return { self: true };
    } catch {
      return { self: false, why: "permission" };
    }
  }
  return { self: false, why: kind === "project" ? "project" : kind === "source" ? "source" : "other" };
}

/**
 * Resolves to { current, latest, command, kind, self, why? } when the registry has a newer version, else null; never throws.
 * The answer is kept CACHE_MS in <EASEL_HOME>/update.json. EASEL_UPDATE_URL points the check elsewhere (tests, trying it out from a
 * source checkout).
 */
export async function checkUpdate({ current, env = process.env, root = TOOL_ROOT, home = easelHome(env), now = Date.now(), fetchImpl = fetch } = {}) {
  try {
    if (env.EASEL_NO_UPDATE_CHECK === "1" || env.CI) return null;
    const url = env.EASEL_UPDATE_URL || REGISTRY;
    if (!env.EASEL_UPDATE_URL && existsSync(path.join(root, "app"))) return null;
    const file = path.join(home, "update.json");
    let latest = null;
    try {
      const c = JSON.parse(readFileSync(file, "utf8"));
      if (c.url === url && now - c.checkedAt < CACHE_MS && now >= c.checkedAt) latest = c.latest;
    } catch {}
    if (!latest) {
      const r = await fetchImpl(url, { signal: AbortSignal.timeout(2000), headers: { accept: "application/json" } });
      if (!r.ok) return null;
      latest = (await r.json())?.version;
      if (!validVersion(latest)) return null;
      mkdirSync(home, { recursive: true });
      writeFileSync(file, JSON.stringify({ url, checkedAt: now, latest }));
    }
    if (!validVersion(latest) || !isNewer(latest, current)) return null;
    const { kind } = installKind(root);
    return { current, latest, command: updateCommand(root), kind, ...selfUpdatable(root) };
  } catch {
    return null;
  }
}

/**
 * The server's view of the notice: get() answers from memory while the last check is younger than CACHE_MS, else asks again (one at a
 * time); a timer asks every EVERY_MS while the canvas runs (unref'd: it never keeps the process alive). onNews(u) is told the first time
 * each newer version is seen (the terminal line).
 */
export function createUpdater({ current, env = process.env, root = TOOL_ROOT, home, now = () => Date.now(), fetchImpl = fetch, onNews = () => {}, every = EVERY_MS } = {}) {
  let last = null; // { at, value }
  let pending = null;
  let told = null;
  const get = () => {
    if (last && now() - last.at < CACHE_MS && now() >= last.at) return Promise.resolve(last.value);
    pending ??= checkUpdate({ current, env, root, home: home ?? easelHome(env), now: now(), fetchImpl })
      .then((value) => {
        last = { at: now(), value };
        if (value && told !== value.latest) (told = value.latest), onNews(value);
        return value;
      })
      .finally(() => (pending = null));
    return pending;
  };
  const timer = setInterval(() => void get(), every);
  timer.unref?.();
  return { get, close: () => clearInterval(timer) };
}
