// AI-generated with Claude Code, 2026-11-29, reviewed by Hyun Park
// AI requests for the agent the person is talking to (server/requests.mjs): the state machine (waiting → taken → done | failed,
// cancel only while waiting, retry after a failure, back to waiting when the agent leaves), an atomic take under concurrency, the
// routes (create, mark, settings, hello/bye, list with the context block, finish with the changed board), exports without request
// fields, resolve_pick, and the MCP tools (hello on connect, list_requests, take_request, finish_request, resolve_pick, for_agent)
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

import { TOOL_ROOT } from "../server/args.mjs";
import { createServer } from "../server/index.mjs";
import { cancelRequest, createAgentList, undoState, findInHtml, finishRequest, leftRequest, markRequest, matchSelector, meantFor, nobodyTook, plainComment, retryRequest, takeRequest } from "../server/requests.mjs";
import { extraRoutes } from "../server/routes.mjs";
import { parseHtml, findBody, elementChildren } from "../server/html.mjs";

const skip = !existsSync(path.join(TOOL_ROOT, "dist/index.html")) && "needs an app build (npm run build)";
const base = { id: "c1", file: "a.html", path: "0/1", text: "Bigger", author: "Hyun", createdAt: "2026-11-29T10:00:00.000Z", resolved: false };
const T0 = Date.parse("2026-11-29T10:00:00.000Z");

test("a comment marked For AI is a waiting request; resolved comments and open requests cannot be marked again", () => {
  const r = markRequest(base, { now: T0, attach: { kind: "element", label: 'Link "Go"' } });
  assert.equal(r.forAgent, true);
  assert.deepEqual(r.request, { state: "waiting", at: "2026-11-29T10:00:00.000Z", attach: { kind: "element", label: 'Link "Go"' } });
  assert.equal(base.forAgent, undefined, "the original is not changed");
  assert.equal(markRequest(base, { to: "Codex" }).forAgent, "Codex");
  assert.equal(markRequest(base, { to: "any" }).forAgent, true);
  assert.throws(() => markRequest({ ...base, resolved: true }), /resolved/);
  assert.throws(() => markRequest(r), /already a request/);
});

test("waiting → taken → done: the reply becomes a reply, the comment is resolved, the changed boards are kept", () => {
  const w = markRequest(base, { now: T0 });
  const t = takeRequest(w, { by: "Claude Code", client: "mcp-a", now: T0 + 1000 });
  assert.equal(t.request.state, "taken");
  assert.equal(t.request.by, "Claude Code");
  assert.equal(t.request.client, "mcp-a");
  assert.equal(t.request.takenAt, "2026-11-29T10:00:01.000Z");
  const d = finishRequest(t, { by: "Claude Code", client: "mcp-a", status: "done", reply: "Made it 20px", changed: ["a.html"], now: T0 + 5000 });
  assert.equal(d.request.state, "done");
  assert.equal(d.request.doneAt, "2026-11-29T10:00:05.000Z");
  assert.deepEqual(d.request.changed, ["a.html"]);
  assert.equal(d.resolved, true);
  assert.equal(d.replies.at(-1).author, "Claude Code");
  assert.equal(d.replies.at(-1).text, "Made it 20px");
  assert.throws(() => finishRequest(d, { by: "Claude Code", status: "done", reply: "again" }), /already done/);
});

test("failed shows its reason and can be sent again; finishing needs a take first and a reason for failed", () => {
  const w = markRequest(base, { now: T0 });
  assert.throws(() => finishRequest(w, { by: "Claude Code", status: "done", reply: "x" }), /take_request first/);
  const t = takeRequest(w, { by: "Claude Code", client: "a" });
  assert.throws(() => finishRequest(t, { by: "Claude Code", client: "a", status: "failed", reply: " " }), /why it failed/);
  assert.throws(() => finishRequest(t, { by: "Claude Code", client: "a", status: "maybe", reply: "x" }), /done or failed/);
  const f = finishRequest(t, { by: "Claude Code", client: "a", status: "failed", reply: "The element is gone" });
  assert.equal(f.request.state, "failed");
  assert.equal(f.request.reason, "The element is gone");
  assert.equal(f.resolved, false);
  const again = retryRequest(f);
  assert.equal(again.request.state, "waiting");
  assert.equal(again.request.by, undefined);
  assert.throws(() => retryRequest(again), /Only a failed request/);
});

