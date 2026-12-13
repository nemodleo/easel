// AI-generated with Claude Code, 2026-10-09, reviewed by Hyun Park
// App server: static serving of the design folder + API + WS + (dev) Vite middleware. docs/dev/PLAN.md ch. 4.
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import chokidar from "chokidar";
import { WebSocketServer } from "ws";

import { cleanAgent } from "./agents.mjs";
import { TOOL_ROOT } from "./args.mjs";
import { createBoardStore } from "./board.mjs";
import { isTrackedRel } from "./copies.mjs";
import { rootOf, toPosix } from "./fsutil.mjs";
import { createHistory, requestScope } from "./history.mjs";
import { contentHash } from "./livePatch.mjs";
import { createOccupancy } from "./occupancy.mjs";
import { createStamps } from "./stamps.mjs";
import { isAlive, readEntries, real, writeEntry } from "./registry.mjs";
import { install } from "./selfupdate.mjs";
import { readFileSync } from "node:fs";
import { createUpdater } from "./update.mjs";

export const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
};

export function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": MIME[".json"], "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

export async function readBody(req, limit = 4 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error("body too large"), { status: 413 });
    chunks.push(c);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

/** Host names a browser uses for this local server; anything else is a DNS-rebinding page */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9.-]+\.localhost)(:\d+)?$/i;

/**
 * Every request and the WebSocket: the Host must be a loopback name (localhost, 127.0.0.1, [::1], *.localhost). A page on another
 * name that resolves to 127.0.0.1 (DNS rebinding) is its own origin, so the browser would let it read our answers; refusing its Host
 * stops that for reads as well as writes. The port is not compared: a port forward (ssh -L) keeps the name but changes the port.
 */
export function hostAllowed(headers) {
  return LOCAL_HOST.test(String(headers.host ?? ""));
}

/**
 * State-changing requests and the WebSocket: refused when they come from another web page in the user's browser.
 * No Origin header (CLI, MCP server, curl) or the page's own origin is allowed; the Host must be a local name.
 */
export function originAllowed(headers) {
  const host = String(headers.host ?? "");
  if (!hostAllowed(headers)) return false;
  const o = headers.origin;
  if (o == null) return true;
  try {
    const u = new URL(o);
    return (u.protocol === "http:" || u.protocol === "https:") && u.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false; // "null" (sandboxed frames, file://) and anything unparsable
  }
}

/** Who sent a request: agent and in-app run (MCP, chat runs), browser id and person's name (the app; the name is URI-encoded so any script fits a header) */
export function scopeOf(headers) {
  const h = (k) => cleanAgent(headers[k]) || undefined;
  let person = headers["x-easel-author"];
  try {
    person = person == null ? undefined : decodeURIComponent(String(person));
  } catch {
    /* not encoded: kept as sent */
  }
  return { agent: h("x-easel-agent"), run: h("x-easel-run"), client: h("x-easel-client"), person: cleanAgent(person) || undefined };
}

/** Allow only paths inside dir (blocks ../ escapes) */
export function safeJoin(root, rel) {
  const p = path.resolve(root, "." + path.posix.normalize("/" + rel));
  if (p !== root && !p.startsWith(root + path.sep)) return null;
  return p;
}

