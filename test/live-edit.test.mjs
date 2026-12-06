// AI-generated with Claude Code, 2026-12-06, reviewed by Hyun Park
// Live share, edit links: the guest edit routes refuse everything outside the allow-list (roles, stopped editing, properties, values,
// markup, locked elements, paths, sizes, speed), write only through the server's own edit functions, and undo per person.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { after, before, beforeEach, test } from "node:test";

import { WebSocket } from "ws";

import { startRelay } from "../relay/node.mjs";
import { createServer } from "../server/index.mjs";
import { dispatch } from "../server/live/dispatch.mjs";
import { EDIT_LIMITS, STYLE_PROPS, checkStyle, createGuestEdits } from "../server/live/guestEdit.mjs";
import { KIND, deriveLink, frame, open, parseFragment, seal, text, unframe } from "../server/live/proto.mjs";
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

const A = `<!doctype html>
<html><head><title>A</title><style>:root{--brand:#e8562a}</style></head>
<body>
  <h1 style="color: red">Title</h1>
  <p>Body text</p>
  <script>window.x = 1</script>
  <div class="row"><span>one</span><span>two</span></div>
  <a href="/x">link</a>
</body></html>
`;

let dir, app, relay, relayUrl;
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "dc-live-edit-"));
  await fs.mkdir(path.join(dir, "screens"), { recursive: true });
  await fs.writeFile(path.join(dir, "screens/a.html"), A);
  await fs.writeFile(path.join(dir, "screens/b.html"), "<!doctype html><title>B</title><p>bee</p>");
  await fs.writeFile(path.join(dir, "secret.html"), "<p>outside screens</p>");
  relay = await startRelay({ port: 0, guestUrl: "http://localhost:1/live/", graceMs: 5000 });
  relayUrl = `ws://127.0.0.1:${relay.port}/live/ws`;
  app = await createServer({ dir, port: await freePort(), dev: false, extraRoutes });
  await attach(app, { relay: relayUrl });
  await app.ctx.store.syncBoard();
});
after(async () => {
  await app?.close();
  await relay?.close();
  if (dir) await fs.rm(dir, { recursive: true, force: true });
});

const readA = () => fs.readFile(path.join(dir, "screens/a.html"), "utf8");
const body = (r) => JSON.parse(new TextDecoder().decode(r.body));
const enc = (o) => new TextEncoder().encode(JSON.stringify(o));
let ledger;
let n = 0;
const guestOf = (o = {}) => ({ role: "edit", name: "Jiwoo", key: `k:${++n}`, color: "#7a5af8", editing: true, edits: ledger, ...o });
const edit = (g, b) => dispatch(app.ctx, g, { m: "POST", p: "/api/guest/edit", body: enc(b) });
const undo = (g) => dispatch(app.ctx, g, { m: "POST", p: "/api/guest/undo", body: enc({}) });
const redo = (g) => dispatch(app.ctx, g, { m: "POST", p: "/api/guest/redo", body: enc({}) });

beforeEach(async () => {
  await fs.writeFile(path.join(dir, "screens/a.html"), A);
  await app.ctx.history.observe();
  ledger = createGuestEdits(app.ctx);
});

// ---- the value grammar ----

