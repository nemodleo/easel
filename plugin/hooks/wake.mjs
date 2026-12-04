#!/usr/bin/env node
// AI-generated with Claude Code, 2026-12-04, reviewed by Hyun Park
// Claude Code hook (plugin/hooks/claude-code.json, declared in plugin/.claude-plugin/plugin.json only, SessionStart + Stop, asyncRewake): waits in the background while the session is idle
// and wakes it when the person sends a request from the Easel canvas to "the agent you're already talking to". Exit 2 wakes the
// session and shows our one stderr line to Claude; exit 0 ends quietly. Self-contained on purpose: the plugin folder is installed
// on its own (sparse), without the rest of the package, so nothing here imports from server/.
//
// What it does, in order:
//   1. EASEL_NO_WAKE=1, Windows, or anything unexpected: exit 0.
//   2. One watcher per session: a lock file with our pid under <EASEL_HOME or ~/.easel>/wake/locks (stale-safe: a dead pid or a
//      lock not refreshed for LOCK_STALE_MS is taken over). Another live watcher for this session: exit 0.
//   3. Every few seconds: find the running canvas for the session's folder in the registry (<EASEL_HOME>/servers, read only; never
//      starts a canvas), check that its AI requests go to the session agent (mode "host"), and list the waiting requests meant for
//      Claude Code (GET /api/requests?context=0, without agent headers, so the canvas does not count it as an agent looking).
//   4. Each waiting request id is announced once per canvas: a claim file created with O_EXCL under wake/announced/<canvas>/. The
//      first watcher to claim an id wakes its session; every other watcher (other sessions on the same project, a re-armed watcher
//      after a turn that did not take it) stays quiet about it. Claims of requests that are no longer waiting are removed, so a
//      request that becomes waiting again (retry, or the agent that took it left) is announced again.
//   5. Ends quietly (exit 0) a minute before the hook timeout (--for <seconds>), when its parent goes away, or on SIGTERM.
// The stderr line never carries request text (it is the person's input, untrusted here): only a count and what to do.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const AGENT_LABEL = "Claude Code";
export const POLL_MS = 2000;
export const IDLE_POLL_MS = 5000;
export const LOCK_STALE_MS = 60 * 1000;
export const DEFAULT_FOR_S = 3540;

export const easelHome = (env = process.env) => env.EASEL_HOME || path.join(os.homedir(), ".easel");

/* ---------- Pure logic ---------- */

/** The hook's stdin JSON → the fields we use; anything unparsable gives empty fields */
export function parseInput(text, env = process.env) {
  let j = {};
  try {
    j = JSON.parse(text || "{}") ?? {};
  } catch {
    j = {};
  }
  const str = (v) => (typeof v === "string" && v ? v : null);
  return { sessionId: str(j.session_id), cwd: str(j.cwd) ?? str(env.CLAUDE_PROJECT_DIR) ?? process.cwd(), event: str(j.hook_event_name) };
}