// When serving screen HTML, inject an error-collecting script into <head> (the file is untouched). The parent window (canvas) gathers them into the errored boards list
const PROBE_TAG = `<script data-dc-probe data-dc-src="@SRC@">(function(){var f=decodeURIComponent(location.pathname.replace(/^\\/screens\\//,""));function send(m){try{if(parent!==window)parent.postMessage(Object.assign({type:"dc-error",file:f},m),"*")}catch(e){}}send({start:true});addEventListener("error",function(e){var t=e.target;if(t&&t!==window&&(t.src||t.href)){send({kind:"resource",message:"Failed to load: "+(t.getAttribute("src")||t.getAttribute("href"))})}else{send({kind:"script",message:String(e.message||e),line:e.lineno,col:e.colno})}},true);addEventListener("unhandledrejection",function(e){send({kind:"script",message:"Promise: "+String(e.reason&&e.reason.message||e.reason)})});addEventListener("load",function(){send({loaded:true})});function tw(){var el=document.getElementById("board-tweaks");if(!el)return;try{var d=JSON.parse(el.textContent);for(var k in d){var t=d[k];if(!t||typeof t!=="object")continue;var v=t.type==="boolean"?(t.value?"1":"0"):String(t.value)+(t.type==="number"&&t.unit?t.unit:"");if(t.var)document.documentElement.style.setProperty(t.var,v);document.documentElement.setAttribute("data-tweak-"+k,t.type==="boolean"?(t.value?"on":"off"):String(t.value))}}catch(e){send({kind:"script",message:"board-tweaks JSON error: "+e.message})}}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",tw);else tw()})()</script>`;
/** src: the content hash of the file as served (data-dc-src), so the app knows which version of the file a board shows */
export function injectProbe(html, src = contentHash(html)) {
  const PROBE = PROBE_TAG.replace("@SRC@", src);
  const m = /<meta[^>]*charset[^>]*>/i.exec(html) ?? /<head[^>]*>/i.exec(html) ?? /<html[^>]*>/i.exec(html) ?? /<!doctype[^>]*>/i.exec(html);
  return m ? html.slice(0, m.index + m[0].length) + PROBE + html.slice(m.index + m[0].length) : PROBE + html;
}

async function serveScreen(res, file) {
  try {
    const html = injectProbe(await fs.readFile(file, "utf8"));
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": Buffer.byteLength(html), "Cache-Control": "no-store" });
    res.end(html);
    return true;
  } catch {
    return false;
  }
}

async function serveFile(res, file) {
  try {
    const st = await fs.stat(file);
    if (!st.isFile()) return false;
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "Content-Length": st.size,
      "Cache-Control": "no-store",
    });
    createReadStream(file).pipe(res);
    return true;
  } catch {
    return false;
  }
}

