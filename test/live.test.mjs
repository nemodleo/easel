// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Live share, stage 1: the wire format and its crypto, the relay's rules, the guest allow-list (every app route classified, roles,
// paths), and the owner's connector against a real local relay with hand-made guests (role checks, rotation, stop, limits).
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { after, before, test } from "node:test";

import { WebSocket } from "ws";

import { fromGuest, fromOwner, parseConnect } from "../relay/core.mjs";
import { startRelay } from "../relay/node.mjs";
import { createServer } from "../server/index.mjs";
import { GUEST_ONLY, GUEST_ROUTES, dispatch, guestEvent, splitPath } from "../server/live/dispatch.mjs";
import { INVENTORY } from "../server/live/inventory.mjs";
import { CLOSE, KIND, b64u, deriveLink, frame, linkFragment, open, parseFragment, randomBytes, seal, text, unframe, untext } from "../server/live/proto.mjs";
import { VIEW_LIMITS, cleanViewport } from "../server/live/viewport.mjs";
import { attach, extraRoutes } from "../server/routes.mjs";

const freePort = () =>
  new Promise((r) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await wait(15);
  }
}

// ---- wire format and crypto ----

test("frames carry kind and conn; the fragment round-trips", () => {
  const f = unframe(frame(KIND.DATA, 70000, text("hi")));
  assert.equal(f.kind, KIND.DATA);
  assert.equal(f.conn, 70000);
  assert.equal(untext(f.payload), "hi");
  assert.equal(unframe(new Uint8Array(3)), null);
  const secret = randomBytes(16);
  const room = b64u(randomBytes(12));
  const p = parseFragment(`#${linkFragment(room, secret)}`);
  assert.equal(p.room, room);
  assert.deepEqual([...p.secret], [...secret]);
  assert.equal(parseFragment("#short.x"), null);
  assert.equal(parseFragment(`#${room}.${b64u(secret)}x`), null);
});

test("sealed frames open only with the same link key, room and direction", async () => {
  const room = b64u(randomBytes(12));
  const a = await deriveLink(randomBytes(16), room);
  const b = await deriveLink(randomBytes(16), room);
  assert.match(a.linkId, /^[0-9a-f]{16}$/);
  assert.notEqual(a.linkId, b.linkId);
  const ct = await seal(a.key, room, "g2o", { t: "req", id: 1 }, text("body"));
  const m = await open(a.key, room, "g2o", ct);
  assert.deepEqual(m.hdr, { t: "req", id: 1 });
  assert.equal(untext(m.body), "body");
  await assert.rejects(open(b.key, room, "g2o", ct), "another link's key");
  await assert.rejects(open(a.key, room, "o2g", ct), "the other direction (no reflecting a guest's frame back)");
  await assert.rejects(open(a.key, b64u(randomBytes(12)), "g2o", ct), "another room");
  const bad = ct.slice();
  bad[20] ^= 1;
  await assert.rejects(open(a.key, room, "g2o", bad), "a changed byte");
  // The same secret in another room is another key
  const s = randomBytes(16);
  assert.notEqual((await deriveLink(s, room)).linkId, (await deriveLink(s, b64u(randomBytes(12)))).linkId);
});

// ---- relay rules ----

test("relay: addresses, and what guests and owners may send", () => {
  const room = "abcdefghijklmnop";
  assert.deepEqual(parseConnect(`/live/ws/${room}?as=guest`), { room, as: "guest" });
  assert.equal(parseConnect(`/live/ws/${room}?as=owner&token=short`), null);
  assert.equal(parseConnect(`/live/ws/${room}/x?as=guest`), null);
  assert.equal(parseConnect(`/live/ws/short?as=guest`), null);
  assert.equal(parseConnect(`/live/ws/${room}`), null);
  // A guest cannot speak for another guest: the relay writes its conn; only DATA and HELLO pass
  const out = unframe(fromGuest(7, frame(KIND.DATA, 3, text("x"))));
  assert.equal(out.conn, 7);
  for (const k of [KIND.JOIN, KIND.LEAVE, KIND.BYE, KIND.KICK, KIND.WELCOME, KIND.AWAY]) assert.equal(fromGuest(7, frame(k, 3)), null);
  assert.equal(fromGuest(7, new Uint8Array((1 << 20) + 1)), null, "oversized");
  assert.deepEqual(fromOwner(frame(KIND.KICK, 4)), { kick: 4 });
  assert.deepEqual(fromOwner(frame(KIND.BYE)), { bye: true });
  assert.equal(fromOwner(frame(KIND.DATA, 0, text("x"))), null, "DATA needs a guest");
  assert.equal(fromOwner(frame(KIND.JOIN, 1)), null);
});