test("style values: the allowed ones pass, anything that could carry code or reach outside is refused", () => {
  const known = new Set(["--brand"]);
  const ok = [
    ["color", "#fff"],
    ["color", "rgb(10, 20, 30)"],
    ["color", "rgba(0 0 0 / 50%)"],
    ["color", "var(--brand)"],
    ["background-color", "var(--brand, #e8562a)"],
    ["color", "transparent"],
    ["font-size", "16px"],
    ["font-size", "1.25rem"],
    ["font-weight", "700"],
    ["font-family", '"Noto Sans KR", Anton, sans-serif'],
    ["letter-spacing", "-0.02em"],
    ["padding", "8px 12px 8px 12px"],
    ["gap", "12px"],
    ["border-radius", "0"],
    ["width", "fit-content"],
    ["height", "100%"],
    ["opacity", "0.5"],
    ["border", "1px solid currentColor"],
    ["border-style", "dashed"],
    ["box-shadow", "0 1px 2px rgba(0,0,0,.08), 0 4px 12px rgba(0,0,0,.08)"],
    ["position", "absolute"],
    ["left", "12px"],
    ["margin-left", "auto"],
    ["text-align", "center"],
    ["text-decoration-line", "underline"],
    ["font-style", "italic"],
    ["line-height", "1.4"],
  ];
  for (const [p, v] of ok) assert.equal(checkStyle(p, v, known), v, `${p}: ${v}`);
  assert.equal(checkStyle("color", "", known), "", "empty removes the declaration");
  const bad = [
    ["background", "url(https://evil.example/x.png)"],
    ["background", "URL( 'x' )"],
    ["color", "red; background: url(x)"],
    ["color", "expression(alert(1))"],
    ["color", "red}body{display:none"],
    ["color", "</style><script>alert(1)</script>"],
    ["font-family", "x;}</style><script>"],
    ["font-family", "a\\62 c"],
    ["color", "@import 'x'"],
    ["color", "javascript:alert(1)"],
    ["color", "var(--unknown)"],
    ["color", "var(--brand, url(x))"],
    ["color", 'red"onmouseover="alert(1)'],
    ["color", "image(x)"],
    ["width", "calc(100% - attr(x))"],
    ["width", "-moz-binding"],
    ["opacity", "2"],
    ["font-size", "16"],
    ["font-weight", "750"],
    ["position", "fixed"],
    ["box-shadow", "0 0 10px url(x)"],
    ["color", "x".repeat(EDIT_LIMITS.value + 1)],
    ["color", "red\nblue"],
    ["color", "/* */red"],
  ];
  for (const [p, v] of bad) assert.throws(() => checkStyle(p, v, known), { status: 400 }, `${p}: ${v}`);
  for (const p of ["behavior", "content", "background-image", "filter", "mask", "cursor", "list-style", "--x", "display", "transform", "__proto__", "constructor"])
    assert.throws(() => checkStyle(p, "none", known), { status: 400 }, p);
  assert.ok(Object.keys(STYLE_PROPS).length < 40, "a short list, on purpose");
});

// ---- the edit route ----

test("edit: text is written as text, on the element the guest saw, and the step carries the guest's name", async () => {
  const g = guestOf();
  const r = await edit(g, { op: "text", file: "a.html", path: "1", tag: "p", text: "<img src=x onerror=alert(1)> & more" });
  assert.equal(r.status, 200, JSON.stringify(body(r)));
  const html = await readA();
  assert.match(html, /<p>&lt;img src=x onerror=alert\(1\)&gt; &amp; more<\/p>/);
  assert.ok(!/<img/.test(html));
  const step = app.ctx.history.entries().undo.at(-1);
  assert.equal(step.person, "Jiwoo");
  assert.equal(step.guest.key, g.key);
  assert.equal(step.client, undefined, "never the owner's browser");
  assert.equal(body(r).canUndo, true);
  // A different tag at that path: the board changed under the guest
  assert.equal((await edit(g, { op: "text", file: "a.html", path: "1", tag: "h1", text: "x" })).status, 409);
  assert.equal((await edit(g, { op: "text", file: "a.html", path: "1", tag: "p", text: "x".repeat(EDIT_LIMITS.text + 1) })).status, 400);
  assert.equal((await edit(g, { op: "text", file: "a.html", path: "1", tag: "p", text: 42 })).status, 400);
});

