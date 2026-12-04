// AI-generated with Claude Code, 2026-11-29, reviewed by Hyun Park
// AI requests that go to the agent the person is already talking to (host mode). A request is a comment marked For AI: the comment
// gains forAgent (true for any agent, or one agent's label) and request { state, by, client, takenAt, doneAt, attach, … }. The states:
// waiting → taken → done | failed; a waiting request can be cancelled (it stays as an ordinary comment) or sent to Easel's own chat,
// a failed one can go back to waiting, a taken one cannot be cancelled (undo afterwards through the board's activity tag). Agents
// connect with a hello (bin/mcp.mjs), list requests with the same context block Easel's chat builds, take one (atomic: every comment
// write runs in store.exclusive) and finish it. Also: where AI requests go for this project (.easel/requests.json) and
// resolve_pick (a picked element from the host's own element picker → file, path, outerHTML).
import fs from "node:fs/promises";
import path from "node:path";

import { cleanAgent } from "./agents.mjs";
import { buildPrompt } from "./chat.mjs";
import { boardFile, routeWrite } from "./forks.mjs";
import { easelDir, rootOf, toPosix, writeAtomic } from "./fsutil.mjs";
import { elementChildren, findBody, hashText, inspect, parseHtml, rangeOf, textOf } from "./html.mjs";
import { requestScope } from "./history.mjs";
import { readBody, safeJoin, sendJson } from "./index.mjs";
import { real, within } from "./registry.mjs";

/** An agent that has not said hello again for this long is no longer listed (bin/mcp.mjs says hello every minute) */
export const AGENT_STALE_MS = 3 * 60 * 1000;
/** A waiting request nobody has looked at for this long shows "No agent has looked yet" */
export const NOBODY_MS = 10 * 60 * 1000;

const OUTER_LIMIT = 4096;
/** How an agent changes a board for a request: the same sentence in take_request, the context block, SKILL.md and /easel:requests */
export const WRITE_RULE = "Change boards only through write_board (read_board first, then send the whole HTML); do not use file-editing tools. If you cannot do it, call finish_request with status failed and the reason.";
const newId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/* ---------- The request state machine (pure: each returns the changed comment or throws { status, message }) ---------- */

const fail = (status, message) => Object.assign(new Error(message), { status });
const clone = (c) => JSON.parse(JSON.stringify(c));
const isRequest = (c) => !!c?.forAgent && !!c.request;
/** forAgent as stored: true (any agent) or one agent's label */
export const addressee = (to) => (typeof to === "string" && to.trim() && to.trim().toLowerCase() !== "any" ? cleanAgent(to) : true);
/** Whether agent `by` may take a request addressed to forAgent */
export const meantFor = (forAgent, by) => forAgent === true || String(forAgent).toLowerCase() === String(by ?? "").toLowerCase();

/** Marks a comment For AI: a new waiting request (attach: what it points at, for the agent and the canvas) */
export function markRequest(c, { to, attach, now = Date.now() } = {}) {
  if (c.resolved) throw fail(409, "That comment is resolved; reopen it first");
  if (isRequest(c) && ["waiting", "taken"].includes(c.request.state)) throw fail(409, `That comment is already a request (${c.request.state})`);
  const n = clone(c);
  n.forAgent = addressee(to);
  n.request = { state: "waiting", at: new Date(now).toISOString(), ...(attach && Object.keys(attach).length ? { attach } : {}) };
  return n;
}

/** Cancel while waiting: the comment stays, as an ordinary comment */
export function cancelRequest(c) {
  if (!isRequest(c)) throw fail(409, "That comment is not a request");
  if (c.request.state === "taken") throw fail(409, `${c.request.by ?? "An agent"} has taken it; it cannot be cancelled now. Undo the change when it is done.`);
  const n = clone(c);
  delete n.forAgent;
  delete n.request;
  return n;
}