// ---- a real canvas server for the allow-list and connector tests ----

let dir, app, relay, relayUrl;
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "dc-live-"));
  await fs.mkdir(path.join(dir, "screens/sub"), { recursive: true });
  await fs.mkdir(path.join(dir, "assets"));
  await fs.writeFile(path.join(dir, "screens/a.html"), "<!doctype html><title>A</title><p>hello</p>");
  await fs.writeFile(path.join(dir, "screens/sub/b.html"), "<!doctype html><title>B</title>");
  await fs.writeFile(path.join(dir, "screens/x.css"), "p{color:red}");
  await fs.writeFile(path.join(dir, "assets/logo.svg"), "<svg xmlns='http://www.w3.org/2000/svg'/>");
  await fs.writeFile(path.join(dir, "notes.txt"), "not a served type");
  await fs.writeFile(
    path.join(dir, "comments.json"),
    JSON.stringify({ comments: [
      { id: "c1", file: "a.html", path: "", text: "owner note", author: "Owner", createdAt: "2026-12-01T00:00:00Z", resolved: false },
      { id: "c2", file: "a.html", path: "", text: "do this, agent", author: "Owner", createdAt: "2026-12-01T00:00:00Z", resolved: false, forAgent: true, status: "open" },
    ] }),
  );
  relay = await startRelay({ port: 0, guestUrl: "http://localhost:1/live/", graceMs: 5000 });
  relayUrl = `ws://127.0.0.1:${relay.port}/live/ws`;
  app = await createServer({ dir, port: await freePort(), dev: false, extraRoutes });
  await attach(app, { relay: relayUrl });
});
after(async () => {
  await app?.close();
  await relay?.close();
  if (dir) await fs.rm(dir, { recursive: true, force: true });
});

test("inventory: every server route is classified, guests get exactly the view and comment ones, and edit routes are their own", () => {
  const table = app.ctx.routeTable;
  assert.ok(table.length > 60, "the route table is exposed");
  const missing = table.filter((r) => !(r in INVENTORY));
  assert.deepEqual(missing, [], "a new route needs a live-share decision in server/live/inventory.mjs");
  for (const v of Object.values(INVENTORY)) assert.ok(["view", "comment", "later", "owner"].includes(v));
  const guest = Object.entries(INVENTORY)
    .filter(([, v]) => v === "view" || v === "comment")
    .map(([k, v]) => `${k} ${v}`)
    .sort();
  // Guest-only routes are not app routes, and need the edit link, except where a guest is looking (following a person): any role,
  // presence only, nothing written. Every other guest route is the guest version of a classified app route
  const own = GUEST_ROUTES.filter(([, p]) => GUEST_ONLY(p));
  assert.ok(own.every(([m, p]) => !table.includes(`${m} ${p}`)), "guest-only routes are never app routes");
  assert.deepEqual(own.filter(([, , r]) => r !== "edit").map(([m, p, r]) => `${m} ${p} ${r}`), ["POST /api/guest/view view"], "guest-only routes need the edit link (the viewport is the one exception)");
  assert.deepEqual(GUEST_ROUTES.filter(([, p]) => !GUEST_ONLY(p)).map(([m, p, r]) => `${m} ${p} ${r}`).sort(), guest);
  const stale = Object.keys(INVENTORY).filter((r) => !table.includes(r));
  assert.deepEqual(stale, [], "the inventory names only routes that exist");
});

const viewer = { role: "view", name: "Mina", key: "k:1" };
const commenter = { role: "comment", name: "Joon", key: "k:2" };
const body = (r) => JSON.parse(new TextDecoder().decode(r.body));
const post = (o) => new TextEncoder().encode(JSON.stringify(o));