test("edit: style goes through the allow-list; other attributes and locked elements cannot be touched", async () => {
  const g = guestOf();
  const r = await edit(g, { op: "style", file: "a.html", path: "0", tag: "h1", props: { color: "var(--brand)", "font-size": "40px" } });
  assert.equal(r.status, 200, JSON.stringify(body(r)));
  assert.match(await readA(), /<h1 style="color: var\(--brand\); ?font-size: 40px">Title<\/h1>/);
  const before = await readA();
  const refused = [
    { op: "style", file: "a.html", path: "0", tag: "h1", props: { background: "url(x)" } },
    { op: "style", file: "a.html", path: "0", tag: "h1", props: { onclick: "alert(1)" } },
    { op: "style", file: "a.html", path: "0", tag: "h1", props: { color: "red", "background-image": "none" } },
    { op: "style", file: "a.html", path: "0", tag: "h1", props: {} },
    { op: "style", file: "a.html", path: "0", tag: "h1", props: Object.fromEntries(Array.from({ length: EDIT_LIMITS.props + 1 }, (_, i) => [i % 2 ? "color" : "gap", "1px"])) },
    { op: "style", file: "a.html", path: "0", tag: "h1", props: ["color", "red"] },
    // Attributes: no op exists for them at all
    { op: "setAttr", file: "a.html", path: "4", tag: "a", name: "href", value: "javascript:alert(1)" },
    { op: "attr", file: "a.html", path: "4", tag: "a", name: "onclick", value: "x" },
    { op: "setStyleText", file: "a.html", path: "0", tag: "h1", text: "color:red" },
    { op: "insert", file: "a.html", path: "0", tag: "h1", html: "<script>alert(1)</script>" },
    { op: "setTweaks", file: "a.html", values: {} },
    { op: "batch", file: "a.html", ops: [] },
    { op: "wrap", file: "a.html", paths: ["0"] },
    { op: "wrap", file: "a.html", paths: ["0"], tags: ["h1"], display: "<div>" },
    { op: "wrap", file: "a.html", paths: ["1", "2"], tags: ["p", "script"], display: "flex" },
    { op: "__proto__", file: "a.html" },
    { op: "toString", file: "a.html" },
    // Code and raw-text elements: their text is code
    { op: "text", file: "a.html", path: "2", tag: "script", text: "alert(1)" },
    { op: "style", file: "a.html", path: "2", tag: "script", props: { color: "red" } },
    { op: "duplicate", file: "a.html", path: "2", tag: "script" },
    { op: "delete", file: "a.html", path: "2", tag: "script" },
    { op: "move", file: "a.html", path: "1", tag: "p", toParentPath: "2", index: 0 },
  ];
  for (const b of refused) {
    const res = await edit(g, b);
    assert.ok([400, 403, 409].includes(res.status), `${b.op} ${JSON.stringify(b).slice(0, 80)} → ${res.status}`);
  }
  assert.equal(await readA(), before, "nothing refused was written");
});

test("edit: board files must be in board.json and inside screens/; element paths are checked", async () => {
  const g = guestOf();
  for (const file of ["../secret.html", "/etc/passwd", "screens/a.html", "..%2fsecret.html", "a.html\u0000", ".hidden.html", "nope.html", "a.css", "__proto__", ""])
    assert.equal((await edit(g, { op: "text", file, path: "0", tag: "p", text: "x" })).status, 400, file);
  for (const p of ["", "-1", "0/../1", "a", "0//1", "1".repeat(20), "0/".repeat(70) + "0"]) assert.equal((await edit(g, { op: "text", file: "a.html", path: p, tag: "h1", text: "x" })).status, 400, `path ${p}`);
  assert.equal((await edit(g, { op: "text", file: "a.html", path: "99", tag: "p", text: "x" })).status, 409, "gone");
  assert.equal((await edit(g, { op: "text", file: "a.html", path: "0", tag: "H1<x>", text: "x" })).status, 400, "bad tag");
});

test("edit: duplicate copies what is there, delete takes one element, move stays in the document", async () => {
  const g = guestOf();
  assert.equal((await edit(g, { op: "duplicate", file: "a.html", path: "3/0", tag: "span" })).status, 200);
  assert.match(await readA(), /<span>one<\/span><span>one<\/span><span>two<\/span>/);
  assert.equal((await edit(g, { op: "delete", file: "a.html", path: "3/0", tag: "span" })).status, 200);
  assert.match(await readA(), /<div class="row"><span>one<\/span><span>two<\/span><\/div>/);
  assert.equal((await edit(g, { op: "move", file: "a.html", path: "3/1", tag: "span", toParentPath: "3", index: 0 })).status, 200);
  assert.match(await readA(), /<span>two<\/span><span>one<\/span>/);
  assert.equal((await edit(g, { op: "move", file: "a.html", path: "3", tag: "div", toParentPath: "3/0", index: 0 })).status, 422, "not into itself");
  assert.equal((await edit(g, { op: "move", file: "a.html", path: "3/0", tag: "span", toParentPath: "3", index: -1 })).status, 400);
  assert.equal((await edit(g, { op: "move", file: "a.html", path: "3/0", tag: "span", toParentPath: "3", index: 0, freeze: [{ path: "3", props: { background: "url(x)" } }] })).status, 400);
  assert.equal((await edit(g, { op: "move", file: "a.html", path: "3/0", tag: "span", toParentPath: "3", index: 0, freeze: [{ path: "3", props: { width: "120px" } }] })).status, 200);
  assert.equal((await edit(g, { op: "wrap", file: "a.html", paths: ["3/0", "3/1"], tags: ["span", "span"], display: "grid" })).status, 200);
  assert.match(await readA(), /<div style="display:grid;gap:8px"><span>/);
});

