// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// What a live-share guest may ask, and the answers. Guest requests never go through the app's HTTP routes: each allowed request is
// answered here, in process, by a handler written for guests (local paths and owner-only fields left out, the guest's name and
// role decided by the owner's side). Anything not in GUEST_ROUTES or the static rules is 403 and no app code runs for it.
// Every app route must be classified in inventory.mjs (a test fails when a new route is not). Edit links add routes of their own under
// /api/guest/ (never app routes): structured edits checked by guestEdit.mjs, and only while the owner has editing open.
import fs from "node:fs/promises";
import path from "node:path";

import { MIME, injectProbe, safeJoin } from "../index.mjs";
import { readComments, writeComments } from "../routes.mjs";
import { EDIT_LIMITS } from "./guestEdit.mjs";
import { cleanViewport } from "./viewport.mjs";

const enc = new TextEncoder();
const json = (status, body) => ({ status, type: MIME[".json"], body: enc.encode(JSON.stringify(body)) });
const deny = (status = 403, why = "not allowed") => json(status, { error: why });
/** The largest file a guest is sent */
export const MAX_FILE = 32 * 1024 * 1024;
/** Comment text and reply length */
export const MAX_TEXT = 4000;
const ROLE_RANK = { view: 1, comment: 2, edit: 3 };
/** Files at the design folder's root that guests get through the API only (filtered), never as files */
const PRIVATE_ROOT = new Set(["comments.json", "board.json"]);

/** A comment as a guest sees it: no AI request state, no addressing, nothing but what the canvas shows */
function guestComment(c) {
  const out = { id: c.id, file: c.file, path: c.path ?? "", text: c.text, author: c.author, createdAt: c.createdAt, resolved: !!c.resolved };
  if (c.guest) out.guest = true;
  if (Array.isArray(c.replies)) out.replies = c.replies.map((r) => ({ id: r.id, author: r.author, text: r.text, createdAt: r.createdAt, ...(r.guest ? { guest: true } : {}) }));
  return out;
}

/** [method, path, least role, handler(ctx, guest, body)] */
export const GUEST_ROUTES = [
  [
    "GET",
    "/api/board",
    "view",
    async (ctx) => {
      const { board, files, missing } = await ctx.store.syncBoard();
      return json(200, { board, files, missing, stamps: await ctx.stamps.stampAll(files) });
    },
  ],
  [
    "GET",
    "/api/comments",
    "view",
    // Comments for AI are the owner's requests to their agents: not shown to guests
    async (ctx) => json(200, { comments: (await readComments(ctx)).filter((c) => !c.forAgent).map(guestComment) }),
  ],
  [
    "POST",
    "/api/comments",
    "comment",
    async (ctx, guest, body) => {
      let b;
      try {
        b = JSON.parse(new TextDecoder().decode(body ?? new Uint8Array(0)) || "{}");
      } catch {
        return deny(400, "bad body");
      }
      if (!guest.name) return deny(403, "name first");
      const text = String(b.text ?? "").trim();
      if (!text || text.length > MAX_TEXT) return deny(400, "text is required (at most 4000 characters)");
      const now = new Date().toISOString();
      const rand = () => Math.random().toString(36).slice(2, 5);
      // The author is the name the guest gave, never a field of the request; a guest comment is never a request for AI
      return ctx.store.exclusive(async () => {
        const list = await readComments(ctx);
        if (b.action === "reply") {
          const c = list.find((x) => x.id === b.id && !x.forAgent);
          if (!c) return deny(404, "Comment not found");
          const r = { id: `r${Date.now().toString(36)}${rand()}`, author: guest.name, text, createdAt: now, guest: true, guestKey: guest.key };
          c.replies = [...(c.replies ?? []), r];
          await writeComments(ctx, list);
          return json(200, { comment: guestComment(c) });
        }
        if (b.action != null) return deny(403, "guests can add comments and replies only");
        const board = await ctx.store.readBoard();
        const file = String(b.file ?? "");
        if (!board.boards[file]) return deny(400, "no such board");
        const p = String(b.path ?? "");
        if (!/^[0-9/]{0,200}$/.test(p)) return deny(400, "bad element path");
        const c = { id: `c${Date.now().toString(36)}${rand()}`, file, path: p, text, author: guest.name, createdAt: now, resolved: false, guest: true, guestKey: guest.key };
        list.push(c);
        await writeComments(ctx, list);
        return json(200, { comment: guestComment(c) });
      });
    },
  ],
];

