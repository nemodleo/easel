#!/usr/bin/env node
// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Self-hostable live-share relay (Node + ws), the same protocol as the Cloudflare Worker (relay/worker.mjs). Optionally serves the
// two static guest hosts too, so the whole thing runs on one machine:
//   node relay/node.mjs --port 4480 --shell-port 4481 --room-port 4482
// then start Easel with --relay ws://127.0.0.1:4480/live/ws. Guests open http://localhost:4481/live/#…; boards run on
// http://127.0.0.1:4482 (another origin, so a board never reaches the page that holds the key).
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";

import { WebSocketServer } from "ws";

import { CLOSE, ENDED_MS, GRACE_MS, MAX_GUESTS } from "../server/live/proto.mjs";
import { MAX_FRAME, SLOW_BYTES, away, back, fromGuest, fromOwner, hashToken, join, leave, parseConnect, welcome } from "./core.mjs";

/**
 * Starts a relay on host:port. guestUrl: what owners are told guests open (the shell page). Returns { port, close, stats }.
 * graceMs: how long a room waits for an owner that dropped without BYE. endedMs: how long an ended room's id is remembered.
 */
export async function startRelay({ port = 4480, host = "127.0.0.1", guestUrl = "", graceMs = GRACE_MS, endedMs = ENDED_MS, server: given, delay = 0, rate = 0 } = {}) {
  const rooms = new Map(); // id → { owner, tokenHash, guests: Map<conn, ws>, next, timer }
  // Rooms the owner ended (Stop): id → when. A guest who was away then (laptop asleep, train) is told it ended when it comes back,
  // instead of retrying a room that is not coming back. Only the id and the time; dropped after endedMs.
  const ended = new Map();
  const wasEnded = (id) => {
    const now = Date.now();
    for (const [k, at] of ended) if (now - at > endedMs) ended.delete(k);
    return ended.has(id);
  };
  const stats = { rooms: 0, framesIn: 0, bytesIn: 0, framesOut: 0, bytesOut: 0, toGuests: 0, toOwners: 0, framesToGuests: 0 };
  // Test shaping (--delay, --rate): every frame waits `delay` ms and each socket's frames leave at most `rate` bytes a second, one
  // after another, so a local run behaves a little like a real connection
  const shape = delay > 0 || rate > 0;
  const lane = new WeakMap(); // ws → time its last queued frame finishes
  const server = given ?? http.createServer((req, res) => res.writeHead(404).end());
  const wss = new WebSocketServer({ server, maxPayload: MAX_FRAME });
  const send = (ws, data) => {
    if (ws.readyState !== 1) return;
    if (ws.bufferedAmount > SLOW_BYTES) return void ws.close(CLOSE.SLOW, "too slow");
    stats.framesOut++;
    stats.bytesOut += data.length;
    if (ws.easelRole === "guest") {
      stats.toGuests += data.length;
      stats.framesToGuests++;
    } else stats.toOwners += data.length;
    if (!shape) return ws.send(data);
    const now = Date.now();
    const start = Math.max(now, lane.get(ws) ?? 0);
    const done = start + (rate ? (data.length / rate) * 1000 : 0);
    lane.set(ws, done);
    setTimeout(() => ws.readyState === 1 && ws.send(data), done - now + delay);
  };
  const end = (id, code, reason) => {
    const room = rooms.get(id);
    if (!room) return;
    clearTimeout(room.timer);
    for (const g of room.guests.values()) g.close(code, reason);
    rooms.delete(id);
  };
  wss.on("connection", async (ws, req) => {
    const c = parseConnect(req.url ?? "");
    if (!c) return ws.close(CLOSE.NO_ROOM, "bad address");
    ws.binaryType = "nodebuffer";
    ws.easelRole = c.as;
    const count = (data) => {
      stats.framesIn++;
      stats.bytesIn += data.length;
    };
    if (wasEnded(c.room)) return ws.close(CLOSE.ENDED, "room ended");
    if (c.as === "owner") {
      const h = await hashToken(c.token);
      let room = rooms.get(c.room);
      if (room && room.tokenHash !== h) return ws.close(CLOSE.NO_ROOM, "not the owner");
      const fresh = !room;
      if (!room) {
        rooms.set(c.room, (room = { owner: null, tokenHash: h, guests: new Map(), next: 1, timer: null }));
        stats.rooms++;
      }
      const returning = !!room.timer;
      clearTimeout(room.timer);
      room.timer = null;
      room.owner?.close(1000, "replaced");
      room.owner = ws;
      send(ws, welcome(guestUrl, fresh));
      // The owner process kept its guests: tell it who is still here, and tell them it is back
      for (const conn of room.guests.keys()) send(ws, join(conn));
      if (returning) for (const g of room.guests.values()) send(g, back());
      ws.on("message", (data) => {
        count(data);
        const a = fromOwner(new Uint8Array(data));
        if (!a) return;
        if (a.bye) return ended.set(c.room, Date.now()), end(c.room, CLOSE.ENDED, "owner ended");
        const g = room.guests.get(a.send ?? a.kick);
        if (!g) return;
        if (a.kick) g.close(CLOSE.LINK, "link changed");
        else send(g, a.data);
      });
      ws.on("close", () => {
        if (room.owner !== ws || rooms.get(c.room) !== room) return;
        room.owner = null;
        for (const g of room.guests.values()) send(g, away());
        room.timer = setTimeout(() => end(c.room, CLOSE.GONE, "owner gone"), graceMs);
        room.timer.unref?.();
      });
      return;
    }
    const room = rooms.get(c.room);
    if (!room) return ws.close(CLOSE.NO_ROOM, "no such room");
    if (room.guests.size >= MAX_GUESTS) return ws.close(CLOSE.FULL, "room full");
    const conn = room.next++;
    room.guests.set(conn, ws);
    if (room.owner) send(room.owner, join(conn));
    else send(ws, away());
    ws.on("message", (data) => {
      count(data);
      const out = fromGuest(conn, new Uint8Array(data));
      if (out && room.owner) send(room.owner, out);
    });
    ws.on("close", () => {
      room.guests.delete(conn);
      if (room.owner) send(room.owner, leave(conn));
    });
  });
  if (!given) await new Promise((r, j) => server.once("error", j).listen(port, host, r));
  return {
    port: given ? null : server.address().port,
    stats,
    rooms,
    ended,
    async close() {
      for (const id of [...rooms.keys()]) end(id, 1001, "relay closing");
      for (const c of wss.clients) c.terminate();
      wss.close();
      if (!given) await new Promise((r) => (server.close(r), server.closeAllConnections?.()));
    },
  };
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

/**
 * Serves a built guest host (dist/live/shell under base "/live/", or dist/live/room) from dir, with config.js written for this
 * machine.
 * headers(path) adds per-file headers (the room page's frame-ancestors, the service worker's scope).
 */
const zipped = new Map();
/** A file gzipped once per version on disk */
function gzipped(f) {
  const st = fs.statSync(f);
  const k = `${f}:${st.mtimeMs}:${st.size}`;
  if (!zipped.has(k)) zipped.set(k, zlib.gzipSync(fs.readFileSync(f)));
  return zipped.get(k);
}

export async function serveStatic({ dir, port, host = "127.0.0.1", base = "/", config, headers = () => ({}), delay = 0, rate = 0 }) {
  const server = http.createServer(async (req, res) => {
    // Test shaping: a round trip before the answer, then the bytes at `rate`
    if (delay) await new Promise((r) => setTimeout(r, delay * 2));
    let p = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    // The shell lives under /live/ on the real host; served the same way here
    if (base !== "/") {
      if (p === base.slice(0, -1)) return res.writeHead(301, { Location: base }).end();
      if (!p.startsWith(base)) return res.writeHead(404).end("not found");
      p = p.slice(base.length - 1);
    }
    if (p === "/config.js" || p.endsWith("/config.js")) {
      res.writeHead(200, { "Content-Type": MIME[".js"], "Cache-Control": "no-store" });
      return res.end(`window.EASEL_LIVE = ${JSON.stringify(config)};\n`);
    }
    if (p.endsWith("/")) p += "index.html";
    const f = path.resolve(dir, "." + path.posix.normalize(p));
    if (!f.startsWith(dir + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.writeHead(404).end("not found");
    const type = MIME[path.extname(f)] ?? "application/octet-stream";
    // Compressed like the real hosts (Cloudflare Pages gzips/brotlis text): the guest page is ~0.5 MB of JS and CSS before it
    const zip = /gzip/.test(req.headers["accept-encoding"] ?? "") && /^(text\/|application\/(javascript|json))/.test(type);
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store", ...(zip ? { "Content-Encoding": "gzip", Vary: "Accept-Encoding" } : {}), ...headers(p) });
    const buf = zip ? gzipped(f) : fs.readFileSync(f);
    if (!rate) return void res.end(buf);
    const step = Math.max(1024, Math.round(rate / 20));
    let off = 0;
    const tick = () => {
      res.write(buf.subarray(off, (off += step)));
      if (off < buf.length) setTimeout(tick, 50);
      else res.end();
    };
    tick();
  });
  await new Promise((r, j) => server.once("error", j).listen(port, host, r));
  return { port: server.address().port, close: () => new Promise((r) => (server.close(r), server.closeAllConnections?.())) };
}

/** The relay plus both guest hosts on loopback ports, as the README's local try-out runs them */
/** cloud: an Easel Cloud origin (cloud/dev.mjs) the link page reads cloud links from; its GUEST_URL is `${shellOrigin}/live/` */
export async function startLocal({ port = 4480, shellPort = 4481, roomPort = 4482, dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist/live"), delay = 0, rate = 0, staleMs, endedMs, graceMs, cloud } = {}) {
  if (!fs.existsSync(path.join(dist, "shell", "index.html"))) throw new Error(`No guest build in ${dist} (run npm run build first)`);
  const shellOrigin = `http://localhost:${shellPort}`;
  const roomOrigin = `http://127.0.0.1:${roomPort}`;
  const relay = await startRelay({ port, guestUrl: `${shellOrigin}/live/`, delay, rate, ...(endedMs ? { endedMs } : {}), ...(graceMs ? { graceMs } : {}) });
  const relayUrl = `ws://127.0.0.1:${relay.port}/live/ws`;
  const shell = await serveStatic({ dir: path.join(dist, "shell"), port: shellPort, base: "/live/", config: { relay: relayUrl, room: roomOrigin, ...(cloud ? { cloud } : {}), ...(staleMs ? { staleMs } : {}) }, delay, rate });
  const room = await serveStatic({
    dir: path.join(dist, "room"),
    port: roomPort,
    config: { shell: shellOrigin },
    headers: (p) => (p === "/index.html" ? { "Content-Security-Policy": `frame-ancestors ${shellOrigin}` } : {}),
    delay,
    rate,
  });
  return { relay, relayUrl, shellOrigin, roomOrigin, close: async () => (await relay.close(), await shell.close(), await room.close()) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const arg = (k, d) => {
    const i = process.argv.indexOf(`--${k}`);
    return i > 0 ? Number(process.argv[i + 1]) : d;
  };
  // --delay <ms each way> --rate <Mbit/s>: shape the relay and both hosts like a real connection (for measuring, not for use)
  const l = await startLocal({ port: arg("port", 4480), shellPort: arg("shell-port", 4481), roomPort: arg("room-port", 4482), delay: arg("delay", 0), rate: (arg("rate", 0) * 1e6) / 8 });
  console.log(`Easel live relay: ${l.relayUrl}`);
  console.log(`Guest page:       ${l.shellOrigin}/live/`);
  console.log(`Board host:       ${l.roomOrigin}`);
  console.log(`Start Easel with: npx easel-canvas --relay ${l.relayUrl}`);
}
