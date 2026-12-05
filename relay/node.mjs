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
import { fileURLToPath, pathToFileURL } from "node:url";

import { WebSocketServer } from "ws";

import { CLOSE, GRACE_MS, MAX_GUESTS } from "../server/live/proto.mjs";
import { MAX_FRAME, SLOW_BYTES, away, back, fromGuest, fromOwner, hashToken, join, leave, parseConnect, welcome } from "./core.mjs";

/**
 * Starts a relay on host:port. guestUrl: what owners are told guests open (the shell page). Returns { port, close, stats }.
 * graceMs: how long a room waits for an owner that dropped without BYE.
 */
export async function startRelay({ port = 4480, host = "127.0.0.1", guestUrl = "", graceMs = GRACE_MS, server: given } = {}) {
  const rooms = new Map(); // id → { owner, tokenHash, guests: Map<conn, ws>, next, timer }
  const stats = { rooms: 0, framesIn: 0, bytesIn: 0, framesOut: 0, bytesOut: 0 };
  const server = given ?? http.createServer((req, res) => res.writeHead(404).end());
  const wss = new WebSocketServer({ server, maxPayload: MAX_FRAME });
  const send = (ws, data) => {
    if (ws.readyState !== 1) return;
    if (ws.bufferedAmount > SLOW_BYTES) return void ws.close(CLOSE.SLOW, "too slow");
    stats.framesOut++;
    stats.bytesOut += data.length;
    ws.send(data);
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
    const count = (data) => {
      stats.framesIn++;
      stats.bytesIn += data.length;
    };
    if (c.as === "owner") {
      const h = await hashToken(c.token);
      let room = rooms.get(c.room);
      if (room && room.tokenHash !== h) return ws.close(CLOSE.NO_ROOM, "not the owner");
      if (!room) {
        rooms.set(c.room, (room = { owner: null, tokenHash: h, guests: new Map(), next: 1, timer: null }));
        stats.rooms++;
      }
      const returning = !!room.timer;
      clearTimeout(room.timer);
      room.timer = null;
      room.owner?.close(1000, "replaced");
      room.owner = ws;
      send(ws, welcome(guestUrl));
      // The owner process kept its guests: tell it who is still here, and tell them it is back
      for (const conn of room.guests.keys()) send(ws, join(conn));
      if (returning) for (const g of room.guests.values()) send(g, back());
      ws.on("message", (data) => {
        count(data);
        const a = fromOwner(new Uint8Array(data));
        if (!a) return;
        if (a.bye) return end(c.room, CLOSE.ENDED, "owner ended");
        const g = room.guests.get(a.send ?? a.kick);
        if (!g) return;
        if (a.kick) g.close(CLOSE.LINK, "link changed");
        else send(g, a.data);
      });
      ws.on("close", () => {
        if (room.owner !== ws || rooms.get(c.room) !== room) return;
        room.owner = null;
        for (const g of room.guests.values()) send(g, away());
        room.timer = setTimeout(() => end(c.room, CLOSE.ENDED, "owner gone"), graceMs);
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
    async close() {
      for (const id of [...rooms.keys()]) end(id, 1001, "relay closing");
      for (const c of wss.clients) c.terminate();
      wss.close();
      if (!given) await new Promise((r) => server.close(r));
    },
  };
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

/**
 * Serves a built guest host (dist/live/shell under base "/live/", or dist/live/room) from dir, with config.js written for this
 * machine.
 * headers(path) adds per-file headers (the room page's frame-ancestors, the service worker's scope).
 */
export async function serveStatic({ dir, port, host = "127.0.0.1", base = "/", config, headers = () => ({}) }) {
  const server = http.createServer((req, res) => {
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
    res.writeHead(200, { "Content-Type": MIME[path.extname(f)] ?? "application/octet-stream", "Cache-Control": "no-store", ...headers(p) });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r, j) => server.once("error", j).listen(port, host, r));
  return { port: server.address().port, close: () => new Promise((r) => server.close(r)) };
}

/** The relay plus both guest hosts on loopback ports, as the README's local try-out runs them */
export async function startLocal({ port = 4480, shellPort = 4481, roomPort = 4482, dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist/live") } = {}) {
  if (!fs.existsSync(path.join(dist, "shell", "index.html"))) throw new Error(`No guest build in ${dist} (run npm run build first)`);
  const shellOrigin = `http://localhost:${shellPort}`;
  const roomOrigin = `http://127.0.0.1:${roomPort}`;
  const relay = await startRelay({ port, guestUrl: `${shellOrigin}/live/` });
  const relayUrl = `ws://127.0.0.1:${relay.port}/live/ws`;
  const shell = await serveStatic({ dir: path.join(dist, "shell"), port: shellPort, base: "/live/", config: { relay: relayUrl, room: roomOrigin } });
  const room = await serveStatic({
    dir: path.join(dist, "room"),
    port: roomPort,
    config: { shell: shellOrigin },
    headers: (p) => (p === "/index.html" ? { "Content-Security-Policy": `frame-ancestors ${shellOrigin}` } : p === "/sw.js" ? { "Service-Worker-Allowed": "/" } : {}),
  });
  return { relay, relayUrl, shellOrigin, roomOrigin, close: async () => (await relay.close(), await shell.close(), await room.close()) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const arg = (k, d) => {
    const i = process.argv.indexOf(`--${k}`);
    return i > 0 ? Number(process.argv[i + 1]) : d;
  };
  const l = await startLocal({ port: arg("port", 4480), shellPort: arg("shell-port", 4481), roomPort: arg("room-port", 4482) });
  console.log(`Easel live relay: ${l.relayUrl}`);
  console.log(`Guest page:       ${l.shellOrigin}/live/`);
  console.log(`Board host:       ${l.roomOrigin}`);
  console.log(`Start Easel with: npx easel-canvas --relay ${l.relayUrl}`);
}