test("cancel only while waiting (the comment stays, as an ordinary one); a taken request cannot be cancelled", () => {
  const w = markRequest(base);
  const c = cancelRequest(w);
  assert.deepEqual(c, base);
  const t = takeRequest(w, { by: "Codex", client: "b" });
  assert.throws(() => cancelRequest(t), /Codex has taken it; it cannot be cancelled now/);
});

test("one agent per request, and a request for another agent is refused", () => {
  const w = markRequest(base);
  const t = takeRequest(w, { by: "Claude Code", client: "a" });
  assert.throws(() => takeRequest(t, { by: "Codex", client: "b" }), (e) => e.status === 409 && /Already taken by Claude Code/.test(e.message));
  assert.throws(() => takeRequest(t, { by: "Claude Code", client: "a" }), /already taken this request/);
  const forCodex = markRequest(base, { to: "Codex" });
  assert.throws(() => takeRequest(forCodex, { by: "Claude Code", client: "a" }), (e) => e.status === 403 && /for Codex/.test(e.message));
  assert.equal(takeRequest(forCodex, { by: "codex", client: "b" }).request.state, "taken", "labels compare without case");
  assert.equal(meantFor(true, "Anyone"), true);
});

test("an agent that leaves puts its taken request back to waiting; nobody-took-it after ten minutes or with nobody connected", () => {
  const t = takeRequest(markRequest(base, { now: T0 }), { by: "Claude Code", client: "a" });
  const l = leftRequest(t);
  assert.equal(l.request.state, "waiting");
  assert.equal(l.request.left, "Claude Code");
  assert.equal(takeRequest(l, { by: "Codex", client: "b" }).request.left, undefined);
  const w = markRequest(base, { now: T0 });
  assert.equal(nobodyTook(w, { now: T0 + 1000, connected: 0 }), true, "nobody connected: from the start");
  assert.equal(nobodyTook(w, { now: T0 + 1000, connected: 1 }), false);
  assert.equal(nobodyTook(w, { now: T0 + 11 * 60000, connected: 1 }), true);
  assert.equal(nobodyTook({ ...w, request: { ...w.request, seenAt: "x" } }, { now: T0 + 11 * 60000, connected: 1 }), false, "an agent has listed it");
  assert.equal(nobodyTook(t, { connected: 0 }), false);
});

test("exports keep For AI comments as ordinary comments", () => {
  const d = finishRequest(takeRequest(markRequest(base), { by: "A", client: "a" }), { by: "A", client: "a", status: "done", reply: "ok" });
  const p = plainComment(d);
  assert.equal("forAgent" in p, false);
  assert.equal("request" in p, false);
  assert.equal(p.replies.length, 1);
  assert.equal(plainComment(base), base);
});

test("connected agents: hello lists, bye drops, a stale one drops off", async () => {
  let changes = 0;
  const l = createAgentList({ staleMs: 30, onChange: () => changes++ });
  l.hello({ client: "a", label: "Claude Code", cwd: "/p", here: true });
  l.hello({ client: "a", label: "Claude Code", cwd: "/p", here: true });
  l.hello({ client: "b", label: "Codex", cwd: "/q", here: false });
  assert.deepEqual(l.list().map((a) => [a.label, a.here]), [["Claude Code", true], ["Codex", false]]);
  assert.equal(changes, 2, "a repeated hello is not a change");
  l.bye("b");
  assert.equal(l.list().length, 1);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(l.list().length, 0);
});