test("dispatch: board and comments without local paths or requests for AI", async () => {
  const b = body(await dispatch(app.ctx, viewer, { m: "GET", p: "/api/board" }));
  assert.ok(b.board.boards["a.html"]);
  assert.equal(b.dir, undefined);
  assert.equal(b.screens, undefined);
  assert.ok(!JSON.stringify(b).includes(dir), "no local path anywhere");
  const c = body(await dispatch(app.ctx, viewer, { m: "GET", p: "/api/comments" }));
  assert.deepEqual(
    c.comments.map((x) => x.id),
    ["c1"],
  );
  assert.equal(c.comments[0].forAgent, undefined);
});

test("dispatch: static files under screens and assets; everything else refused", async () => {
  const a = await dispatch(app.ctx, viewer, { m: "GET", p: "/screens/a.html" });
  assert.equal(a.status, 200);
  assert.match(new TextDecoder().decode(a.body), /hello/);
  assert.equal((await dispatch(app.ctx, viewer, { m: "GET", p: "/screens/sub/b.html?x=1" })).status, 200);
  assert.equal((await dispatch(app.ctx, viewer, { m: "GET", p: "/assets/logo.svg" })).status, 200);
  assert.equal((await dispatch(app.ctx, viewer, { m: "GET", p: "/x.css" })).status, 200, "a board's root path");
  for (const p of ["/api/health", "/api/me", "/api/chat", "/api/file?f=a.html", "/api/live", "/api/thumb?f=a.html", "/api/selection", "/api/history", "/api/projects"])
    assert.equal((await dispatch(app.ctx, viewer, { m: "GET", p })).status, 403, p);
  for (const p of ["/screens/../comments.json", "/screens/%2e%2e/comments.json", "/comments.json", "/board.json", "/notes.txt", "/.easel/x.json", "/screens//a.html", "/screens\\a.html", "/assets/../screens/a.html"])
    assert.ok([403, 404].includes((await dispatch(app.ctx, viewer, { m: "GET", p })).status), p);
  for (const [m, p] of [
    ["POST", "/api/edit"],
    ["POST", "/api/chat"],
    ["PUT", "/api/board"],
    ["POST", "/api/live/start"],
    ["DELETE", "/screens/a.html"],
    ["POST", "/screens/a.html"],
  ])
    assert.equal((await dispatch(app.ctx, commenter, { m, p, body: post({}) })).status, 403, `${m} ${p}`);
  assert.deepEqual(splitPath("/screens/a%20b.html?q"), ["screens", "a b.html"]);
  assert.equal(splitPath("screens/a.html"), null);
});

test("dispatch: roles, and a guest comment is the owner side's guest comment", async () => {
  assert.equal((await dispatch(app.ctx, viewer, { m: "POST", p: "/api/comments", body: post({ file: "a.html", text: "hi" }) })).status, 403, "view cannot comment");
  assert.equal((await dispatch(app.ctx, { ...commenter, name: "" }, { m: "POST", p: "/api/comments", body: post({ file: "a.html", text: "hi" }) })).status, 403, "name first");
  const r = await dispatch(app.ctx, commenter, { m: "POST", p: "/api/comments", body: post({ file: "a.html", text: "looks good", author: "Owner", forAgent: true, guest: false, status: "open" }) });
  assert.equal(r.status, 200);
  const all = JSON.parse(await fs.readFile(path.join(dir, "comments.json"), "utf8")).comments;
  const c = all.find((x) => x.text === "looks good");
  assert.equal(c.author, "Joon", "author set by the owner side");
  assert.equal(c.guest, true);
  assert.equal(c.forAgent, undefined, "never a request for AI");
  assert.equal(c.status, undefined);
  for (const b of [{ action: "delete", id: "c1" }, { action: "resolve", id: "c1" }, { action: "edit", id: "c1", text: "x" }, { action: "forAgent", id: "c1" }])
    assert.equal((await dispatch(app.ctx, commenter, { m: "POST", p: "/api/comments", body: post({ ...b, text: b.text ?? "x" }) })).status, 403, b.action);
  assert.equal((await dispatch(app.ctx, commenter, { m: "POST", p: "/api/comments", body: post({ action: "reply", id: "c2", text: "x" }) })).status, 404, "no reply to a request for AI");
  assert.equal((await dispatch(app.ctx, commenter, { m: "POST", p: "/api/comments", body: post({ action: "reply", id: "c1", text: "agreed" }) })).status, 200);
  assert.equal((await dispatch(app.ctx, commenter, { m: "POST", p: "/api/comments", body: post({ file: "nope.html", text: "x" }) })).status, 400);
  assert.equal((await dispatch(app.ctx, commenter, { m: "POST", p: "/api/comments", body: post({ file: "a.html", text: "x".repeat(4001) }) })).status, 400);
  assert.equal((await dispatch(app.ctx, commenter, { m: "POST", p: "/api/comments", body: post({ file: "a.html", path: "<x>", text: "x" }) })).status, 400);
  assert.equal((await dispatch(app.ctx, commenter, { m: "POST", p: "/api/comments", tooBig: true })).status, 413);
});