/** An agent takes a waiting request: one agent only, and only one meant for it */
export function takeRequest(c, { by, client, now = Date.now() }) {
  if (!isRequest(c)) throw fail(404, "That comment is not a request");
  const r = c.request;
  if (r.state === "taken") throw fail(409, r.client && r.client === client ? "You have already taken this request" : `Already taken by ${r.by ?? "another agent"}`);
  if (r.state === "done") throw fail(409, `Already done by ${r.by ?? "another agent"}`);
  if (r.state === "failed") throw fail(409, "This request failed; the person has to send it again");
  if (!meantFor(c.forAgent, by)) throw fail(403, `This request is for ${c.forAgent}, not ${by}; skip it`);
  const n = clone(c);
  n.request = { ...r, state: "taken", by, client, takenAt: new Date(now).toISOString() };
  delete n.request.left;
  return n;
}

/** The agent that took a request finishes it: done (its reply becomes a reply and the comment is resolved) or failed (the reason shows) */
export function finishRequest(c, { by, client, status, reply, changed = [], steps = [], now = Date.now() }) {
  if (!isRequest(c)) throw fail(404, "That comment is not a request");
  const r = c.request;
  if (r.state !== "taken") throw fail(409, r.state === "waiting" ? "Take the request with take_request first" : `This request is already ${r.state}`);
  if (r.client && client && r.client !== client && r.by !== by) throw fail(409, `Taken by ${r.by ?? "another agent"}, not you`);
  if (status !== "done" && status !== "failed") throw fail(400, "status is done or failed");
  const text = String(reply ?? "").trim();
  if (status === "failed" && !text) throw fail(400, "Say why it failed in reply");
  const n = clone(c);
  const at = new Date(now).toISOString();
  n.request = { ...r, state: status, doneAt: at, ...(status === "failed" ? { reason: text.slice(0, 500) } : {}), ...(changed.length ? { changed } : {}), ...(steps.length ? { steps } : {}) };
  if (status === "done") {
    if (text) {
      // The agent's one line is a reply, and the request points at it so the finished comment can say it next to what changed
      const rep = { id: newId("r"), author: by ?? r.by ?? "AI", text, createdAt: at };
      n.replies = [...(n.replies ?? []), rep];
      n.request.replyId = rep.id;
    }
    n.resolved = true;
  }
  return n;
}

/** Retry after a failure: waiting again */
export function retryRequest(c) {
  if (!isRequest(c) || c.request.state !== "failed") throw fail(409, "Only a failed request can be sent again");
  const n = clone(c);
  const { attach, at } = n.request;
  n.request = { state: "waiting", at: at ?? new Date().toISOString(), ...(attach ? { attach } : {}) };
  return n;
}

/** The agent that took it left before finishing: waiting again, saying who left */
export function leftRequest(c) {
  if (!isRequest(c) || c.request.state !== "taken") return c;
  const n = clone(c);
  const { attach, at, by } = n.request;
  n.request = { state: "waiting", at, ...(attach ? { attach } : {}), left: by ?? "An agent" };
  return n;
}

/** "No agent has looked yet": still waiting, and no agent connected, or none has listed it for NOBODY_MS */
export function nobodyTook(c, { now = Date.now(), connected = 0, nobodyMs = NOBODY_MS } = {}) {
  if (!isRequest(c) || c.request.state !== "waiting") return false;
  if (!connected) return true;
  if (c.request.seenAt) return false;
  return now - Date.parse(c.request.at ?? 0) > nobodyMs;
}

/**
 * Whether a done request's own undo steps can still be undone: ready (all applied), undone (taken back by Undo the change, a tag's
 * Undo or a plain undo), gone (not in this server's history: it restarted, or the history was cleared). Worked out from the history
 * each time the comments are read, never stored
 */
export function undoState(history, ids) {
  if (!ids?.length) return null;
  const { undo, redo } = history.entries();
  const undid = new Set(undo.flatMap((s) => s.undid ?? []));
  const redone = new Set(redo.map((s) => s.id));
  if (ids.every((id) => undid.has(id) || redone.has(id))) return "undone";
  const applied = new Set(undo.map((s) => s.id));
  return ids.every((id) => applied.has(id)) ? "ready" : "gone";
}

/** What a view-only export keeps of a comment: an ordinary comment, without request status or controls */
export function plainComment(c) {
  if (!c || (!("forAgent" in c) && !("request" in c))) return c;
  const { forAgent, request, ...rest } = c;
  return rest;
}