/** --for <seconds>: how long to watch at most; defaults to just under the default asyncRewake timeout we ship */
export function parseFor(argv) {
  const i = argv.indexOf("--for");
  const n = i >= 0 ? Number(argv[i + 1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_FOR_S;
}

/** Resolved path (links like /var → /private/var); a folder that does not exist resolves through its nearest existing parent */
export const real = (p) => {
  const abs = path.resolve(p);
  try {
    return fs.realpathSync(abs);
  } catch {
    const up = path.dirname(abs);
    return up === abs ? abs : path.join(real(up), path.basename(abs));
  }
};
export const within = (child, parent) => {
  const r = path.relative(parent, child);
  return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
};

/**
 * The canvas for a session folder (paths already resolved): the entry whose root contains cwd (longest root wins), else the only one
 * below cwd. Stricter than the MCP server's choice on purpose: it never falls back to "the only canvas running", so a session in an
 * unrelated folder is not woken for someone else's project.
 */
export function pickCanvas(entries, cwd) {
  const around = entries.filter((e) => within(cwd, e.root)).sort((a, b) => b.root.length - a.root.length);
  if (around.length) return around[0];
  const below = entries.filter((e) => within(e.root, cwd));
  return below.length === 1 ? below[0] : null;
}

/** Waiting requests meant for this agent: not taken, and addressed to any agent or to this one by label */
export function waitingForMe(requests, label = AGENT_LABEL) {
  if (!Array.isArray(requests)) return [];
  return requests.filter((r) => r && typeof r.id === "string" && r.state === "waiting" && (r.for === "any agent" || String(r.for ?? "").toLowerCase() === label.toLowerCase()));
}

/** The one line Claude sees: a count and what to do, never the request text */
export function wakeLine(n) {
  const many = n !== 1;
  return `Easel: ${n} new request${many ? "s" : ""} from the person on the Easel canvas. Handle ${many ? "them" : "it"} now as /easel:requests does: list_requests, then take_request and finish_request for each.`;
}

/** A request id as a file name (ids are like c1abc23; anything else is reduced to safe characters) */
export const idFile = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
/** Announcement folder for one canvas, keyed by its design folder */
export const announcedDir = (home, canvasDir) => path.join(home, "wake", "announced", crypto.createHash("sha1").update(real(canvasDir)).digest("hex").slice(0, 16));

/** Claims ids not announced before (O_EXCL: only one watcher wins each id); returns the ones this call claimed */
export function claim(dir, ids) {
  fs.mkdirSync(dir, { recursive: true });
  const won = [];
  for (const id of ids) {
    try {
      fs.writeFileSync(path.join(dir, idFile(id)), `${new Date().toISOString()}\n`, { flag: "wx" });
      won.push(id);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
  return won;
}

/** Drops claims for ids that are no longer waiting, so a request that is waiting again later is announced again */
export function prune(dir, waitingIds) {
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  const keep = new Set(waitingIds.map(idFile));
  for (const n of names) if (!keep.has(n)) fs.rmSync(path.join(dir, n), { force: true });
}

export const pidAlive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};

/** One watcher per session. True when we hold the lock; a lock whose pid is gone or that was not refreshed lately is taken over */
export function acquireLock(file, { pid = process.pid, now = Date.now(), staleMs = LOCK_STALE_MS, alive = pidAlive } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let i = 0; i < 2; i++) {
    try {
      fs.writeFileSync(file, `${pid}\n`, { flag: "wx" });
      return true;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    let other = NaN;
    let mtime = 0;
    try {
      other = Number(fs.readFileSync(file, "utf8").trim());
      mtime = fs.statSync(file).mtimeMs;
    } catch {
      continue; // removed in between: try again
    }
    if (other !== pid && alive(other) && now - mtime < staleMs) return false;
    fs.rmSync(file, { force: true });
  }
  return false;
}
/** Keeps our lock fresh (a live watcher's lock never looks stale) */
export const touchLock = (file, now = new Date()) => {
  try {
    fs.utimesSync(file, now, now);
  } catch {
    /* gone: the next check takes it again or another watcher has it */
  }
};
/** Removes the lock only if it is still ours */
export function releaseLock(file, pid = process.pid) {
  try {
    if (Number(fs.readFileSync(file, "utf8").trim()) === pid) fs.rmSync(file, { force: true });
  } catch {
    /* already gone */
  }
}
export const lockFile = (home, sessionId) => path.join(home, "wake", "locks", `${idFile(sessionId || "no-session")}.lock`);

/* ---------- The canvas (read only) ---------- */

function readEntries(home) {
  const d = path.join(home, "servers");
  let names = [];
  try {
    names = fs.readdirSync(d).filter((n) => /^\d+\.json$/.test(n));
  } catch {
    return [];
  }
  const out = [];
  for (const n of names) {
    try {
      const e = JSON.parse(fs.readFileSync(path.join(d, n), "utf8"));
      if (Number.isInteger(e.port) && e.dir && e.root) out.push(e);
    } catch {
      /* half-written: skip */
    }
  }
  return out;
}

const getJson = async (port, p, ms = 1500) => {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${p}: ${r.status}`);
  return r.json();
};

/** The live canvas for cwd, checked the way the MCP server does (/api/health serves the same design folder) */
export async function findCanvas(home, cwd) {
  const live = [];
  for (const e of readEntries(home)) {
    if (!pidAlive(e.pid)) continue;
    try {
      const h = await getJson(e.port, "/api/health", 800);
      if (real(h.dir) === real(e.dir)) live.push({ ...e, root: real(e.root) });
    } catch {
      /* not answering */
    }
  }
  return pickCanvas(live, real(cwd));
}

/** One look: null when there is nothing to say (no canvas, other mode, unreachable), else the waiting requests meant for us */
export async function look(canvas) {
  const s = await getJson(canvas.port, "/api/requests/settings");
  if (s?.mode !== "host") return { off: true, waiting: [] };
  const r = await getJson(canvas.port, "/api/requests?context=0");
  return { off: false, waiting: waitingForMe(r?.requests) };
}

/* ---------- Main ---------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readStdin(ms = 2000) {
  if (process.stdin.isTTY) return Promise.resolve("");
  return new Promise((resolve) => {
    let buf = "";
    const done = () => resolve(buf);
    setTimeout(done, ms).unref();
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (d) => (buf += d));
    process.stdin.on("end", done);
    process.stdin.on("error", done);
  });
}

export async function main({ argv = process.argv.slice(2), env = process.env } = {}) {
  if (env.EASEL_NO_WAKE === "1" || process.platform === "win32") return 0;
  const input = parseInput(await readStdin(), env);
  const home = easelHome(env);
  const lock = lockFile(home, input.sessionId);
  const log = env.EASEL_WAKE_LOG ? (m) => fs.appendFileSync(env.EASEL_WAKE_LOG, `${new Date().toISOString()} ${process.pid} ${m}\n`) : () => {};
  log(`start event=${input.event} session=${input.sessionId} cwd=${input.cwd}`);
  if (!acquireLock(lock)) {
    log("another watcher holds this session: exit 0");
    return 0;
  }
  let stopped = false;
  const stop = () => {
    stopped = true;
    releaseLock(lock);
  };
  for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"])
    process.on(sig, () => {
      log(`${sig}: exit 0`);
      stop();
      process.exit(0);
    });
  const parent = process.ppid;
  const until = Date.now() + Math.max(1, parseFor(argv) - 60) * 1000;
  const pollMs = Number(env.EASEL_WAKE_POLL_MS) || POLL_MS;
  const idleMs = Number(env.EASEL_WAKE_IDLE_MS) || IDLE_POLL_MS;
  let canvas = null;
  let lastFind = 0;
  try {
    while (!stopped && Date.now() < until) {
      if (process.ppid !== parent) {
        log("parent gone: exit 0");
        break;
      }
      touchLock(lock);
      if (!canvas || Date.now() - lastFind >= idleMs) {
        lastFind = Date.now();
        canvas = await findCanvas(home, input.cwd).catch(() => null);
      }
      if (!canvas) {
        await sleep(idleMs);
        continue;
      }
      let seen;
      try {
        seen = await look(canvas);
      } catch {
        canvas = null; // restarted, gone, or a canvas without requests: look it up again after a pause
        await sleep(idleMs);
        continue;
      }
      if (!seen.off) {
        const dir = announcedDir(home, canvas.dir);
        const ids = seen.waiting.map((r) => r.id);
        prune(dir, ids);
        const won = claim(dir, ids);
        if (won.length) {
          log(`wake: ${won.length} request(s) on port ${canvas.port}`);
          stop();
          await new Promise((r) => process.stderr.write(wakeLine(won.length) + "\n", r));
          return 2;
        }
      }
      await sleep(pollMs);
    }
  } catch (e) {
    log(`error: ${e?.message ?? e}`);
  }
  stop();
  log("end: exit 0");
  return 0;
}

if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  main()
    .then((code) => process.exit(code))
    .catch(() => process.exit(0));
}