test("edit: boards move by x and y only; notes are added, edited and moved", async () => {
  const g = guestOf();
  const b0 = (await app.ctx.store.readBoard()).boards["a.html"];
  assert.equal((await edit(g, { op: "board", file: "a.html", x: 500.4, y: -20, w: 9999, title: "<x>" })).status, 200);
  const b1 = (await app.ctx.store.readBoard()).boards["a.html"];
  assert.deepEqual([b1.x, b1.y, b1.w, b1.title], [500, -20, b0.w, b0.title]);
  for (const v of [NaN, Infinity, 1e9, "5", null]) assert.equal((await edit(g, { op: "board", file: "a.html", x: v, y: 0 })).status, 400, String(v));
  const add = body(await edit(g, { op: "note-add", kind: "sticky", x: 10, y: 20, text: "hello", color: "red", html: "<b>" }));
  assert.ok(add.id);
  const note = (await app.ctx.store.readBoard()).notes[add.id];
  assert.deepEqual([note.kind, note.text, note.color], ["sticky", "hello", undefined]);
  assert.equal((await edit(g, { op: "note-update", id: add.id, text: "edited", x: 30, color: "red" })).status, 200);
  assert.deepEqual([(await app.ctx.store.readBoard()).notes[add.id].text, (await app.ctx.store.readBoard()).notes[add.id].x], ["edited", 30]);
  assert.equal((await edit(g, { op: "note-update", id: "__proto__", text: "x" })).status, 404);
  assert.equal((await edit(g, { op: "note-add", kind: "image", x: 0, y: 0 })).status, 400);
  assert.equal((await edit(g, { op: "note-add", kind: "sticky", x: 0, y: 0, page: "nope" })).status, 400);
  assert.equal((await edit(g, { op: "note-delete", id: add.id })).status, 400, "no deleting notes");
  // Undo takes the edit back, then the note itself
  assert.equal((await undo(g)).status, 200);
  assert.equal((await app.ctx.store.readBoard()).notes[add.id].text, "hello");
  assert.equal((await undo(g)).status, 200);
  assert.equal((await app.ctx.store.readBoard()).notes[add.id], undefined);
});

test("edit: roles, stopped editing, a name first, body size and speed", async () => {
  const b = { op: "text", file: "a.html", path: "1", tag: "p", text: "x" };
  assert.equal((await edit(guestOf({ role: "comment", editing: false }), b)).status, 403, "comment link");
  assert.equal((await edit(guestOf({ role: "view", editing: false }), b)).status, 403, "view link");
  assert.equal((await edit(guestOf({ editing: false }), b)).status, 403, "editing stopped");
  assert.equal((await edit(guestOf({ edits: null }), b)).status, 403, "no ledger");
  assert.equal((await edit(guestOf({ name: "" }), b)).status, 403, "name first");
  // A comment link that claims editing (it cannot: the owner side decides) is still refused by role
  assert.equal((await edit(guestOf({ role: "comment", editing: true }), b)).status, 403);
  const g = guestOf();
  assert.equal((await dispatch(app.ctx, g, { m: "POST", p: "/api/guest/edit", body: new Uint8Array(EDIT_LIMITS.body + 1) })).status, 413);
  assert.equal((await dispatch(app.ctx, g, { m: "POST", p: "/api/guest/edit", body: new TextEncoder().encode("{nope") })).status, 400);
  assert.equal((await dispatch(app.ctx, g, { m: "POST", p: "/api/guest/edit", body: enc([1]) })).status, 400);
  assert.equal((await dispatch(app.ctx, g, { m: "GET", p: "/api/guest/edit" })).status, 403);
  const codes = [];
  for (let i = 0; i < EDIT_LIMITS.burst + 5; i++) codes.push((await edit(g, { ...b, text: `t${i}` })).status);
  assert.ok(codes.includes(429), "a burst past the limit is slowed down");
  // The state route: a stopped edit link still reads it (to show why its tools went)
  const st = body(await dispatch(app.ctx, guestOf({ editing: false }), { m: "GET", p: "/api/guest/state" }));
  assert.equal(st.editing, false);
  assert.equal((await dispatch(app.ctx, guestOf({ role: "comment" }), { m: "GET", p: "/api/guest/state" })).status, 403);
});

// ---- undo, per person and all at once ----