test("guest events: only file, board and comment changes, without local details", () => {
  assert.deepEqual(guestEvent({ type: "file-changed", file: "a.html", kind: "change", hash: "h", stamp: "s", path: "/Users/x" }), { type: "file-changed", file: "a.html", kind: "change", hash: "h", stamp: "s" });
  assert.deepEqual(guestEvent({ type: "board-changed", source: "agent:claude" }), { type: "board-changed", source: null });
  // via (the stylesheet or image that changed under a board) passes, so a guest drops just that file from its cache
  assert.deepEqual(guestEvent({ type: "file-changed", file: "a.html", kind: "change", via: "assets/x.css" }), { type: "file-changed", file: "a.html", kind: "change", via: "assets/x.css" });
  for (const t of ["chat", "selection", "occupancy", "update-state", "live", "live-presence", "errors", "requests-changed", "agents"]) assert.equal(guestEvent({ type: t }), null, t);
});

// ---- the connector, through the local relay, with hand-made guests ----

/** A guest as the shell page is: parses the link, connects, says hello with the link id, then talks sealed frames */
async function guest(link, { name = "Guest" } = {}) {
  const { room, secret } = parseFragment(new URL(link).hash);
  const { key, linkId } = await deriveLink(secret, room);
  const ws = new WebSocket(`${relayUrl}/${room}?as=guest`);
  ws.binaryType = "nodebuffer";
  const g = { ws, msgs: [], closed: null, waiting: new Map(), id: 0 };
  ws.on("message", async (d) => {
    const f = unframe(new Uint8Array(d));
    if (f.kind !== KIND.DATA) return g.msgs.push({ kind: f.kind });
    const m = await open(key, room, "o2g", f.payload).catch(() => null);
    if (!m) return g.msgs.push({ undecryptable: true });
    g.msgs.push(m.hdr);
    if (m.hdr.t === "res") {
      const w = g.waiting.get(m.hdr.id);
      w.parts.push(m.body);
      if (m.hdr.last) {
        g.waiting.delete(m.hdr.id);
        const all = Buffer.concat(w.parts);
        // Text comes deflated before sealing; the shell page inflates it the same way
        w.resolve({ status: m.hdr.status, type: m.hdr.type, z: m.hdr.z, body: m.hdr.z === "deflate-raw" ? zlib.inflateRawSync(all) : all });
      }
    }
  });
  ws.on("close", (code) => (g.closed = code));
  await new Promise((r, j) => ws.once("open", r).once("error", j));
  g.send = async (hdr, b) => ws.send(frame(KIND.DATA, 0, await seal(key, room, "g2o", hdr, b)));
  g.req = (m, p, b) =>
    new Promise(async (resolve) => {
      const id = ++g.id;
      g.waiting.set(id, { parts: [], resolve });
      await g.send({ t: "req", id, m, p }, b ? post(b) : undefined);
    });
  g.hello = () => ws.send(frame(KIND.HELLO, 0, text(linkId)));
  g.hello();
  await until(() => g.msgs.find((m) => m.t === "hello") || g.closed);
  if (name) await g.send({ t: "join", name });
  return g;
}