test("resolve_pick matching: the picked HTML, a selector, visible text; the deepest element wins", () => {
  const html = `<!doctype html><body><main class="screen"><header><h1>Hi</h1></header><a class="ticket-bar cta" href="t.html"><span class="display">Show ticket</span><span class="mono">Doors 19:10</span></a></main></body>`;
  const byHtml = findInHtml(html, { html: `<a class="ticket-bar cta" href="t.html">\n  <span class="display">Show ticket</span><span class="mono">Doors 19:10</span></a>` });
  assert.equal(byHtml[0].path, "0/1");
  assert.equal(findInHtml(html, { selector: "main > a.cta" })[0].path, "0/1");
  assert.equal(findInHtml(html, { selector: "main .display" })[0].path, "0/1/0");
  assert.equal(findInHtml(html, { selector: "header > .display" }).length, 0);
  assert.equal(findInHtml(html, { text: "show ticket" })[0].path, "0/1/0");
  const doc = parseHtml(html);
  const a = elementChildren(elementChildren(findBody(doc))[0])[1];
  assert.equal(matchSelector(a, '[href="t.html"]'), true);
  assert.equal(matchSelector(a, "a.nope"), false);
});

/* ---------- Routes and MCP tools on a running canvas ---------- */

const freePort = () =>
  new Promise((r) => {
    const s = net.createServer();
    s.listen(0, () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
let dir, home, root, app, port;
const prevHome = process.env.EASEL_HOME;
const SCREEN = `<!doctype html><html><head><title>A</title><meta name="board-size" content="390x844"></head><body><main><h1>Hello</h1><a class="cta" href="#">Go</a></main></body></html>`;
before(async () => {
  if (skip) return;
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "dc-req-")));
  home = path.join(root, ".easel-home");
  process.env.EASEL_HOME = home;
  dir = path.join(root, "docs/design");
  await fs.mkdir(path.join(dir, "screens"), { recursive: true });
  await fs.writeFile(path.join(dir, "screens/a.html"), SCREEN);
  await fs.writeFile(path.join(dir, "screens/b.html"), SCREEN.replace("Hello", "Other"));
  port = await freePort();
  app = await createServer({ dir, port, dev: false, extraRoutes, register: true });
});
after(async () => {
  await app?.close();
  if (prevHome == null) delete process.env.EASEL_HOME;
  else process.env.EASEL_HOME = prevHome;
  if (root) await fs.rm(root, { recursive: true, force: true });
});
const call = async (method, p, body, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
};
const agentA = { "X-Easel-Agent": "Claude Code", "X-Easel-Client": "mcp-a" };
const agentB = { "X-Easel-Agent": "Codex", "X-Easel-Client": "mcp-b" };

test("settings are per project (.easel/requests.json) and default to Easel chat", { skip }, async () => {
  assert.deepEqual((await call("GET", "/api/requests/settings")).body, { mode: "chat", to: "any", intro: false });
  assert.deepEqual((await call("POST", "/api/requests/settings", { mode: "host" })).body, { mode: "host", to: "any", intro: false });
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, ".easel/requests.json"), "utf8")), { mode: "host", to: "any", intro: false });
  assert.equal((await call("POST", "/api/requests/settings", { mode: "nonsense", to: "Codex" })).body.mode, "host");
  await call("POST", "/api/requests/settings", { mode: "chat", to: "any" });
});