/** Rebuild if files under app/ are newer than dist/index.html, or the export viewer (dist/viewer) is missing */
async function appIsStale(distDir) {
  const built = await fs.stat(path.join(distDir, "index.html")).catch(() => null);
  if (!built) return true;
  if (existsSync(path.join(TOOL_ROOT, "app")) && !existsSync(path.join(distDir, "viewer", "viewer.js"))) return true;
  if (existsSync(path.join(TOOL_ROOT, "app/live")) && !existsSync(path.join(distDir, "live", "room", "guest.js"))) return true;
  let newest = 0;
  const walk = async (d) => {
    for (const e of await fs.readdir(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else newest = Math.max(newest, (await fs.stat(p)).mtimeMs);
    }
  };
  // Installed from npm the app sources are not shipped, only the prebuilt dist/: never rebuild then
  if (!existsSync(path.join(TOOL_ROOT, "app"))) return false;
  await walk(path.join(TOOL_ROOT, "app"));
  for (const f of ["vite.config.mjs", "package.json"]) newest = Math.max(newest, (await fs.stat(path.join(TOOL_ROOT, f))).mtimeMs);
  return newest > built.mtimeMs;
}

/** Listens on 127.0.0.1:port; with autoPort a busy port moves on to the next ones (up to +20). Resolves to the port used */
export async function listen(server, port, autoPort = false) {
  for (let p = port; ; p++) {
    try {
      await new Promise((resolve, reject) => {
        const fail = (e) => {
          server.off("listening", ok);
          reject(e);
        };
        const ok = () => {
          server.off("error", fail);
          resolve();
        };
        server.once("error", fail);
        server.once("listening", ok);
        server.listen(p, "127.0.0.1");
      });
      return p;
    } catch (e) {
      if (e.code !== "EADDRINUSE") throw e;
      if (!autoPort) throw Object.assign(new Error(`Port ${p} is already in use. Pick another with --port <n>, or leave --port out to use the next free one.`), { code: "EADDRINUSE" });
      if (p >= port + 20) throw Object.assign(new Error(`Ports ${port}–${p} are all in use. Pick one with --port <n>.`), { code: "EADDRINUSE" });
    }
  }
}

/** Tracked for undo of outside changes: every .html under screens/ (any depth) and board.json */
function trackedFiles(store) {
  const rel = (p) => toPosix(path.relative(store.screensDir, p));
  return {
    list: async () => [...(await store.listScreenFiles()).map((f) => path.join(store.screensDir, f)), store.boardPath],
    isTracked: (p) => p === store.boardPath || (p.endsWith(".html") && !rel(p).startsWith("..") && !rel(p).split("/").some((s) => s.startsWith("."))),
    name: (p) => (p === store.boardPath ? "board.json" : rel(p)),
  };
}

/** Who wrote a board, from a history step: an agent (MCP or an in-app run) starts or keeps holding it; a change found on disk with no
 *  author keeps an agent that claimed the board busy; a board file that is gone has nobody on it */
function noteWriters(occupancy, screensDir, step, changes) {
  for (const c of changes) {
    const rel = toPosix(path.relative(screensDir, c.path));
    if (!c.path.endsWith(".html") || rel.startsWith("..")) continue;
    if (c.after == null) occupancy.forget(rel);
    else if (step.by) occupancy.agentWrite(rel, step.by, { run: step.run, client: step.client, before: c.before });
    else if (step.outside) occupancy.touch(rel);
  }
}

/**
 * register: write the running-canvas entry (~/.easel/servers/<port>.json, or under EASEL_HOME) for MCP discovery.
 * autoPort: when the port is busy, try the next ones instead of failing (for a port the user did not choose).
 * updateCheck: ask the npm registry once a day whether a newer Easel exists (the CLI only; see update.mjs).
 */
/** The version of the code this process runs, read when it loaded: after a failed hand-over the files on disk may be newer */
const RUNNING_VERSION = JSON.parse(readFileSync(path.join(TOOL_ROOT, "package.json"), "utf8")).version;

export async function createServer({ dir, port, dev = true, extraRoutes = [], autoPort = false, register = false, updateCheck = false }) {
  if (!existsSync(dir)) throw new Error(`Design folder not found: ${dir}`);
  let history;
  const store = createBoardStore(dir, { onWrite: (p, text) => history.note(p, text) });
  // Who is on which board: in memory, sent to every browser when it changes
  const occupancy = createOccupancy({ onChange: (boards) => ctx.broadcast({ type: "occupancy", boards }) });
  history = createHistory({ ...trackedFiles(store), onStep: (step, changes) => noteWriters(occupancy, store.screensDir, step, changes) });
  // boot: when this server started; the chat shows "Easel restarted" when it changes (the undo history did not survive)
  // stamps: each board's render stamp (server/stamps.mjs), the version of its zoomed-out thumbnail
  const ctx = { dir, store, history, occupancy, stamps: createStamps(dir), broadcast: () => {}, boot: new Date().toISOString() };
  await history.seed();

  // App UI: on startup, build once if the app source is newer than dist, then serve dist statically.
  // (The Vite dev server is not used: even with HMR off it injects a websocket client that causes console errors)
  const distDir = path.join(TOOL_ROOT, "dist");
  if (dev && (await appIsStale(distDir))) {
    const { build } = await import("vite");
    await build({ root: path.join(TOOL_ROOT, "app"), configFile: path.join(TOOL_ROOT, "vite.config.mjs"), logLevel: "warn" });
    // Second entry: the view-only viewer that Share › Export copies next to the screens (the first build empties dist/)
    await build({ root: path.join(TOOL_ROOT, "app"), configFile: path.join(TOOL_ROOT, "vite.config.mjs"), logLevel: "warn", mode: "viewer" });
    // Third: the live-share guest canvas and its link page (dist/live), as `npm run build` makes them, so a local relay serves the
    // guest page that matches this app
    await build({ root: path.join(TOOL_ROOT, "app"), configFile: path.join(TOOL_ROOT, "vite.config.mjs"), logLevel: "warn", mode: "guest" });
    await new Promise((resolve, reject) => execFile(process.execPath, [path.join(TOOL_ROOT, "tools/live-build.mjs")], { cwd: TOOL_ROOT }, (e) => (e ? reject(e) : resolve())));
  }
  if (!existsSync(path.join(distDir, "index.html"))) throw new Error("No app build found (running with npm start creates it)");

  const LOCKED = /^\/api\/(board|boards\/|history\/|edit|undo|redo|place|notes|pages|comments|chat\/(revert|undo-run|redo-run))/;
  // Screens folder as the agent sees it: relative to the project root
  const screensRel = toPosix(path.relative(rootOf(dir), store.screensDir)) || "screens";
  // New-version notice (update.mjs): asked now, when a page loads (an answer older than an hour is asked again) and every few hours;
  // the terminal says it once per new version. ctx.updateState: the one-click update's phase (installing, restarting, failed), kept
  // across a failed hand-over by bin/server.mjs; ctx.busy and ctx.handover are set by routes.mjs and bin/server.mjs
  const current = RUNNING_VERSION;
  const updater = updateCheck
    ? createUpdater({ current, onNews: (u) => console.log(`Easel ${u.latest} is out (you have ${u.current}). ${u.self ? "Update from the project menu, or run" : "Update:"} ${u.command}${u.self ? "" : ", then restart"}.`) })
    : null;
  const update = updater ? updater.get() : Promise.resolve(null);
  ctx.updateState ??= null;
  const setUpdateState = (s) => {
    ctx.updateState = s;
    ctx.broadcast({ type: "update-state" });
  };
  const routes = [
    ["GET", "/api/update", async (req, res) => sendJson(res, 200, { update: updater ? await updater.get() : null, current, state: ctx.updateState, busy: !!ctx.busy?.() })],
    // One click: only the app page itself may ask (an Origin header of this canvas, JSON body); one at a time; never during an Easel AI
    // run; install, check the version on disk, then hand over under the store's lock so no write is cut in half
    [
      "POST",
      "/api/update",
      async (req, res) => {
        if (!req.headers.origin || !originAllowed(req.headers) || !/^application\/json\b/.test(req.headers["content-type"] ?? "")) return sendJson(res, 403, { error: "Only the canvas page can update it" });
        await readBody(req);
        const u = updater ? await updater.get() : null;
        if (!u) return sendJson(res, 409, { error: "Up to date", why: "uptodate" });
        if (!u.self) return sendJson(res, 409, { error: "Easel cannot update itself here", why: u.why, command: u.command });
        if (!ctx.handover) return sendJson(res, 409, { error: "Easel cannot restart itself here", why: "other", command: u.command });
        if (ctx.busy?.()) return sendJson(res, 409, { error: "An AI run is going", why: "busy" });
        if (ctx.updateState && ctx.updateState.phase !== "failed") return sendJson(res, 409, { error: "Already updating", why: "updating" });
        setUpdateState({ phase: "installing", to: u.latest });
        sendJson(res, 202, { ok: true, to: u.latest });
        const r = await install({ version: u.latest });
        if (!r.ok) return setUpdateState({ phase: "failed", to: u.latest, why: r.why, detail: r.detail, command: u.command });
        setUpdateState({ phase: "restarting", to: u.latest });
        const handed = await store.exclusive(() => ctx.handover(r.root)).catch(() => false);
        if (!handed) setUpdateState({ phase: "failed", to: u.latest, why: "restart", command: u.command });
      },
    ],
    ["GET", "/api/health", async (req, res) => sendJson(res, 200, { ok: true, dir, root: rootOf(dir), screens: screensRel, pid: process.pid })],
    // Other Easel canvases running on this machine (the registry easel-canvas status reads), for the project menu: only those that
    // answer for their own folder, never this one. Title from each one's board.json; nothing else of theirs is read
    [
      "GET",
      "/api/projects",
      async (req, res) => {
        const me = real(dir);
        const entries = readEntries().filter((e) => real(e.dir) !== me);
        const live = (await Promise.all(entries.map(async (e) => ((await isAlive(e, 600)) ? e : null)))).filter(Boolean);
        const projects = await Promise.all(
          live.map(async (e) => {
            let title = null;
            try {
              title = JSON.parse(await fs.readFile(path.join(e.dir, "board.json"), "utf8")).title ?? null;
            } catch {
              /* no title: the folder's name */
            }
            return { port: e.port, title: title || path.basename(e.root), root: e.root };
          }),
        );
        sendJson(res, 200, { projects });
      },
    ],
    [
      "GET",
      "/api/board",
      async (req, res) => {
        const { board, files, missing } = await store.syncBoard();
        sendJson(res, 200, { board, files, missing, dir, screens: screensRel, stamps: await ctx.stamps.stampAll(files) });
      },
    ],
    [
      "GET",
      "/api/file",
      async (req, res, url) => {
        const f = url.searchParams.get("f") ?? "";
        const p = safeJoin(store.screensDir, f);
        if (!p || !f.endsWith(".html")) return sendJson(res, 400, { error: "Invalid file" });
        try {
          const html = await fs.readFile(p, "utf8");
          res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
          res.end(html);
        } catch {
          sendJson(res, 404, { error: "File not found" });
        }
      },
    ],
    // Requests that change boards/files/comments run one at a time via store.exclusive (so they never overlap auto-placement or lose a read-modify-write)
    ...extraRoutes.map((r) => [r[0], r[1], (req, res, url) => (r[0] !== "GET" && LOCKED.test(r[1]) ? store.exclusive(() => r[2](req, res, url, ctx)) : r[2](req, res, url, ctx))]),
  ];

  // Every "METHOD /path" this server answers: the live-share inventory test checks each one is classified (server/live/inventory.mjs)
  ctx.routeTable = routes.map(([m, p]) => `${m} ${p}`);

  const server = http.createServer(async (req, res) => {
    // Reads too (board files, thumbnails, GET /api/*): a foreign Host name is a rebinding page, refused before anything is read
    if (!hostAllowed(req.headers)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      return res.end("Easel answers on localhost only");
    }
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    try {
      // Design folder: static files like /screens/*, /assets/* (same origin, so iframes can access contentDocument)
      if (req.method === "GET" && (url.pathname.startsWith("/screens/") || url.pathname.startsWith("/assets/"))) {
        const p = safeJoin(dir, decodeURIComponent(url.pathname.slice(1)));
        if (p && url.pathname.startsWith("/screens/") && p.endsWith(".html") && (await serveScreen(res, p))) return;
        if (p && (await serveFile(res, p))) return;
        res.writeHead(404);
        return res.end("not found");
      }
      if (req.method !== "GET" && req.method !== "HEAD" && url.pathname.startsWith("/api/") && !originAllowed(req.headers)) return sendJson(res, 403, { error: "Cross-origin request refused" });
      for (const [m, p, h] of routes) {
        // Who sent a write (MCP clients send their agent name, in-app runs their run id): read by history.push
        if (req.method === m && url.pathname === p) return await requestScope.run(scopeOf(req.headers), () => h(req, res, url));
      }
      if (url.pathname.startsWith("/api/")) return sendJson(res, 404, { error: "Unknown API" });
      if (url.pathname.startsWith("/_app/")) {
        const p = safeJoin(distDir, url.pathname.slice("/_app/".length));
        if (p && (await serveFile(res, p))) return;
        res.writeHead(404);
        return res.end("not found");
      }
      // Links inside a screen starting with '/': redirect to screens/ if the same file exists there (same meaning as Claude Design's project root)
      if (req.method === "GET" && path.extname(url.pathname)) {
        const rel = decodeURIComponent(url.pathname.slice(1));
        const inScreens = safeJoin(store.screensDir, rel);
        if (inScreens && existsSync(inScreens)) {
          res.writeHead(302, { Location: `/screens/${rel.split("/").map(encodeURIComponent).join("/")}${url.search}${url.hash}` });
          return res.end();
        }
        const inDir = safeJoin(dir, rel);
        if (inDir && (await serveFile(res, inDir))) return;
        res.writeHead(404);
        return res.end("not found");
      }
      await serveFile(res, path.join(distDir, "index.html"));
    } catch (e) {
      console.error(e);
      if (!res.headersSent) sendJson(res, e.status ?? 500, { error: String(e.message ?? e) });
    }
  });

  const wss = new WebSocketServer({ server, path: "/ws", verifyClient: ({ req }) => originAllowed(req.headers) });
  wss.on("error", () => {}); // ws re-emits the http server's errors; a busy port is handled by listen()
  let conns = 0;
  wss.on("connection", (c) => {
    const conn = `w${++conns}`;
    c.send(JSON.stringify({ type: "hello", boot: ctx.boot }));
    c.send(JSON.stringify({ type: "occupancy", boards: occupancy.snapshot() }));
    // The app says which board this tab is editing (an element selected on it, or none); a closed tab leaves it
    c.on("message", (data) => {
      let m;
      try {
        m = JSON.parse(String(data));
      } catch {
        return;
      }
      // The owner's cursor on the canvas, for live-share guests (ignored when no room is on)
      if (m?.type === "live-cursor") return ctx.live?.ownerCursor(m.at ?? null);
      // The owner's selected element, shown to guests as "(owner) is editing" while editing is open
      if (m?.type === "live-select") return ctx.live?.ownerSelect(m.sel ?? null);
      // What the owner is looking at, for guests who follow them
      if (m?.type === "live-view") return void ctx.live?.ownerView(m.view ?? null);
      if (m?.type !== "editing") return;
      const file = m.file == null ? null : isTrackedRel(`screens/${m.file}`) ? m.file : undefined;
      if (file === undefined) return;
      occupancy.personEdit(conn, file, { client: cleanAgent(m.client) || undefined, person: cleanAgent(m.person) || undefined });
    });
    c.on("close", () => occupancy.personEdit(conn, null));
  });
  ctx.broadcast = (msg) => {
    const data = JSON.stringify(msg);
    for (const c of wss.clients) if (c.readyState === 1) c.send(data);
  };
  // Working from source: when a new app build lands in dist/, open tabs reload themselves
  let appWatcher = null;
  if (dev && existsSync(path.join(TOOL_ROOT, "app"))) {
    appWatcher = chokidar.watch(path.join(distDir, "index.html"), { ignoreInitial: true, awaitWriteFinish: { stabilityThreshold: 300 } });
    appWatcher.on("all", () => ctx.broadcast({ type: "app-changed" }));
  }

  let used;
  try {
    used = await listen(server, port, autoPort);
  } catch (e) {
    await appWatcher?.close();
    throw e;
  }
  const unregister = register ? writeEntry({ port: used, dir, root: rootOf(dir) }) : () => {};

  return {
    ctx,
    server,
    port: used,
    url: `http://localhost:${used}`,
    update,
    unregister,
    async close() {
      unregister();
      updater?.close();
      occupancy.close();
      await appWatcher?.close();
      for (const c of wss.clients) c.terminate();
      wss.close();
      await new Promise((r) => server.close(r));
    },
  };
}
