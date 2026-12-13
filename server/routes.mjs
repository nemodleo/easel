// AI-generated with Claude Code, 2026-10-09, reviewed by Hyun Park
// Extra APIs and the watcher added per milestone. Passed to createServer as extraRoutes. docs/dev/PLAN.md ch. 4.
import fs from "node:fs/promises";
import path from "node:path";

import { activityRoutes } from "./activity.mjs";
import { closeBrowser, gotoSettled, withPage } from "./browser.mjs";
import { boardRoutes } from "./boards.mjs";
import { chatRoutes } from "./chat.mjs";
import { tokenRoutes } from "./tokens.mjs";
import { snapshotRoutes } from "./snapshot.mjs";
import { applyEdit, EditError } from "./edit.mjs";
import { exportRoutes } from "./export.mjs";
import { forkMessage, forkRoutes, routeWrite } from "./forks.mjs";
import { easelDir, rootOf, toPosix, writeAtomic } from "./fsutil.mjs";
import { inspect, outline } from "./html.mjs";
import { contentHash, livePatch } from "./livePatch.mjs";
import { readBody, safeJoin, sendJson } from "./index.mjs";
import { requestRoutes, undoState } from "./requests.mjs";
import { watchDesign } from "./watch.mjs";
import { createLive, DEFAULT_RELAY } from "./live/live.mjs";
import { liveRoutes } from "./live/routes.mjs";
import { createCloud, DEFAULT_CLOUD } from "./cloud/client.mjs";
import { cloudRoutes } from "./cloud/routes.mjs";

const OUTER_LIMIT = 4096;
let selection = null;
const chat = chatRoutes({ getSelection: () => selection });

async function writeScreen(ctx, p, html) {
  await writeAtomic(p, html);
}

async function readScreen(ctx, file) {
  const p = safeJoin(ctx.store.screensDir, file ?? "");
  if (!p || !String(file).endsWith(".html")) throw Object.assign(new Error("Invalid file"), { status: 400 });
  try {
    return { p, html: await fs.readFile(p, "utf8") };
  } catch {
    throw Object.assign(new Error("File not found"), { status: 404 });
  }
}

/* ---------- Comments (docs/design/comments.json) ---------- */
export async function readComments(ctx) {
  try {
    const d = JSON.parse(await fs.readFile(path.join(ctx.dir, "comments.json"), "utf8"));
    return Array.isArray(d.comments) ? d.comments : [];
  } catch {
    return [];
  }
}
export async function writeComments(ctx, comments) {
  await writeAtomic(path.join(ctx.dir, "comments.json"), JSON.stringify({ comments }, null, 1) + "\n");
  ctx.broadcast({ type: "comments-changed" });
}

/* ---------- Screenshots (when playwright is available) ---------- */
// The shared Chromium lives in browser.mjs (export uses it too); re-exported here for existing callers
export { cachedBrowser, closeBrowser, newPage, withPage } from "./browser.mjs";

/** Thumbnail sizes (long side, device px) the client may ask for; anything else snaps to the next one up. Matches THUMB_SIZES in Canvas.tsx */
const THUMB_PX = [600, 1200, 2400];
export const thumbPx = (v) => THUMB_PX.find((s) => s >= Number(v)) ?? (Number(v) > 0 ? THUMB_PX[THUMB_PX.length - 1] : THUMB_PX[0]);

/**
 * Thumbnail jobs, at most two at a time. The newest request goes first (the boards the user is looking at now asked last),
 * and a job still waiting when its request closes (board scrolled away, tab closed) is dropped. A job that has started
 * always finishes, so its thumbnail is cached for the next request.
 */