test("connector: links per role, guests see boards, roles hold, events and presence flow", async () => {
  const live = app.ctx.live;
  const s = await live.start({ owner: "Hyun" });
  assert.equal(s.status, "on", s.error);
  assert.match(s.links.view, /^http:\/\/localhost:1\/live\/#[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}$/);
  assert.notEqual(s.links.view, s.links.comment);
  assert.equal(s.links.edit, null, "every room starts without an edit link");
  assert.equal(s.edit, "off");

  const v = await guest(s.links.view, { name: "Mina" });
  const c = await guest(s.links.comment, { name: "Joon" });
  assert.equal(v.msgs.find((m) => m.t === "hello").role, "view");
  assert.equal(v.msgs.find((m) => m.t === "hello").owner, "Hyun");
  assert.equal(c.msgs.find((m) => m.t === "hello").role, "comment");
  await until(() => live.state().guests.length === 2);
  assert.deepEqual(live.state().guests.map((g) => [g.name, g.role]).sort(), [["Joon", "comment"], ["Mina", "view"]]);

  const b = await v.req("GET", "/api/board");
  assert.equal(b.status, 200);
  assert.ok(JSON.parse(b.body).board.boards["a.html"]);
  assert.equal((await v.req("GET", "/api/me")).status, 403);
  assert.equal((await v.req("POST", "/api/comments", { file: "a.html", text: "x" })).status, 403, "view role");
  assert.equal((await c.req("POST", "/api/comments", { file: "a.html", text: "from Joon", forAgent: true })).status, 200);

  // A file change reaches guests as a filtered event
  await fs.writeFile(path.join(dir, "screens/a.html"), "<!doctype html><title>A</title><p>changed</p>");
  await until(() => v.msgs.find((m) => m.t === "ev" && m.ev.type === "file-changed" && m.ev.file === "a.html"), 5000);

  // Presence: a guest cursor reaches the owner's app and the other guest; the owner's reaches guests
  const seen = [];
  const bc = app.ctx.broadcast;
  app.ctx.broadcast = (m) => (m.type === "live-presence" && seen.push(m), bc(m));
  await v.send({ t: "pres", at: { x: 120.4, y: 80 } });
  await until(() => seen.find((m) => m.peers.some((p) => p.name === "Mina" && p.x === 120)));
  await until(() => c.msgs.find((m) => m.t === "pres" && m.peers.some((p) => p.name === "Mina")));
  live.ownerCursor({ x: 5, y: 6 });
  await until(() => v.msgs.find((m) => m.t === "pres" && m.peers.some((p) => p.id === 0 && p.x === 5)));
  app.ctx.broadcast = bc;

  // A guest's frame sealed with another link's key is dropped (a view guest cannot borrow the comment key... it does not have it)
  const before = live.state().guests.length;
  v.ws.send(frame(KIND.DATA, 0, randomBytes(64)));
  await wait(50);
  assert.equal(live.state().guests.length, before);

  // Rotate the comment link: its guest is closed, the old link no longer opens, the view guest stays
  const oldComment = s.links.comment;
  const s2 = await live.rotate("comment");
  assert.notEqual(s2.links.comment, oldComment);
  await until(() => c.closed === CLOSE.LINK);
  const again = await guest(oldComment, { name: "" });
  await until(() => again.closed === CLOSE.LINK);
  assert.equal(v.closed, null);
  const fresh = await guest(s2.links.comment, { name: "New" });
  assert.equal(fresh.msgs.find((m) => m.t === "hello").role, "comment");

  // Stop: every guest sees "ended"
  live.stop();
  await until(() => v.closed === CLOSE.ENDED && fresh.closed === CLOSE.ENDED);
  assert.equal(live.state().status, "off");
  assert.deepEqual(live.state().links, {});
});

test("connector: text is deflated before sealing, packed formats go as they are", async () => {
  const live = app.ctx.live;
  const s = live.state().status === "on" ? live.state() : await live.start({ owner: "Hyun" });
  const big = `<!doctype html><title>Big</title>${"<p>the same line again and again</p>\n".repeat(200)}`;
  await fs.writeFile(path.join(dir, "screens/big.html"), big);
  await fs.mkdir(path.join(dir, "assets"), { recursive: true });
  const png = randomBytes(4096);
  await fs.writeFile(path.join(dir, "assets/noise.png"), png);
  const v = await guest(s.links.view);
  const html = await v.req("GET", "/screens/big.html");
  assert.equal(html.z, "deflate-raw");
  assert.ok(html.body.toString().includes("the same line again"));
  const sent = v.msgs.filter((m) => m.t === "res" && m.type?.startsWith("text/html")).reduce((n, m) => Math.max(n, m.size), 0);
  assert.ok(sent < big.length / 5, `deflated on the wire (${sent} of ${big.length} bytes)`);
  const img = await v.req("GET", "/assets/noise.png");
  assert.equal(img.z, undefined);
  assert.ok(Buffer.from(img.body).equals(Buffer.from(png)));
  v.ws.close();
  live.stop();
});

test("connector: a dropped relay socket shows as reconnecting; a relay that lost the room drops the old guests", async () => {
  const live = app.ctx.live;
  const s = await live.start({ owner: "Hyun" });
  const v = await guest(s.links.view, { name: "Mina" });
  await until(() => live.state().guests.length === 1);
  const [room] = [...relay.rooms.keys()];
  // The relay forgets the room (as a restarted relay would) and drops the owner: the owner retries, says so, and comes back
  relay.rooms.get(room).owner.terminate();
  await until(() => live.state().reconnecting === true, 2000);
  v.ws.terminate();
  clearTimeout(relay.rooms.get(room).timer);
  relay.rooms.delete(room);
  await until(() => live.state().reconnecting === false, 6000);
  assert.equal(live.state().status, "on");
  assert.deepEqual(live.state().guests, [], "nobody from before the relay lost the room");
  // The same link works on the new room
  const again = await guest(s.links.view, { name: "Mina" });
  await until(() => live.state().guests.length === 1);
  again.ws.close();
  live.stop();
});

test("connector: a request flood gets 429 instead of piling up", async () => {
  const live = app.ctx.live;
  const s = await live.start({ owner: "Hyun" });
  const v = await guest(s.links.view);
  const res = await Promise.all(Array.from({ length: 160 }, () => v.req("GET", "/screens/sub/b.html")));
  const n429 = res.filter((r) => r.status === 429).length;
  assert.ok(n429 > 0, "the bucket (burst 100) ran out");
  // 8 in flight + a queue of 64 are served; the rest are told to slow down, and every request gets an answer
  assert.equal(res.filter((r) => r.status === 200).length, 72);
  live.stop();
});

test("connector: an unreachable relay is 'unavailable', not a hang", async () => {
  const { createLive } = await import("../server/live/live.mjs");
  const port = await freePort();
  const l = createLive({ broadcast: () => {}, store: app.ctx.store }, { relay: `ws://127.0.0.1:${port}/live/ws` });
  const s = await l.start({ owner: "x" });
  assert.equal(s.status, "unavailable");
  assert.ok(s.error);
  assert.deepEqual(s.links, {});
});

test("relay: an owner that drops comes back within the grace time; after it the room ends", async () => {
  const live = app.ctx.live;
  const s = await live.start({ owner: "Hyun" });
  const v = await guest(s.links.view);
  const [room] = [...relay.rooms.keys()];
  relay.rooms.get(room).owner.terminate();
  await until(() => v.msgs.find((m) => m.kind === KIND.AWAY));
  await until(() => v.msgs.find((m) => m.kind === KIND.BACK), 4000);
  assert.equal(v.closed, null);
  assert.equal((await v.req("GET", "/api/board")).status, 200, "the same guest goes on after the owner is back");
  live.stop();
  await until(() => v.closed === CLOSE.ENDED);
});

test("live routes: links only for the local canvas page", async () => {
  const base = app.url.replace("localhost", "127.0.0.1");
  assert.equal((await fetch(`${base}/api/live`)).status, 200);
  assert.equal((await fetch(`${base}/api/live/start`, { method: "POST", body: "{}" })).status, 403, "no Origin: not the page");
  assert.equal((await fetch(`${base}/api/live/start`, { method: "POST", headers: { Origin: "https://evil.example" }, body: "{}" })).status, 403);
  const r = await fetch(`${base}/api/live/stop`, { method: "POST", headers: { Origin: base }, body: "{}" });
  assert.equal(r.status, 200);
});

test("relay: a room closes as gone when its owner stays away past the grace time; another token cannot take a room", async () => {
  const r = await startRelay({ port: 0, guestUrl: "https://x/live/", graceMs: 100 });
  const url = `ws://127.0.0.1:${r.port}/live/ws`;
  const room = b64u(randomBytes(12));
  const connect = (q) =>
    new Promise((res, rej) => {
      const ws = new WebSocket(`${url}/${room}?${q}`);
      ws.closed = null;
      ws.on("close", (c) => (ws.closed = c));
      ws.once("open", () => res(ws)).once("error", rej);
    });
  const owner = await connect(`as=owner&token=${b64u(randomBytes(16))}`);
  const thief = await connect(`as=owner&token=${b64u(randomBytes(16))}`);
  await until(() => thief.closed === CLOSE.NO_ROOM);
  assert.equal(owner.closed, null);
  const g = await connect("as=guest");
  owner.terminate();
  // Gone, not ended: the guest keeps its last view and tries again (only Stop, a BYE, ends it with ENDED)
  await until(() => g.closed === CLOSE.GONE);
  const late = await connect("as=guest");
  await until(() => late.closed === CLOSE.NO_ROOM);
  await r.close();
});

test("relay: an ended room is remembered (id and time only), so a guest back late hears it ended; the memory runs out", async (t) => {
  // 2 s of memory, not less: the steps before the expiry check must finish inside it on a slow CI runner
  const r = await startRelay({ port: 0, guestUrl: "https://x/live/", endedMs: 2000 });
  t.after(() => r.close()); // also when an assertion fails, or the open server keeps the test process alive
  const url = `ws://127.0.0.1:${r.port}/live/ws`;
  const room = b64u(randomBytes(12));
  const connect = (q) =>
    new Promise((res, rej) => {
      const ws = new WebSocket(`${url}/${room}?${q}`);
      ws.closed = null;
      ws.on("close", (c) => (ws.closed = c));
      ws.once("open", () => res(ws)).once("error", rej);
    });
  const owner = await connect(`as=owner&token=${b64u(randomBytes(16))}`);
  const g = await connect("as=guest");
  owner.send(frame(KIND.BYE));
  await until(() => g.closed === CLOSE.ENDED);
  assert.equal(r.rooms.size, 0, "nothing of the room is kept");
  assert.deepEqual([...r.ended.keys()], [room]);
  // A guest whose laptop slept through Stop: ENDED, not "no such room" (which it would retry)
  const late = await connect("as=guest");
  await until(() => late.closed === CLOSE.ENDED);
  const owner2 = await connect(`as=owner&token=${b64u(randomBytes(16))}`);
  await until(() => owner2.closed === CLOSE.ENDED, 3000);
  await wait(2050);
  const later = await connect("as=guest");
  await until(() => later.closed === CLOSE.NO_ROOM);
  assert.equal(r.ended.size, 0);
});

test("connector: renaming while on sends guests the new owner name", async () => {
  const live = app.ctx.live;
  const s = await live.start({ owner: "Hyun" });
  const v = await guest(s.links.view, { name: "Mina" });
  assert.equal(v.msgs.find((m) => m.t === "hello").owner, "Hyun");
  live.rename("  Alex‮ ");
  const p = await until(() => v.msgs.findLast((m) => m.t === "people" && m.people.some((x) => x.owner && x.name === "Alex")));
  assert.ok(p);
  const n = v.msgs.length;
  live.rename("Alex");
  await wait(100);
  assert.equal(v.msgs.length, n, "the same name sends nothing");
  live.stop();
  await until(() => v.closed === CLOSE.ENDED);
});

// ---- following a person: viewports ----

test("viewport: finite numbers in bounds and a page that exists, rounded; anything else is refused", () => {
  const pages = new Set(["p1", "p2"]);
  const ok = { x: 120.44, y: -80.06, zoom: 0.512345, w: 1280.4, h: 720, page: "p1" };
  assert.deepEqual(cleanViewport(ok, pages), { x: 120.4, y: -80.1, zoom: 0.5123, w: 1280, h: 720, page: "p1" });
  assert.deepEqual(cleanViewport({ ...ok, page: null }, pages).page, null, "no page (a canvas without pages)");
  assert.deepEqual(cleanViewport({ ...ok, page: undefined }, new Set()).page, null);
  for (const [k, v] of [
    ["x", NaN], ["x", Infinity], ["y", -Infinity], ["x", "1"], ["zoom", null], ["w", undefined], ["h", {}],
    ["x", VIEW_LIMITS.coord + 1], ["y", -VIEW_LIMITS.coord - 1],
    ["zoom", 0], ["zoom", -1], ["zoom", VIEW_LIMITS.zoomMin / 2], ["zoom", VIEW_LIMITS.zoomMax + 0.1],
    ["w", 10], ["h", VIEW_LIMITS.sizeMax + 1], ["w", -500],
    ["page", "nope"], ["page", 3], ["page", ""], ["page", "p".repeat(200)], ["page", { id: "p1" }],
  ])
    assert.equal(cleanViewport({ ...ok, [k]: v }, pages), null, `${k}=${String(v)}`);
  for (const bad of [null, undefined, 5, "x", [], [1, 2, 3, 4, 5]]) assert.equal(cleanViewport(bad, pages), null);
  // Extra fields do not pass through
  assert.deepEqual(Object.keys(cleanViewport({ ...ok, script: "<x>", __proto__: { a: 1 } }, pages)).sort(), ["h", "page", "w", "x", "y", "zoom"]);
});

test("connector: viewports — a guest's reaches the owner's app and the others, the owner's reaches guests, bad ones are refused", async () => {
  await fs.writeFile(path.join(dir, "board.json"), JSON.stringify({ version: 1, title: "T", pages: [{ id: "p1", name: "One" }, { id: "p2", name: "Two" }], boards: { "a.html": { x: 0, y: 0, w: 400, h: 300, page: "p1" } }, order: ["a.html"], notes: {} }));
  const live = app.ctx.live;
  const s = await live.start({ owner: "Hyun" });
  const v = await guest(s.links.view, { name: "Mina" });
  const c = await guest(s.links.comment, { name: "Joon" });
  await until(() => live.state().guests.length === 2);
  const seen = [];
  const bc = app.ctx.broadcast;
  app.ctx.broadcast = (m) => (m.type === "live-presence" && seen.push(m), bc(m));
  try {
    // A view-link guest may share where it looks (any role): it reaches the owner's app and the other guest, never itself
    const ok = await v.req("POST", "/api/guest/view", { x: 100, y: 50.25, zoom: 0.5, w: 1200, h: 700, page: "p2" });
    assert.equal(ok.status, 200);
    await until(() => seen.find((m) => m.vps?.some((p) => p.name === "Mina" && p.page === "p2" && p.y === 50.3)));
    await until(() => c.msgs.find((m) => m.t === "pres" && m.vps?.some((p) => p.name === "Mina" && p.zoom === 0.5)));
    assert.ok(!v.msgs.some((m) => m.t === "pres" && m.vps?.some((p) => p.name === "Mina")), "nobody is sent their own viewport");
    // Refused: not finite or out of bounds, an unknown page, junk; nothing changes for the others
    for (const bad of [{ x: 1e9, y: 0, zoom: 1, w: 800, h: 600 }, { x: 0, y: 0, zoom: 1, w: 800, h: 600, page: "elsewhere" }, { x: 0, y: 0, zoom: 99, w: 800, h: 600 }, [1, 2], "x"])
      assert.equal((await v.req("POST", "/api/guest/view", bad)).status, 400, JSON.stringify(bad));
    assert.ok(seen.at(-1).vps.find((p) => p.name === "Mina").page === "p2");
    // The owner's view (from the app's socket) is checked the same way and reaches every guest as id 0
    await live.ownerView({ x: 10, y: 20, zoom: 1, w: 1000, h: 800, page: "p1" });
    await until(() => v.msgs.find((m) => m.t === "pres" && m.vps?.some((p) => p.id === 0 && p.name === "Hyun" && p.page === "p1")));
    const n = v.msgs.length;
    await live.ownerView({ x: 10, y: 20, zoom: 1, w: 1000, h: 800, page: "missing" });
    await wait(120);
    assert.ok(v.msgs.slice(n).every((m) => m.t !== "pres" || m.vps.find((p) => p.id === 0)?.page !== "missing"), "an owner viewport with an unknown page is dropped");
    // An empty body clears it; a guest who leaves takes theirs along
    assert.equal((await c.req("POST", "/api/guest/view", { x: 1, y: 1, zoom: 1, w: 800, h: 600, page: null })).status, 200);
    await until(() => seen.at(-1).vps.some((p) => p.name === "Joon"));
    assert.equal((await c.req("POST", "/api/guest/view", {})).status, 200);
    await until(() => !seen.at(-1).vps.some((p) => p.name === "Joon"));
    v.ws.close();
    await until(() => !seen.at(-1).vps.some((p) => p.name === "Mina"));
  } finally {
    app.ctx.broadcast = bc;
    live.stop();
    await fs.rm(path.join(dir, "board.json"), { force: true });
  }
});