test("routes: create, list with the context block, an atomic take among 8 racing agents, finish with the changed board", { skip }, async () => {
  const made = (await call("POST", "/api/requests", { action: "create", file: "a.html", path: "0/1", text: "Make Go say Start", author: "Hyun", attach: { kind: "element", label: 'Link "Go"' } })).body.comment;
  assert.equal(made.forAgent, true);
  assert.equal(made.request.state, "waiting");
  assert.equal((await call("POST", "/api/requests", { action: "create", file: "../x.html", text: "x" })).status, 400);
  // for_agent filter on the comments list
  assert.deepEqual((await call("GET", "/api/comments?for_agent=1")).body.comments.map((c) => c.id), [made.id]);
  const listed = (await call("GET", "/api/requests", null, agentA)).body.requests;
  assert.equal(listed.length, 1);
  assert.match(listed[0].context, /\[Design canvas context\]/);
  assert.match(listed[0].context, /Selected element: docs\/design\/screens\/a\.html path 0\/1 <a> "Link "Go""/);
  assert.match(listed[0].context, /<a class="cta" href="#">Go<\/a>/);
  assert.match(listed[0].context, /finish_request with id/);
  // An agent has looked: no longer "nobody has looked"
  assert.ok(JSON.parse(await fs.readFile(path.join(dir, "comments.json"), "utf8")).comments[0].request.seenAt);
  // Eight agents race for it: exactly one gets it
  const racers = Array.from({ length: 8 }, (_, i) => call("POST", "/api/requests", { action: "take", id: made.id }, { "X-Easel-Agent": `Agent ${i}`, "X-Easel-Client": `mcp-${i}` }));
  const results = await Promise.all(racers);
  const won = results.filter((r) => r.status === 200);
  assert.equal(won.length, 1);
  assert.ok(results.filter((r) => r.status === 409).every((r) => /Already taken by Agent \d/.test(r.body.error)));
  const winner = won[0].body.request.by;
  const winnerHeaders = { "X-Easel-Agent": winner, "X-Easel-Client": `mcp-${winner.split(" ")[1]}` };
  assert.equal(won[0].body.edit, "docs/design/screens/a.html");
  assert.match(won[0].body.context, /Make Go say Start/);
  // It holds the board: the canvas shows "… is editing"
  assert.deepEqual(app.ctx.occupancy.snapshot()["a.html"].map((h) => [h.by, h.state]), [[winner, "editing"]]);
  // No cancel once taken
  const cancel = await call("POST", "/api/requests", { action: "cancel", id: made.id });
  assert.equal(cancel.status, 409);
  // The agent edits the file with its own tools, then finishes
  await fs.writeFile(path.join(dir, "screens/a.html"), SCREEN.replace(">Go<", ">Start<"));
  const fin = await call("POST", "/api/requests", { action: "finish", id: made.id, status: "done", reply: "Go now says Start" }, winnerHeaders);
  assert.equal(fin.status, 200);
  assert.deepEqual(fin.body.changed, ["a.html"]);
  const stored = JSON.parse(await fs.readFile(path.join(dir, "comments.json"), "utf8")).comments.find((c) => c.id === made.id);
  assert.equal(stored.resolved, true);
  assert.equal(stored.request.state, "done");
  assert.deepEqual(stored.request.changed, ["a.html"]);
  assert.equal(stored.replies.at(-1).text, "Go now says Start");
  assert.equal(app.ctx.occupancy.snapshot()["a.html"][0].state, "done");
});

test("routes: Send to AI marks an existing comment; cancel and use-chat leave an ordinary comment; a request for Codex is refused to Claude Code", { skip }, async () => {
  const c = (await call("POST", "/api/comments", { file: "b.html", path: "0/0", text: "Shorter heading" })).body.comment;
  const m = (await call("POST", "/api/requests", { action: "mark", id: c.id, attach: { kind: "comment" } })).body.comment;
  assert.equal(m.request.state, "waiting");
  const back = (await call("POST", "/api/requests", { action: "cancel", id: c.id })).body.comment;
  assert.equal(back.forAgent, undefined);
  assert.equal(back.text, "Shorter heading");
  await call("POST", "/api/requests", { action: "mark", id: c.id });
  assert.equal((await call("POST", "/api/requests", { action: "chat", id: c.id })).body.comment.request, undefined);
  const forCodex = (await call("POST", "/api/requests", { action: "create", file: "b.html", path: "", text: "Fix tokens", to: "Codex" })).body.comment;
  assert.equal(forCodex.forAgent, "Codex");
  const list = (await call("GET", "/api/requests", null, agentA)).body.requests.find((r) => r.id === forCodex.id);
  assert.equal(list.meantForYou, false);
  assert.equal(list.context, undefined, "no context for a request that is not yours");
  const refused = await call("POST", "/api/requests", { action: "take", id: forCodex.id }, agentA);
  assert.equal(refused.status, 403);
  assert.equal((await call("POST", "/api/requests", { action: "take", id: forCodex.id }, agentB)).status, 200);
  // Codex leaves before finishing: waiting again, saying so
  assert.equal((await call("POST", "/api/agents/bye", { client: "mcp-b" })).status, 200);
  const after = JSON.parse(await fs.readFile(path.join(dir, "comments.json"), "utf8")).comments.find((x) => x.id === forCodex.id);
  assert.equal(after.request.state, "waiting");
  assert.equal(after.request.left, "Codex");
  // Failed, then sent again
  await call("POST", "/api/requests", { action: "take", id: forCodex.id }, agentB);
  const failed = await call("POST", "/api/requests", { action: "finish", id: forCodex.id, status: "failed", reply: "No tokens.json" }, agentB);
  assert.equal(failed.body.request.state, "failed");
  assert.equal((await call("POST", "/api/requests", { action: "retry", id: forCodex.id })).body.comment.request.state, "waiting");
});