export function createThumbQueue(limit = 2) {
  let running = 0;
  const waiting = [];
  const next = () => {
    while (running < limit && waiting.length) {
      const job = waiting.pop();
      if (job.gone()) job.reject(Object.assign(new Error("Thumbnail request closed before its turn"), { dropped: true }));
      else void job.run();
    }
  };
  return {
    /** gone(): true once nobody waits for the result */
    push(fn, gone = () => false) {
      return new Promise((resolve, reject) => {
        const run = async () => {
          running++;
          try {
            resolve(await fn());
          } catch (e) {
            reject(e);
          } finally {
            running--;
            next();
          }
        };
        waiting.push({ run, gone, reject });
        next();
      });
    },
    stats: () => ({ running, waiting: waiting.length }),
  };
}
const thumbQueue = createThumbQueue(2);

/** The newest thumbnail of a board on disk (any version, this size first), for when a new one cannot be made */
async function previousThumb(dir, base, px) {
  const names = (await fs.readdir(dir).catch(() => [])).filter((n) => n.startsWith(base + ".") && n.endsWith(".jpg"));
  const dated = await Promise.all(names.map(async (n) => ({ n, t: (await fs.stat(path.join(dir, n)).catch(() => null))?.mtimeMs ?? 0, same: n.endsWith(`.${px}.jpg`) })));
  dated.sort((a, b) => b.same - a.same || b.t - a.t);
  return dated.length ? fs.readFile(path.join(dir, dated[0].n)).catch(() => null) : null;
}

export async function screenshot(ctx, port, file, elPath) {
  const board = (await ctx.store.readBoard()).boards[file];
  return withPage({ viewport: { width: board?.w ?? 390, height: board?.h ?? 844 }, deviceScaleFactor: 2 }, async (page) => {
    await gotoSettled(page, `http://127.0.0.1:${port}/screens/${encodeURI(file)}`);
    const outDir = path.join(await easelDir(ctx.dir), "screenshots");
    await fs.mkdir(outDir, { recursive: true });
    const name = `${file.replace(/[\\/]/g, "_").replace(/\.html$/, "")}${elPath ? "--" + elPath.replace(/\//g, "-") : ""}.png`;
    const out = path.join(outDir, name);
    if (elPath) {
      const handle = await page.evaluateHandle((p) => {
        let n = document.body;
        for (const i of p.split("/")) n = n?.children[Number(i)];
        return n;
      }, elPath);
      const el = handle.asElement();
      if (!el) throw Object.assign(new Error("Element not found"), { status: 404 });
      await el.screenshot({ path: out });
    } else {
      await page.screenshot({ path: out, fullPage: true });
    }
    return out;
  });
}