test("undo: a guest takes back only their own change, and not after someone else changed that element", async () => {
  const jiwoo = guestOf({ name: "Jiwoo" });
  const minseo = guestOf({ name: "Minseo" });
  await edit(jiwoo, { op: "text", file: "a.html", path: "1", tag: "p", text: "by jiwoo" });
  await edit(minseo, { op: "style", file: "a.html", path: "0", tag: "h1", props: { color: "#000" } });
  // Jiwoo's undo is Jiwoo's text, though Minseo changed something else since
  const u = await undo(jiwoo);
  assert.equal(u.status, 200, JSON.stringify(body(u)));
  let html = await readA();
  assert.match(html, /<p>Body text<\/p>/);
  assert.match(html, /color: #000/, "Minseo's change stays");
  assert.equal(body(u).canRedo, true);
  assert.equal((await redo(jiwoo)).status, 200);
  assert.match(await readA(), /<p>by jiwoo<\/p>/);
  // Minseo then changes the same element: Jiwoo's undo is refused and says who
  await edit(minseo, { op: "text", file: "a.html", path: "1", tag: "p", text: "by minseo" });
  const no = await undo(jiwoo);
  assert.equal(no.status, 409);
  assert.equal(body(no).by, "Minseo");
  assert.match(await readA(), /<p>by minseo<\/p>/);
  assert.equal((await undo(jiwoo)).status, 409, "nothing left to undo");
  // The owner editing the element counts too (through the app's /api/edit)
  await edit(jiwoo, { op: "style", file: "a.html", path: "4", tag: "a", props: { color: "#111" } });
  const base = app.url.replace("localhost", "127.0.0.1");
  const r = await fetch(`${base}/api/edit`, { method: "POST", headers: { "Content-Type": "application/json", "X-Easel-Author": "Hyun" }, body: JSON.stringify({ file: "a.html", op: "setStyle", path: "4", prop: "color", value: "#222" }) });
  assert.equal(r.status, 200);
  const no2 = await undo(jiwoo);
  assert.equal(no2.status, 409);
  assert.equal(body(no2).by, "Hyun");
});

test("undo: structural changes come back while the file is as the guest left it", async () => {
  const g = guestOf();
  await edit(g, { op: "duplicate", file: "a.html", path: "3/0", tag: "span" });
  assert.equal((await undo(g)).status, 200);
  assert.equal(await readA(), A);
  await edit(g, { op: "delete", file: "a.html", path: "1", tag: "p" });
  await edit(guestOf({ name: "Other" }), { op: "text", file: "a.html", path: "0", tag: "h1", text: "x" });
  const no = await undo(g);
  assert.equal(no.status, 409);
  assert.equal(body(no).by, "Other");
});

test("undo all: the owner takes back one guest's standing changes in one step, the rest stays", async () => {
  const jiwoo = guestOf({ name: "Jiwoo" });
  const other = guestOf({ name: "Seojun" });
  await edit(jiwoo, { op: "text", file: "a.html", path: "1", tag: "p", text: "j1" });
  await edit(jiwoo, { op: "style", file: "a.html", path: "0", tag: "h1", props: { "font-size": "48px" } });
  await edit(other, { op: "text", file: "a.html", path: "4", tag: "a", text: "s1" });
  await edit(jiwoo, { op: "board", file: "b.html", x: 900, y: 900 });
  const groups = ledger.groups();
  assert.deepEqual(groups.map((x) => [x.name, x.steps.length]).sort(), [["Jiwoo", 3], ["Seojun", 1]]);
  const depth = app.ctx.history.entries().undo.length;
  const r = await ledger.undoAll(jiwoo.key);
  assert.deepEqual(r, { done: 3, blocked: 0 });
  assert.equal(app.ctx.history.entries().undo.length, depth + 1, "one step");
  const html = await readA();
  assert.match(html, /<p>Body text<\/p>/);
  assert.match(html, /<h1 style="color: red">Title<\/h1>/);
  assert.match(html, /<a href="\/x">s1<\/a>/, "the other guest's change stays");
  assert.notEqual((await app.ctx.store.readBoard()).boards["b.html"].x, 900);
  assert.deepEqual(ledger.groups().map((x) => x.name), ["Seojun"]);
  // Taken back steps no longer tag the boards
  const act = await (await fetch(`${app.url.replace("localhost", "127.0.0.1")}/api/activity`)).json();
  assert.ok(act.steps.some((s) => s.guest?.name === "Seojun"));
  assert.ok(Array.isArray(act.guests), "History gets the groups of the room's own ledger");
});

// ---- the connector: the edit link, opened and stopped by the owner ----

async function guest(link, name) {
  const { room, secret } = parseFragment(new URL(link).hash);
  const { key, linkId } = await deriveLink(secret, room);
  const ws = new WebSocket(`${relayUrl}/${room}?as=guest`);
  ws.binaryType = "nodebuffer";
  const g = { ws, msgs: [], closed: null, waiting: new Map(), id: 0 };
  ws.on("message", async (d) => {
    const f = unframe(new Uint8Array(d));
    if (f.kind !== KIND.DATA) return;
    const m = await open(key, room, "o2g", f.payload).catch(() => null);
    if (!m) return;
    g.msgs.push(m.hdr);
    if (m.hdr.t === "res") {
      const w = g.waiting.get(m.hdr.id);
      w.parts.push(m.body);
      if (m.hdr.last) {
        g.waiting.delete(m.hdr.id);
        const all = Buffer.concat(w.parts);
        w.resolve({ status: m.hdr.status, body: JSON.parse(String(m.hdr.z ? zlib.inflateRawSync(all) : all) || "null") });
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
      await g.send({ t: "req", id, m, p }, b ? enc(b) : undefined);
    });
  ws.send(frame(KIND.HELLO, 0, text(linkId)));
  await until(() => g.msgs.find((m) => m.t === "hello"));
  await g.send({ t: "join", name });
  return g;
}

test("connector: the edit link is off until opened, stops without closing anyone, and only it edits", async () => {
  const live = app.ctx.live;
  const s = await live.start({ owner: "Hyun" });
  assert.equal(s.links.edit, null);
  assert.equal((await live.rotate("edit")).links.edit, null, "no link to replace yet");
  const on = await live.setEdit("on");
  assert.equal(on.edit, "on");
  assert.match(on.links.edit, /#[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}$/);
  assert.ok(![s.links.view, s.links.comment].includes(on.links.edit));

  const e = await guest(on.links.edit, "Jiwoo");
  const c = await guest(s.links.comment, "Joon");
  assert.equal(e.msgs.find((m) => m.t === "hello").role, "edit");
  await until(() => live.state().guests.length === 2);
  const b = { op: "text", file: "a.html", path: "1", tag: "p", text: "from the edit link" };
  assert.equal((await c.req("POST", "/api/guest/edit", b)).status, 403, "comment link");
  const ok = await e.req("POST", "/api/guest/edit", b);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.match(await readA(), /from the edit link/);
  // The edit link includes comments
  assert.equal((await e.req("POST", "/api/comments", { file: "a.html", text: "hi" })).status, 200);
  // Selection is shown to the others, never written
  const seen = [];
  const bc = app.ctx.broadcast;
  app.ctx.broadcast = (m) => (m.type === "live-presence" && seen.push(m), bc(m));
  assert.equal((await e.req("POST", "/api/guest/select", { file: "a.html", path: "1" })).status, 200);
  await until(() => seen.find((m) => m.sels?.some((x) => x.name === "Jiwoo" && x.path === "1")));
  await until(() => c.msgs.find((m) => m.t === "pres" && m.sels?.some((x) => x.name === "Jiwoo")));
  assert.equal((await e.req("POST", "/api/guest/select", { file: "../x.html", path: "1" })).status, 400);
  app.ctx.broadcast = bc;

  // Stop editing: the guest stays (view and comment go on), edits are refused, the guest hears it
  const paused = await live.setEdit("paused");
  assert.equal(paused.edit, "paused");
  await until(() => e.msgs.find((m) => m.t === "ev" && m.ev.type === "live-edit" && m.ev.editing === false));
  assert.equal((await e.req("POST", "/api/guest/edit", { ...b, text: "again" })).status, 403);
  assert.equal((await e.req("POST", "/api/guest/undo", {})).status, 403);
  assert.equal((await e.req("GET", "/api/board")).status, 200);
  assert.equal((await e.req("POST", "/api/comments", { file: "a.html", text: "still here" })).status, 200);
  assert.equal(e.closed, null);
  // Open again: the same link works
  const again = await live.setEdit("on");
  assert.equal(again.links.edit, on.links.edit);
  assert.equal((await e.req("POST", "/api/guest/undo", {})).status, 200);
  // Undo all from the owner's route
  const base = app.url.replace("localhost", "127.0.0.1");
  assert.equal((await fetch(`${base}/api/live/edit`, { method: "POST", body: JSON.stringify({ state: "on" }) })).status, 403, "only the canvas page");
  assert.equal((await fetch(`${base}/api/live/undo-guest`, { method: "POST", headers: { Origin: "https://evil.example" }, body: "{}" })).status, 403);
  // A new room starts with editing off again
  live.stop();
  const s2 = await live.start({ owner: "Hyun" });
  assert.equal(s2.edit, "off");
  assert.equal(s2.links.edit, null);
  live.stop();
});