test("two writes for one request: the request keeps both undo steps and Undo the change takes back those two only", { skip }, async () => {
  const file = path.join(dir, "screens/b.html");
  const write = (html) => call("POST", "/api/boards/write", { file: "b.html", html }, agentA);
  // An earlier change by the same agent, before the request: it must survive the request's undo
  const start = (await fs.readFile(file, "utf8")).replace("<main>", '<main data-earlier="1">');
  await write(start);
  const r = (await call("POST", "/api/requests", { action: "create", file: "b.html", path: "0/0", text: "Two steps", author: "Hyun" })).body.comment;
  assert.equal((await call("POST", "/api/requests", { action: "take", id: r.id }, agentA)).status, 200);
  await write(start.replace("<h1>", '<h1 class="one">'));
  await write(start.replace("<h1>", '<h1 class="two">'));
  const fin = await call("POST", "/api/requests", { action: "finish", id: r.id, status: "done", reply: "Heading class is two" }, agentA);
  assert.deepEqual(fin.body.changed, ["b.html"]);
  const stored = JSON.parse(await fs.readFile(path.join(dir, "comments.json"), "utf8")).comments.find((c) => c.id === r.id);
  assert.equal(stored.request.steps.length, 2, "both writes, not the earlier one");
  assert.equal(stored.replies.find((x) => x.id === stored.request.replyId).text, "Heading class is two");
  const undoOf = async () => (await call("GET", "/api/comments")).body.comments.find((c) => c.id === r.id).request.undo;
  assert.equal(await undoOf(), "ready");
  assert.equal((await call("POST", "/api/history/undo-steps", { ids: stored.request.steps })).status, 200);
  assert.equal(await fs.readFile(file, "utf8"), start, "back to just before the request, the earlier change kept");
  assert.equal(await undoOf(), "undone", "the comment now says it was undone (no Undo to press again)");
  assert.equal("undo" in JSON.parse(await fs.readFile(path.join(dir, "comments.json"), "utf8")).comments.find((c) => c.id === r.id).request, false, "never stored");
  globalThis.__twoWriteId = r.id;
});

test("hello lists an agent (here: inside this project), bye drops it", { skip }, async () => {
  await call("POST", "/api/agents/hello", { client: "mcp-h", label: "Claude Code", cwd: root });
  await call("POST", "/api/agents/hello", { client: "mcp-o", label: "Codex", cwd: os.tmpdir() });
  const list = (await call("GET", "/api/agents/connected")).body.agents;
  assert.deepEqual(list.filter((a) => a.client.startsWith("mcp-")).map((a) => [a.label, a.here]), [["Claude Code", true], ["Codex", false]]);
  await call("POST", "/api/agents/bye", { client: "mcp-h" });
  await call("POST", "/api/agents/bye", { client: "mcp-o" });
  assert.equal((await call("GET", "/api/agents/connected")).body.agents.length, 0);
});

test("resolve_pick route: Easel's board frame, a snippet, a selector, the current selection", { skip }, async () => {
  const frame = (await call("POST", "/api/pick/resolve", { html: '<div class="board-frame" data-easel-file="docs/design/screens/b.html" data-easel-path="0/1">' })).body;
  assert.deepEqual([frame.file, frame.path, frame.outerHTML], ["docs/design/screens/b.html", "0/1", '<a class="cta" href="#">Go</a>']);
  const whole = (await call("POST", "/api/pick/resolve", { html: '<div class="board-frame" data-easel-file="docs/design/screens/b.html">' })).body;
  assert.equal(whole.path, null);
  const snip = (await call("POST", "/api/pick/resolve", { html: "<h1>Other</h1>" })).body;
  assert.deepEqual([snip.board, snip.path], ["b.html", "0/0"]);
  assert.equal((await call("POST", "/api/pick/resolve", { selector: "main > h1.nothing" })).status, 404);
  await call("PUT", "/api/selection", { file: "b.html", path: "0/0" });
  const sel = (await call("POST", "/api/pick/resolve", {})).body;
  assert.deepEqual([sel.board, sel.path, sel.how], ["b.html", "0/0", "selection"]);
});