export const extraRoutes = [
  [
    "POST",
    "/api/edit",
    async (req, res, url, ctx) => {
      const b = await readBody(req);
      await readScreen(ctx, b.file);
      // An agent editing a board another agent is on works on its fork (people always edit the board they are on)
      const to = await routeWrite(ctx, b.file);
      const { p, html } = await readScreen(ctx, to.file);
      const fork = to.forked ? { file: to.file, forked: true, original: b.file, message: forkMessage(ctx, b.file, to) } : {};
      let next;
      try {
        next = applyEdit(html, b);
      } catch (e) {
        // On a fork the agent may hold the original's HTML, so the error says which file it is on now
        if (e instanceof EditError) return sendJson(res, e.status, { error: to.forked ? `${e.message}. ${fork.message}` : e.message, ...fork });
        throw e;
      }
      if (next === html) return sendJson(res, 200, { ok: true, changed: false, ...fork });
      await writeScreen(ctx, p, next);
      // What a style step changed (its human name says "colour", "fill", "radius"…): the property, or a batch's when they agree
      const props = b.op === "setStyle" ? [b.prop] : b.op === "batch" && Array.isArray(b.ops) ? [...new Set(b.ops.filter((o) => o.op === "setStyle").map((o) => o.prop))] : [];
      ctx.history.push(`${to.file} ${b.op}`, [{ path: p, before: html, after: next }], props.length === 1 && props[0] ? { prop: props[0] } : {});
      ctx.broadcast({ type: "history-changed" });
      // Live share: guests who have this element selected hear that the owner changed it (the last save wins, the other side is told)
      if (!to.forked) ctx.live?.edited?.({ file: to.file, path: typeof b.path === "string" ? b.path : "" });
      // base/hash: the file's content hash before and after; live: the DOM change that turns a board showing base into one showing
      // hash, when that is proven (server/livePatch.mjs). Never for a fork: the caller's board is not the file written
      const live = to.forked ? null : livePatch(html, next, b);
      sendJson(res, 200, { ok: true, changed: true, base: contentHash(html), hash: contentHash(next), ...(live ? { live } : {}), ...fork });
    },
  ],
  // Legacy route: forwards to the chronological history
  ...["undo", "redo"].map((kind) => [
    "POST",
    `/api/${kind}`,
    async (req, res, url, ctx) => {
      const step = await ctx.history[kind]();
      ctx.broadcast({ type: "history-changed" });
      sendJson(res, 200, { ok: true, changed: !!step, label: step?.label ?? null });
    },
  ]),
  ...boardRoutes(),
  ...forkRoutes(),
  ...activityRoutes(),
  ...chat.routes,
  ...requestRoutes({ chatState: chat.state, getSelection: () => selection }),
  ...tokenRoutes(),
  // Zoomed-out thumbnails: small images shown below 25% instead of empty frames. Stored per render stamp (server/stamps.mjs: the
  // board's HTML and every local file it loads) in docs/design/.thumbs/ (gitignored). The app asks with the stamp it was told
  // (s=), so that URL is cached for good; without it, or with a stamp that is no longer current, the answer is revalidated
  [
    "GET",
    "/api/thumb",
    async (req, res, url, ctx) => {
      const f = url.searchParams.get("f") ?? "";
      const src = safeJoin(ctx.store.screensDir, f);
      const st = src && (await fs.stat(src).catch(() => null));
      if (!st?.isFile()) return sendJson(res, 404, { error: "File not found" });
      const px = thumbPx(url.searchParams.get("px"));
      const dir = path.join(ctx.dir, ".thumbs");
      const base = f.replace(/[\\/]/g, "_");
      const cur = (await ctx.stamps.stamp(f)) ?? `m${Math.round(st.mtimeMs)}`;
      const stamp = `${base}.${cur}.`;
      const out = path.join(dir, `${stamp}${px}.jpg`);
      // Read the port now: a job that waits in the queue runs after its request may have closed, and a closed socket has no localPort
      const port = req.socket.localPort;
      let gone = false;
      res.on("close", () => (gone = true));
      let buf = await fs.readFile(out).catch(() => null);
      let fresh = true;
      if (!buf) {
        buf = await thumbQueue.push(async () => {
          await fs.mkdir(dir, { recursive: true });
          await fs.writeFile(path.join(dir, ".gitignore"), "*\n").catch(() => {});
          const board = (await ctx.store.readBoard()).boards[f];
          const w = board?.w ?? 390;
          const h = board?.h ?? 844;
          // Long side ≈ px device pixels, so large boards stay sharp when zoomed out on a 2× display
          return withPage({ viewport: { width: w, height: h }, deviceScaleFactor: Math.min(2, px / Math.max(w, h)) }, async (page) => {
            await page.goto(`http://127.0.0.1:${port}/screens/${encodeURI(f)}`, { waitUntil: "load", timeout: 15000 });
            await page.waitForTimeout(150);
            const b = await page.screenshot({ type: "jpeg", quality: 80 });
            // Remove thumbnails of older versions (other sizes of this version stay); only once the new one is made
            for (const n of await fs.readdir(dir)) if (n.startsWith(base + ".") && !n.startsWith(stamp)) await fs.rm(path.join(dir, n), { force: true });
            await fs.writeFile(out, b);
            return b;
          });
        }, () => gone).catch(async (e) => {
          if (e.dropped) return null;
          // The render failed: the last picture of this board, if there is one, beats no picture (and is asked for again next time)
          const old = await previousThumb(dir, base, px);
          if (!old) throw e;
          fresh = false;
          return old;
        });
        if (!buf) return; // nobody is waiting for it any more
      }
      const cache = fresh && url.searchParams.get("s") === cur ? "max-age=31536000, immutable" : "no-cache";
      res.writeHead(200, { "Content-Type": "image/jpeg", "Content-Length": buf.length, "Cache-Control": cache });
      res.end(buf);
    },
  ],
  ...snapshotRoutes(),
  ...exportRoutes(),
  ...liveRoutes(),
  ...cloudRoutes(),
  // Assets: list and upload docs/design/assets/ (images, fonts). Screens reference them as ../assets/<name>
  [
    "GET",
    "/api/assets",
    async (req, res, url, ctx) => {
      const dir = path.join(ctx.dir, "assets");
      const names = await fs.readdir(dir).catch(() => []);
      const list = [];
      for (const n of names.filter((n) => !n.startsWith(".")).sort()) {
        const st = await fs.stat(path.join(dir, n));
        if (st.isFile()) list.push({ name: n, size: st.size, kind: /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(n) ? "image" : /\.(woff2?|ttf|otf)$/i.test(n) ? "font" : "file", url: `/assets/${encodeURIComponent(n)}`, ref: `../assets/${n}` });
      }
      sendJson(res, 200, { assets: list });
    },
  ],
  [
    "POST",
    "/api/assets",
    async (req, res, url, ctx) => {
      const b = await readBody(req, 30 * 1024 * 1024);
      const base = String(b.name ?? "").replace(/[^\w.-]+/g, "-").replace(/^-+/, "").toLowerCase();
      if (!/\.(png|jpe?g|gif|webp|svg|avif|woff2?|ttf|otf)$/i.test(base)) return sendJson(res, 400, { error: "Only images (png, jpg, gif, webp, svg, avif) or fonts (woff2, woff, ttf, otf) can be uploaded" });
      const dir = path.join(ctx.dir, "assets");
      await fs.mkdir(dir, { recursive: true });
      const stem = base.replace(/\.[^.]+$/, "");
      const ext = base.slice(stem.length);
      let name = base;
      for (let i = 2; await fs.access(path.join(dir, name)).then(() => true, () => false); i++) name = `${stem}-${i}${ext}`;
      await writeAtomic(path.join(dir, name), Buffer.from(String(b.data ?? ""), "base64"));
      ctx.broadcast({ type: "assets-changed" });
      sendJson(res, 200, { name, url: `/assets/${encodeURIComponent(name)}`, ref: `../assets/${name}` });
    },
  ],
  [
    "GET",
    "/api/element",
    async (req, res, url, ctx) => {
      const { html } = await readScreen(ctx, url.searchParams.get("f"));
      const info = inspect(html, url.searchParams.get("path") ?? "");
      if (!info) return sendJson(res, 404, { error: "Element not found (the file changed, select again)" });
      // fileHash: the whole file now, so a board patched in place can check that it still shows the file
      sendJson(res, 200, { hash: info.hash, fileHash: contentHash(html), tag: info.tag, text: info.text.slice(0, 200), source: url.searchParams.get("full") ? info.source : info.source.slice(0, OUTER_LIMIT) });
    },
  ],
  // The content hash of a board file now (a board patched in place asks after an echo of an older version of its own edits)
  [
    "GET",
    "/api/file-hash",
    async (req, res, url, ctx) => {
      const { html } = await readScreen(ctx, url.searchParams.get("f"));
      sendJson(res, 200, { hash: contentHash(html) });
    },
  ],
  [
    "GET",
    "/api/outline",
    async (req, res, url, ctx) => {
      const { html } = await readScreen(ctx, url.searchParams.get("f"));
      sendJson(res, 200, { tree: outline(html) });
    },
  ],
  [
    "GET",
    "/api/selection",
    async (req, res, url, ctx) => {
      // Selection + canvas state (mode, page, visible/selected boards, pending saves, recent edits) + errored boards
      const c = chat.state.context ?? {};
      const { missing } = await ctx.store.syncBoard();
      const errored = { ...chat.state.errors };
      for (const f of missing) errored[f] = [{ kind: "missing", message: "File not found" }];
      sendJson(res, 200, {
        selection,
        mode: c.mode ?? null,
        page: c.page ?? null,
        pageName: c.pageName ?? null,
        visibleArtboards: c.visibleArtboards ?? [],
        selectedArtboards: c.selectedArtboards ?? [],
        dirty: !!c.dirty,
        edits: ctx.history.state().undo.slice(-10),
        erroredArtboards: Object.keys(errored),
        firstError: Object.entries(errored).map(([file, l]) => ({ file, ...l[0] }))[0] ?? null,
      });
    },
  ],
  [
    "PUT",
    "/api/selection",
    async (req, res, url, ctx) => {
      const body = await readBody(req);
      if (!body || !body.file) {
        selection = null;
      } else {
        const { html } = await readScreen(ctx, body.file);
        const info = inspect(html, body.path);
        if (!info) return sendJson(res, 409, { error: "The file changed, select again" });
        selection = {
          file: body.file,
          path: body.path,
          paths: Array.isArray(body.paths) && body.paths.length > 1 ? body.paths : undefined,
          tag: info.tag,
          text: info.text.slice(0, 500),
          outerHTML: info.source.length > OUTER_LIMIT ? info.source.slice(0, OUTER_LIMIT) + "…" : info.source,
          hash: info.hash,
          styles: body.styles ?? {},
          kind: body.kind ?? null,
          label: body.label ?? null,
          selectedAt: new Date().toISOString(),
        };
      }
      ctx.broadcast({ type: "selection-changed" });
      sendJson(res, 200, { selection });
    },
  ],
  [
    "GET",
    "/api/comments",
    async (req, res, url, ctx) => {
      let list = await readComments(ctx);
      const f = url.searchParams.get("file");
      if (f) list = list.filter((c) => c.file === f);
      if (url.searchParams.get("unresolved") === "1") list = list.filter((c) => !c.resolved);
      // for_agent=1: only comments marked For AI (requests for the agent the person is talking to)
      if (url.searchParams.get("for_agent") === "1") list = list.filter((c) => c.forAgent);
      // A done request says whether its own undo steps can still be undone (not stored: read from this server's history)
      list = list.map((c) => (c.request?.state === "done" && c.request.steps?.length ? { ...c, request: { ...c.request, undo: undoState(ctx.history, c.request.steps) } } : c));
      sendJson(res, 200, { comments: list });
    },
  ],
  [
    "POST",
    "/api/comments",
    async (req, res, url, ctx) => {
      const b = await readBody(req);
      const list = await readComments(ctx);
      if (b.action === "reply") {
        const c = list.find((x) => x.id === b.id);
        if (!c) return sendJson(res, 404, { error: "Comment not found" });
        if (!String(b.text ?? "").trim()) return sendJson(res, 400, { error: "text is required" });
        const r = { id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, author: b.author ?? process.env.USER ?? "unknown", text: String(b.text).trim(), createdAt: new Date().toISOString() };
        c.replies = [...(c.replies ?? []), r];
        if (b.resolve) c.resolved = true;
        await writeComments(ctx, list);
        ctx.broadcast({ type: "comments-changed" });
        return sendJson(res, 200, { comment: c, reply: r });
      }
      if (b.action === "edit") {
        const c = list.find((x) => x.id === b.id);
        if (!c) return sendJson(res, 404, { error: "Comment not found" });
        if (!String(b.text ?? "").trim()) return sendJson(res, 400, { error: "text is required" });
        c.text = String(b.text).trim();
        await writeComments(ctx, list);
        ctx.broadcast({ type: "comments-changed" });
        return sendJson(res, 200, { comment: c });
      }
      if (b.action === "delete") {
        const i = list.findIndex((x) => x.id === b.id);
        if (i < 0) return sendJson(res, 404, { error: "Comment not found" });
        const [c] = list.splice(i, 1);
        await writeComments(ctx, list);
        ctx.broadcast({ type: "comments-changed" });
        return sendJson(res, 200, { comment: c });
      }
      if (b.action === "resolve") {
        const c = list.find((x) => x.id === b.id);
        if (!c) return sendJson(res, 404, { error: "Comment not found" });
        c.resolved = b.resolved ?? true;
        await writeComments(ctx, list);
        return sendJson(res, 200, { comment: c });
      }
      if (!b.file || !String(b.text ?? "").trim()) return sendJson(res, 400, { error: "file and text are required" });
      const c = {
        id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
        file: b.file,
        path: b.path ?? "",
        text: String(b.text).trim(),
        author: b.author ?? process.env.USER ?? "unknown",
        createdAt: new Date().toISOString(),
        resolved: false,
      };
      list.push(c);
      await writeComments(ctx, list);
      sendJson(res, 200, { comment: c });
    },
  ],
  [
    "POST",
    "/api/screenshot",
    async (req, res, url, ctx) => {
      const b = await readBody(req);
      await readScreen(ctx, b.file);
      const port = Number(req.socket.localPort);
      const out = await screenshot(ctx, port, b.file, b.path || "");
      // inline: the PNG itself, for the board menu's Export PNG to download (the copy in .easel/screenshots stays as for MCP)
      if (b.inline) {
        res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" });
        return res.end(await fs.readFile(out));
      }
      sendJson(res, 200, { path: out, relPath: toPosix(path.relative(rootOf(ctx.dir), out)) });
    },
  ],
  [
    "POST",
    "/api/place",
    async (req, res, url, ctx) => {
      const b = await readBody(req);
      await readScreen(ctx, b.file);
      const { board } = await ctx.store.syncBoardNow();
      const cur = board.boards[b.file];
      board.boards[b.file] = {
        ...cur,
        ...(Number.isFinite(b.x) ? { x: b.x } : {}),
        ...(Number.isFinite(b.y) ? { y: b.y } : {}),
        ...(b.title ? { title: b.title } : {}),
        ...(b.page ? { page: b.page } : {}),
      };
      if (Number.isFinite(b.x) || Number.isFinite(b.y)) delete board.boards[b.file].autoPlaced;
      await ctx.store.writeBoard(board);
      ctx.broadcast({ type: "board-changed", source: "server:place" });
      sendJson(res, 200, { board: board.boards[b.file] });
    },
  ],
];