/** A guest-only edit route: needs the edit link and editing open (not stopped); the body is JSON of at most EDIT_LIMITS.body bytes */
function editRoute(handler) {
  return async (ctx, guest, body) => {
    if (!guest.editing || !guest.edits) return deny(403, "editing is stopped");
    if (!guest.name) return deny(403, "name first");
    if ((body?.length ?? 0) > EDIT_LIMITS.body) return deny(413, "request too large");
    let b;
    try {
      b = JSON.parse(new TextDecoder().decode(body ?? new Uint8Array(0)) || "{}");
    } catch {
      return deny(400, "bad body");
    }
    if (!b || typeof b !== "object" || Array.isArray(b)) return deny(400, "bad body");
    const r = await handler(ctx, guest, b);
    return json(r.status, r.body);
  };
}
/** Guest identity for the ledger: decided by the owner's side (the link and connection), never by the request */
const who = (guest) => ({ key: guest.key, name: guest.name, color: guest.color ?? null });

GUEST_ROUTES.push(
  // The edit state, the guest's undo/redo availability and the project's tokens (colour swatches)
  [
    "GET",
    "/api/guest/state",
    "edit",
    async (ctx, guest) => json(200, { editing: !!guest.editing, ...(guest.edits?.counts(guest.key) ?? { canUndo: false, canRedo: false }), tokens: guest.edits ? await guest.edits.tokens() : { registered: false } }),
  ],
  ["POST", "/api/guest/edit", "edit", editRoute((ctx, guest, b) => guest.edits.edit(who(guest), b))],
  ["POST", "/api/guest/undo", "edit", editRoute((ctx, guest) => guest.edits.step(who(guest), "undo"))],
  ["POST", "/api/guest/redo", "edit", editRoute((ctx, guest) => guest.edits.step(who(guest), "redo"))],
  // What this guest has selected, shown to everyone else as "(name) is editing" (presence only; nothing is written)
  [
    "POST",
    "/api/guest/select",
    "edit",
    editRoute(async (ctx, guest, b) => {
      const file = b.file == null ? null : String(b.file);
      const p = b.path == null ? "" : String(b.path);
      if (file != null && (file.length > 200 || !Object.hasOwn((await ctx.store.readBoard()).boards, file) || !/^(\d{1,4}(\/\d{1,4}){0,63})?$/.test(p))) return { status: 400, body: { error: "bad selection" } };
      guest.select?.(file ? { file, path: p } : null);
      return { status: 200, body: { ok: true } };
    }),
  ],
);

// What a guest is looking at, for following (any role: it writes nothing and shows only where on the canvas they are). Checked by
// cleanViewport against board.json's pages; an empty body clears it
GUEST_ROUTES.push([
  "POST",
  "/api/guest/view",
  "view",
  async (ctx, guest, body) => {
    if (!guest.name || !guest.view) return deny(403, "name first");
    if ((body?.length ?? 0) > 1024) return deny(413, "request too large");
    let b;
    try {
      b = JSON.parse(new TextDecoder().decode(body ?? new Uint8Array(0)) || "null");
    } catch {
      return deny(400, "bad body");
    }
    const clear = b == null || (typeof b === "object" && !Array.isArray(b) && !Object.keys(b).length);
    const v = clear ? null : cleanViewport(b, await guest.pages?.());
    if (!clear && !v) return deny(400, "bad viewport");
    if (!guest.view(v)) return deny(429, "slow down");
    return json(200, { ok: true });
  },
]);