/* ---------- Connected agents (in memory) ---------- */

export function createAgentList({ staleMs = AGENT_STALE_MS, onChange = () => {} } = {}) {
  const list = new Map(); // client → { client, label, cwd, here, at, seen }
  const fresh = () => [...list.values()].filter((a) => Date.now() - a.seen < staleMs);
  return {
    hello(a) {
      const cur = list.get(a.client);
      list.set(a.client, { ...cur, ...a, at: cur?.at ?? Date.now(), seen: Date.now() });
      if (!cur) onChange();
    },
    seen(client) {
      const a = client && list.get(client);
      if (a) a.seen = Date.now();
    },
    bye(client) {
      if (list.delete(client)) onChange();
    },
    list: () => fresh().map(({ client, label, here, at }) => ({ client, label, here, at })),
    labelOf: (client) => list.get(client)?.label ?? null,
  };
}

/* ---------- Settings: where AI requests go, per project (.easel/requests.json, never committed) ---------- */

export const DEFAULT_SETTINGS = { mode: "chat", to: "any", intro: false };
async function readSettings(dir) {
  try {
    const d = JSON.parse(await fs.readFile(path.join(dir, ".easel", "requests.json"), "utf8"));
    return { mode: d.mode === "host" ? "host" : "chat", to: typeof d.to === "string" && d.to ? cleanAgent(d.to) : "any", intro: !!d.intro };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
async function writeSettings(dir, s) {
  await writeAtomic(path.join(await easelDir(dir), "requests.json"), JSON.stringify(s, null, 1) + "\n");
}

/* ---------- resolve_pick: a picked element → file, path, outerHTML ---------- */

/** Every element of a document with its path ("0/5"), depth-first */
function* walk(node, prefix = "") {
  const kids = elementChildren(node);
  for (let i = 0; i < kids.length; i++) {
    const p = prefix ? `${prefix}/${i}` : String(i);
    yield { node: kids[i], path: p };
    yield* walk(kids[i], p);
  }
}
const squash = (s) => String(s ?? "").replace(/\s+/g, " ").replace(/>\s+</g, "><").trim();
const attr = (n, name) => n.attrs?.find((a) => a.name === name)?.value;

/** One compound selector (tag, #id, .class, [attr], [attr=value]) against a parse5 element */
function matchCompound(n, sel) {
  const re = /([a-zA-Z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:([~^$*|]?=)["']?([^"'\]]*)["']?)?\]/g;
  let m;
  let used = 0;
  while ((m = re.exec(sel))) {
    used += m[0].length;
    if (m[1] && n.tagName !== m[1].toLowerCase()) return false;
    if (m[2] && attr(n, "id") !== m[2]) return false;
    if (m[3] && !(attr(n, "class") ?? "").split(/\s+/).includes(m[3])) return false;
    if (m[4]) {
      const v = attr(n, m[4]);
      if (v == null) return false;
      if (m[5] === "=" && v !== m[6]) return false;
      if (m[5] === "*=" && !v.includes(m[6])) return false;
      if (m[5] === "^=" && !v.startsWith(m[6])) return false;
      if (m[5] === "$=" && !v.endsWith(m[6])) return false;
    }
  }
  return used === sel.replace(/:[\w-]+(\([^)]*\))?/g, "").length;
}
/** A selector made of compound parts with descendant or child combinators ("main .card > button.primary") */
export function matchSelector(n, selector) {
  const parts = String(selector).trim().replace(/\s*>\s*/g, " > ").split(/\s+/).filter(Boolean);
  const test = (node, i) => {
    if (!node || !node.tagName || !matchCompound(node, parts[i])) return false;
    if (i === 0) return true;
    if (parts[i - 1] === ">") return test(node.parentNode, i - 2);
    for (let p = node.parentNode; p && p.tagName; p = p.parentNode) if (test(p, i - 1)) return true;
    return false;
  };
  return parts.length > 0 && test(n, parts.length - 1);
}

/** Candidates in one board's HTML for what the picker saw */
export function findInHtml(html, { html: picked, selector, text } = {}) {
  const doc = parseHtml(html);
  const body = findBody(doc);
  if (!body) return [];
  const want = picked ? squash(picked) : "";
  const words = text ? squash(text).toLowerCase() : "";
  const hits = [];
  for (const { node, path: p } of walk(body)) {
    const r = rangeOf(node);
    if (!r) continue;
    const src = html.slice(r.start, r.end);
    let score = 0;
    if (want) {
      const s = squash(src);
      if (s === want) score = 3;
      else if (want.length > 24 && s.startsWith(want.slice(0, Math.min(want.length, 200)))) score = 2;
      else continue;
    }
    if (selector) {
      if (!matchSelector(node, selector)) continue;
      score += 1;
    }
    if (words) {
      const t = squash(textOf(node)).toLowerCase();
      if (t === words) score += 2;
      else if (!want && !selector) continue;
    }
    hits.push({ path: p, source: src, score, depth: p.split("/").length });
  }
  // Best score first; among equals the deepest (the element itself, not the containers around it)
  return hits.sort((a, b) => b.score - a.score || b.depth - a.depth);
}

/* ---------- Routes ---------- */

async function readComments(ctx) {
  try {
    const d = JSON.parse(await fs.readFile(path.join(ctx.dir, "comments.json"), "utf8"));
    return Array.isArray(d.comments) ? d.comments : [];
  } catch {
    return [];
  }
}
async function writeComments(ctx, comments) {
  await writeAtomic(path.join(ctx.dir, "comments.json"), JSON.stringify({ comments }, null, 1) + "\n");
  ctx.broadcast({ type: "comments-changed" });
}

/** What an agent reads for one request: its fields and the context block Easel's own chat would send (server/chat.mjs buildPrompt) */
async function requestContext(ctx, c, chatState) {
  let selection = null;
  if (c.path) {
    const html = await fs.readFile(safeJoin(ctx.store.screensDir, c.file) ?? "", "utf8").catch(() => null);
    const info = html != null ? inspect(html, c.path) : null;
    if (info) selection = { file: c.file, path: c.path, tag: info.tag, label: c.request?.attach?.label ?? null, outerHTML: info.source.length > OUTER_LIMIT ? info.source.slice(0, OUTER_LIMIT) + "…" : info.source };
  }
  const boards = [...new Set([c.file, ...(c.request?.attach?.boards ?? [])])].filter(boardFile);
  const body = {
    text: `${c.text}\n\n(Easel request ${c.id} from ${c.author}${c.path && !selection ? `, at path ${c.path} (the element is gone)` : ""}. Do only what it asks. ${WRITE_RULE} When finished call finish_request with id "${c.id}", status done and a one-line reply saying what changed.)`,
    attach: { boards, selection: !!selection, visible: false },
    agent: "claude",
  };
  return buildPrompt(ctx, body, { selection, context: null, errors: chatState?.errors ?? {} });
}

/** A request as the agent sees it */
const brief = (c, by) => ({
  id: c.id,
  state: c.request.state,
  for: c.forAgent === true ? "any agent" : c.forAgent,
  meantForYou: meantFor(c.forAgent, by),
  file: c.file,
  path: c.path || null,
  text: c.text,
  author: c.author,
  at: c.request.at,
  ...(c.request.attach?.kind ? { kind: c.request.attach.kind } : {}),
  ...(c.request.by ? { by: c.request.by } : {}),
  ...(c.request.left ? { left: c.request.left } : {}),
  // When an agent first listed it while waiting (the Claude Code wake hook announces a request again only while this is unset)
  ...(c.request.seenAt ? { seenAt: c.request.seenAt } : {}),
});

/** In-memory: each taken request's board contents when it was taken, so finishing can tell which boards changed */
const bases = new Map();
const readScreenText = (ctx, f) => fs.readFile(safeJoin(ctx.store.screensDir, f) ?? "", "utf8").catch(() => null);

/** One request change, inside store.exclusive. Throws { status } for a refusal */
async function change(ctx, b, s) {
  const list = await readComments(ctx);
  const save = async (n) => {
    const i = list.findIndex((x) => x.id === n.id);
    if (i >= 0) list[i] = n;
    else list.push(n);
    await writeComments(ctx, list);
    return n;
  };
  const find = () => {
    const c = list.find((x) => x.id === b.id);
    if (!c) throw fail(404, "Request not found");
    return c;
  };
  if (b.action === "create") {
    if (!boardFile(b.file) || !String(b.text ?? "").trim()) throw fail(400, "file and text are required");
    const c = { id: newId("c"), file: b.file, path: b.path ?? "", text: String(b.text).trim(), author: b.author ?? s.person ?? process.env.USER ?? "unknown", createdAt: new Date().toISOString(), resolved: false };
    const settings = await readSettings(ctx.dir);
    return { comment: await save(markRequest(c, { to: b.to ?? settings.to, attach: b.attach })) };
  }
  if (b.action === "mark") {
    const settings = await readSettings(ctx.dir);
    return { comment: await save(markRequest(find(), { to: b.to ?? settings.to, attach: b.attach })) };
  }
  if (b.action === "cancel") return { comment: await save(cancelRequest(find())) };
  if (b.action === "retry") return { comment: await save(retryRequest(find())) };
  // Use Easel chat: the request becomes an ordinary comment again and the app attaches it to its own chat
  if (b.action === "chat") {
    const c = find();
    if (c.request?.state === "taken") throw fail(409, `${c.request.by ?? "An agent"} has taken it`);
    return { comment: await save(cancelRequest(c)) };
  }
  if (b.action === "take") {
    const by = s.agent ?? cleanAgent(b.by);
    if (!by) throw fail(400, "Only an agent can take a request");
    const c = takeRequest(find(), { by, client: s.client ?? null });
    // Claim its board like claim_board: the agent holds it (others see "… is editing"), or gets a fork when another agent is on it
    const claim = await routeWrite(ctx, c.file);
    const before = await readScreenText(ctx, claim.file);
    if (!claim.created) ctx.occupancy.agentWrite(claim.file, by, { client: s.client, before });
    bases.set(c.id, { [claim.file]: before == null ? null : hashText(before), ...(claim.file !== c.file ? { [c.file]: hashText((await readScreenText(ctx, c.file)) ?? "") } : {}) });
    c.request.file = claim.file;
    await save(c);
    return { take: { c, by, claim } };
  }
  if (b.action === "finish") {
    const c0 = find();
    const by = s.agent ?? c0.request?.by;
    const changed = [];
    for (const [f, h] of Object.entries(bases.get(c0.id) ?? {})) {
      const now = await readScreenText(ctx, f);
      if ((now == null ? null : hashText(now)) !== h) changed.push(f);
    }
    // Its own undo steps: the agent's writes (write_board, edits through Easel) and outside writes to the boards it held, since it took
    // the request. "Undo the change" undoes exactly these, however many there were, and nothing the same agent did before
    const since = Date.parse(c0.request?.takenAt ?? "") || 0;
    const held = new Set(Object.keys(bases.get(c0.id) ?? {}).map((f) => safeJoin(ctx.store.screensDir, f)));
    await ctx.history.observe();
    const steps = ctx.history
      .entries()
      .undo.filter((st) => (st.lastAt ?? st.at) >= since && (st.by === by || (!st.by && !st.person && st.outside)) && st.changes.some((ch) => held.has(ch.path)))
      .map((st) => st.id);
    const c = finishRequest(c0, { by, client: s.client ?? null, status: b.status, reply: b.reply, changed, steps });
    bases.delete(c.id);
    await save(c);
    // Its boards show "… · done" now rather than after the quiet time
    if (s.client) ctx.occupancy.clientGone(s.client);
    return { request: brief(c, by), changed, resolved: c.resolved };
  }
  throw fail(400, "Unknown action");
}

/** The connected-agent list of a canvas, made on first use */
export const agentsOf = (ctx) => (ctx.agentList ??= createAgentList({ onChange: () => ctx.broadcast({ type: "agents-changed" }) }));

export function requestRoutes({ chatState, getSelection } = {}) {
  return [
    // Agents connect (bin/mcp.mjs after initialize, then every minute) and leave
    [
      "POST",
      "/api/agents/hello",
      async (req, res, url, ctx) => {
        const b = await readBody(req);
        const s = requestScope.getStore();
        const client = cleanAgent(b.client) || s?.client;
        if (!client) return sendJson(res, 400, { error: "client is required" });
        const label = cleanAgent(b.label) || s?.agent || "AI";
        let here = false;
        try {
          here = !!b.cwd && within(real(String(b.cwd)), real(rootOf(ctx.dir)));
        } catch {
          here = false;
        }
        agentsOf(ctx).hello({ client, label, cwd: String(b.cwd ?? ""), here });
        const settings = await readSettings(ctx.dir);
        sendJson(res, 200, { ok: true, mode: settings.mode, waiting: (await readComments(ctx)).filter((c) => isRequest(c) && c.request.state === "waiting" && meantFor(c.forAgent, label)).length });
      },
    ],
    [
      "POST",
      "/api/agents/bye",
      async (req, res, url, ctx) => {
        const client = cleanAgent((await readBody(req)).client);
        if (!client) return sendJson(res, 400, { error: "client is required" });
        agentsOf(ctx).bye(client);
        // Requests it had taken go back to waiting ("left before finishing")
        await ctx.store.exclusive(async () => {
          const list = await readComments(ctx);
          let changed = false;
          const next = list.map((c) => {
            if (isRequest(c) && c.request.state === "taken" && c.request.client === client) {
              changed = true;
              bases.delete(c.id);
              return leftRequest(c);
            }
            return c;
          });
          if (changed) await writeComments(ctx, next);
        });
        sendJson(res, 200, { ok: true });
      },
    ],
    ["GET", "/api/agents/connected", async (req, res, url, ctx) => sendJson(res, 200, { agents: agentsOf(ctx).list() })],
    // Where AI requests go for this project
    ["GET", "/api/requests/settings", async (req, res, url, ctx) => sendJson(res, 200, await readSettings(ctx.dir))],
    [
      "POST",
      "/api/requests/settings",
      async (req, res, url, ctx) => {
        const b = await readBody(req);
        const cur = await readSettings(ctx.dir);
        const next = {
          mode: b.mode === "host" || b.mode === "chat" ? b.mode : cur.mode,
          to: typeof b.to === "string" ? cleanAgent(b.to) || "any" : cur.to,
          intro: b.intro === undefined ? cur.intro : !!b.intro,
        };
        await writeSettings(ctx.dir, next);
        ctx.broadcast({ type: "requests-settings", settings: next });
        sendJson(res, 200, next);
      },
    ],
    // The requests an agent can see: waiting and taken ones, with the context block for each (?context=0 leaves it out)
    [
      "GET",
      "/api/requests",
      async (req, res, url, ctx) => {
        const s = requestScope.getStore();
        const by = s?.agent ?? url.searchParams.get("by") ?? "";
        agentsOf(ctx).seen(s?.client);
        const all = await readComments(ctx);
        const open = all.filter((c) => isRequest(c) && (c.request.state === "waiting" || c.request.state === "taken"));
        const withContext = url.searchParams.get("context") !== "0";
        const out = [];
        for (const c of open) out.push({ ...brief(c, by), ...(withContext && c.request.state === "waiting" && meantFor(c.forAgent, by) ? { context: await requestContext(ctx, c, chatState) } : {}) });
        // An agent has looked: the waiting ones meant for it are no longer "nobody has looked"
        if (s?.agent && s.client && open.some((c) => c.request.state === "waiting" && !c.request.seenAt && meantFor(c.forAgent, by))) {
          await ctx.store.exclusive(async () => {
            const list = await readComments(ctx);
            const at = new Date().toISOString();
            for (const c of list) if (isRequest(c) && c.request.state === "waiting" && !c.request.seenAt && meantFor(c.forAgent, by)) c.request.seenAt = at;
            await writeComments(ctx, list);
          });
        }
        sendJson(res, 200, { requests: out });
      },
    ],
    // Every change to a request (runs in store.exclusive: /api/comments… is a locked route, so take is atomic)
    // Every change to a request. The read-modify-write runs in store.exclusive (with every other comment and board write), so take is
    // atomic; the context block is built after, outside the lock (buildPrompt reads the board through the store)
    [
      "POST",
      "/api/requests",
      async (req, res, url, ctx) => {
        const b = await readBody(req);
        const s = requestScope.getStore() ?? {};
        let r;
        try {
          r = await ctx.store.exclusive(() => change(ctx, b, s));
        } catch (e) {
          if (e.status) return sendJson(res, e.status, { error: e.message });
          throw e;
        }
        if (r.take) {
          const { c, by, claim } = r.take;
          agentsOf(ctx).seen(s.client);
          const dir = toPosix(path.relative(rootOf(ctx.dir), ctx.store.screensDir)) || "screens";
          return sendJson(res, 200, {
            request: brief(c, by),
            edit: `${dir}/${claim.file}`,
            forked: claim.forked,
            message: claim.forked ? `${claim.while ?? "Another agent"} is editing ${c.file}, so a fork was made for you: ${dir}/${claim.file}. ${WRITE_RULE}` : `You hold ${dir}/${claim.file} now. ${WRITE_RULE}`,
            context: await requestContext(ctx, c, chatState),
          });
        }
        sendJson(res, 200, r);
      },
    ],
    // The host's element picker saw part of a board: which file and element it is
    [
      "POST",
      "/api/pick/resolve",
      async (req, res, url, ctx) => {
        const b = await readBody(req);
        const screens = toPosix(path.relative(rootOf(ctx.dir), ctx.store.screensDir)) || "screens";
        const sel = getSelection?.() ?? null;
        const answer = async (file, p, how) => {
          const html = await readScreenText(ctx, file);
          const info = html != null && p ? inspect(html, p) : null;
          if (!info) return sendJson(res, 404, { error: `No element at ${p} in ${file}` });
          return sendJson(res, 200, { file: `${screens}/${file}`, board: file, path: p, tag: info.tag, outerHTML: info.source.length > OUTER_LIMIT ? info.source.slice(0, OUTER_LIMIT) + "…" : info.source, how });
        };
        const html = typeof b.html === "string" ? b.html : "";
        // The board frame Easel draws carries where it is (data-easel-file, and data-easel-path while an element is selected on it)
        const fileAttr = /data-easel-file="([^"]+)"/.exec(html)?.[1];
        if (fileAttr) {
          const file = fileAttr.startsWith(screens + "/") ? fileAttr.slice(screens.length + 1) : fileAttr;
          const p = /data-easel-path="([^"]+)"/.exec(html)?.[1];
          if (p) return answer(file, p, "frame");
          if (sel?.file === file) return answer(file, sel.path, "frame + selection");
          return sendJson(res, 200, { file: `${screens}/${file}`, board: file, path: null, how: "frame", note: "The pick is the whole board; nothing is selected on it" });
        }
        if (!html.trim() && !b.selector && !b.text) {
          if (!sel) return sendJson(res, 404, { error: "Nothing picked and nothing selected in Easel" });
          return answer(sel.file, sel.path, "selection");
        }
        const files = (await ctx.store.syncBoard()).files ?? [];
        const found = [];
        for (const f of files) {
          const src = await readScreenText(ctx, f);
          if (src == null) continue;
          for (const h of findInHtml(src, { html: html || undefined, selector: b.selector, text: b.text }).slice(0, 3)) found.push({ file: f, ...h });
        }
        found.sort((a, b2) => b2.score - a.score || b2.depth - a.depth);
        if (!found.length) return sendJson(res, 404, { error: "No element on any board matches that" });
        const best = found[0];
        const others = found.filter((x) => x !== best && x.score === best.score).slice(0, 5).map((x) => ({ file: `${screens}/${x.file}`, path: x.path }));
        return sendJson(res, 200, { file: `${screens}/${best.file}`, board: best.file, path: best.path, outerHTML: best.source.length > OUTER_LIMIT ? best.source.slice(0, OUTER_LIMIT) + "…" : best.source, how: html ? "html" : b.selector ? "selector" : "text", ...(others.length ? { alsoMatches: others } : {}) });
      },
    ],
  ];
}