/** Things to attach after the server starts (file watching etc.) */
export async function attach(app, { relay, cloud: cloudUrl, cloudOptions = {} } = {}) {
  app.ctx.busy = chat.busy; // the one-click update waits while an Easel AI run is going
  // Live share: off until the owner turns it on. Every app event also goes to the connector, which
  // passes only the guest-safe ones (dispatch.mjs guestEvent) to the room.
  const live = createLive(app.ctx, { relay: relay || process.env.EASEL_RELAY || DEFAULT_RELAY });
  app.ctx.live = live;
  // Easel Cloud: signed in or not, from ~/.easel/cloud.json. Saves re-upload this folder's copy after 30 s of quiet (when on), and guest
  // comments left in the cloud while Easel was closed come in now (server/cloud/client.mjs)
  const cloud = createCloud(app.ctx, { api: cloudUrl || process.env.EASEL_CLOUD || DEFAULT_CLOUD, ...cloudOptions });
  app.ctx.cloud = cloud;
  const broadcast = app.ctx.broadcast;
  app.ctx.broadcast = (msg) => {
    broadcast(msg);
    live.forward(msg);
    cloud.onEvent(msg);
  };
  void cloud.refresh().then(() => cloud.pull()).catch(() => {});
  const stop = watchDesign(app.ctx);
  const close = app.close;
  app.close = async () => {
    live.close(); // closing Easel ends the room
    cloud.close();
    chat.close(); // open permission requests are denied, so a waiting agent does not hang
    await stop();
    await closeBrowser();
    await close();
  };
}