/** "/screens/a b.html?x" → ["screens", "a b.html"], or null for anything with an empty, "." or ".." segment or a dot-name */
export function splitPath(p) {
  let s;
  try {
    s = decodeURIComponent(String(p ?? "").split(/[?#]/)[0]);
  } catch {
    return null;
  }
  if (!s.startsWith("/") || s.includes("\\") || s.includes("\0")) return null;
  const parts = s.slice(1).split("/");
  if (!parts.length || parts.some((x) => !x || x.startsWith("."))) return null;
  return parts;
}

async function sendFile(file, { probe = false } = {}) {
  const ext = path.extname(file).toLowerCase();
  if (!MIME[ext]) return null;
  const st = await fs.stat(file).catch(() => null);
  if (!st?.isFile()) return null;
  if (st.size > MAX_FILE) return deny(413, "file too large");
  if (probe && ext === ".html") return { status: 200, type: MIME[".html"], body: enc.encode(injectProbe(await fs.readFile(file, "utf8"))) };
  return { status: 200, type: MIME[ext], body: new Uint8Array(await fs.readFile(file)) };
}

/**
 * Board documents and what they load: screens/** (HTML with the error probe, as the app serves it), assets/**, and a board's
 * root paths ("/x.css": the file in screens/ when there is one, else in the design folder) except the private root files
 */
async function staticFile(ctx, parts) {
  if (parts[0] === "screens" && parts.length > 1) {
    const p = safeJoin(ctx.store.screensDir, parts.slice(1).join("/"));
    return p ? sendFile(p, { probe: true }) : null;
  }
  if (parts[0] === "assets" && parts.length > 1) {
    const p = safeJoin(ctx.dir, parts.join("/"));
    return p ? sendFile(p) : null;
  }
  if (!path.extname(parts.at(-1))) return null;
  const inScreens = safeJoin(ctx.store.screensDir, parts.join("/"));
  const hit = inScreens && (await sendFile(inScreens, { probe: true }));
  if (hit) return hit;
  if (parts.length === 1 && PRIVATE_ROOT.has(parts[0].toLowerCase())) return null;
  const inDir = safeJoin(ctx.dir, parts.join("/"));
  return inDir ? sendFile(inDir) : null;
}

/** Routes only guests have (edit links): not app routes, so not in inventory.mjs */
export const GUEST_ONLY = (p) => p.startsWith("/api/guest/");

/**
 * One guest request. guest: { role, name, key, color, editing, edits, select, pages, view } decided by the owner's side (the link the guest came by); req: { m, p, body }.
 * Resolves to { status, type, body: Uint8Array }
 */
export async function dispatch(ctx, guest, req) {
  if (req.tooBig) return deny(413, "request too large");
  const m = String(req.m ?? "");
  const p = String(req.p ?? "");
  const pathname = p.split(/[?#]/)[0];
  const route = GUEST_ROUTES.find(([rm, rp]) => rm === m && rp === pathname);
  if (route) {
    if ((ROLE_RANK[guest.role] ?? 0) < ROLE_RANK[route[2]]) return deny(403, "this link cannot do that");
    return route[3](ctx, guest, req.body);
  }
  if (m !== "GET" || pathname.startsWith("/api/")) return deny();
  const parts = splitPath(p);
  if (!parts) return deny();
  return (await staticFile(ctx, parts)) ?? json(404, { error: "not found" });
}

/** Canvas events guests get (others are the owner's: AI runs, selection, errors, updates…). Fields that name local things go */
export function guestEvent(msg) {
  if (!msg || typeof msg !== "object") return null;
  if (msg.type === "file-changed") {
    const { type, file, kind, hash, stamp, via } = msg;
    // via: the stylesheet, image or page that changed under this board, so the guest drops just that one from its cache
    return { type, file, kind, ...(hash ? { hash } : {}), ...(stamp ? { stamp } : {}), ...(typeof via === "string" ? { via } : {}) };
  }
  if (msg.type === "board-changed") return { type: "board-changed", source: null };
  if (msg.type === "comments-changed") return { type: "comments-changed" };
  return null;
}