test("a view-only export carries For AI comments without request status", { skip }, async () => {
  const r = await call("POST", "/api/export", { format: "web", singleFile: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const files = (await fs.readdir(r.body.out, { recursive: true })).filter((f) => f.endsWith(".html"));
  const all = (await Promise.all(files.map((f) => fs.readFile(path.join(r.body.out, f), "utf8")))).join("\n");
  assert.match(all, /Go now says Start/, "the request's comment and reply are there");
  assert.doesNotMatch(all, /"forAgent"|"request":\{"state"/);
});

/* ---------- MCP tools ---------- */

async function mcp(name = "claude-code") {
  const client = new Client({ name, version: "1.0.0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(TOOL_ROOT, "bin/mcp.mjs")], cwd: root, env: { PATH: process.env.PATH, HOME: process.env.HOME, EASEL_HOME: home }, stderr: "ignore" }));
  return client;
}
const text = (r) => r.content.map((c) => c.text ?? "").join("\n");
const until = async (fn, ms = 4000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) if (await fn()) return true;
  return false;
};

test("MCP: hello on connect, list_requests → take_request → finish_request, a second agent is told it is taken, bye on close", { skip }, async () => {
  const req = (await call("POST", "/api/requests", { action: "create", file: "b.html", path: "0/0", text: "Say Hi instead", author: "Hyun" })).body.comment;
  const a = await mcp("claude-code");
  const b = await mcp("codex-mcp-client");
  try {
    assert.ok(await until(async () => (await call("GET", "/api/agents/connected")).body.agents.length === 2), "both said hello");
    const labels = (await call("GET", "/api/agents/connected")).body.agents.map((x) => [x.label, x.here]).sort();
    assert.deepEqual(labels, [["Claude Code", true], ["Codex", true]]);
    const list = text(await a.callTool({ name: "list_requests", arguments: {} }));
    assert.match(list, new RegExp(`## ${req.id} · waiting · for any agent · b.html path 0/0`));
    assert.match(list, /\[Request\]\nSay Hi instead/);
    const took = await a.callTool({ name: "take_request", arguments: { id: req.id } });
    assert.ok(!took.isError, text(took));
    assert.match(text(took), /You hold docs\/design\/screens\/b\.html now/);
    const second = await b.callTool({ name: "take_request", arguments: { id: req.id } });
    assert.equal(second.isError, true);
    assert.match(text(second), /Already taken by Claude Code/);
    assert.match(text(await b.callTool({ name: "list_requests", arguments: {} })), /taken by Claude Code[\s\S]*Skip it/);
    await fs.writeFile(path.join(dir, "screens/b.html"), (await fs.readFile(path.join(dir, "screens/b.html"), "utf8")).replace("Other", "Hi"));
    const fin = text(await a.callTool({ name: "finish_request", arguments: { id: req.id, status: "done", reply: "The heading says Hi" } }));
    assert.match(fin, /is done\. Changed: b\.html/);
    const forAgent = JSON.parse(text(await a.callTool({ name: "list_comments", arguments: { for_agent: true } })));
    assert.ok(forAgent.comments.every((c) => c.forAgent));
    const pick = JSON.parse(text(await a.callTool({ name: "resolve_pick", arguments: { text: "Hi" } })));
    assert.deepEqual([pick.board, pick.path], ["b.html", "0/0"]);
  } finally {
    await a.close();
    await b.close();
  }
  assert.ok(await until(async () => (await call("GET", "/api/agents/connected")).body.agents.length === 0), "both said bye");
});

test("after a restart a done request's undo steps are gone: the comments say so instead of offering Undo", { skip }, async () => {
  const id = globalThis.__twoWriteId;
  assert.ok(id);
  await app.close();
  app = await createServer({ dir, port, dev: false, extraRoutes, register: true });
  const c = (await call("GET", "/api/comments")).body.comments.find((x) => x.id === id);
  assert.equal(c.request.undo, "gone");
  assert.equal(undoState(app.ctx.history, ["s1"]), "gone");
  assert.equal(undoState(app.ctx.history, []), null);
});
