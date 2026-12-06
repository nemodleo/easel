// AI-generated with Claude Code, 2026-12-06, reviewed by Hyun Park
// Live share, edit links: what a guest with the edit link may change, checked here before any file is written. Board HTML runs in the
// owner's browser (and every other guest's), so a guest never sends markup or CSS text: only a small set of structured operations
// (text, a style property from an allow-list with a grammar per property, duplicate / delete / move / wrap of elements that are
// already in the file, a board's position, notes), each validated and then carried out by the server's own edit functions (edit.mjs applyEdit).
// Every change is a history step with the guest's name (decided by the owner's side) and a mark that it came from a guest.
//
// Undo is per person: a guest takes back only their own changes, and only while nobody changed the same thing since (element source,
// board position, note, or for structural changes the whole file). The owner can take back all of one guest's changes at once.
import fs from "node:fs/promises";

import { formatBoard } from "../boardFormat.mjs";
import { applyEdit, EditError } from "../edit.mjs";
import { writeAtomic } from "../fsutil.mjs";
import { requestScope } from "../history.mjs";
import { inspect, isElement, nodeAtPath, parseHtml } from "../html.mjs";
import { safeJoin } from "../index.mjs";
import { readTokens } from "../tokens.mjs";

export const EDIT_LIMITS = {
  /** A request body for an edit */
  body: 32 * 1024,
  /** Text of one element */
  text: 5000,
  /** One style value */
  value: 200,
  /** Style properties in one change */
  props: 12,
  /** Sizes pinned around a move (flex/grid siblings) */
  freeze: 16,
  /** A note's text */
  note: 2000,
  /** Canvas coordinates */
  coord: 1e6,
  /** Edits per second per guest, and burst (on top of the connector's request limit) */
  rate: 10,
  burst: 30,
  /** Changes kept per guest for undo */
  keep: 200,
};

/* ---------- What may be written: style properties and their grammar ---------- */

const set = (...w) => new Set(w);
const WIDE = set("inherit", "initial", "unset");
/** Property → value kind (a Set is a keyword list). Exactly what the guest's toolbar and Properties tab write, nothing else */
export const STYLE_PROPS = {
  color: "color",
  background: "color",
  "background-color": "color",
  "border-color": "color",
  "font-family": "font",
  "font-size": "len",
  "font-weight": "weight",
  "font-style": set("normal", "italic", "oblique"),
  "letter-spacing": "spacing",
  "line-height": "lineHeight",
  "text-align": set("left", "right", "center", "justify", "start", "end"),
  "text-decoration-line": "decoration",
  padding: "len4",
  gap: "len2",
  "border-radius": "len4",
  "border-width": "len4",
  "border-style": set("none", "solid", "dashed", "dotted", "double"),
  border: "border",
  "box-shadow": "shadow",
  width: "size",
  height: "size",
  opacity: "opacity",
  position: set("static", "relative", "absolute"),
  left: "len",
  top: "len",
  "margin-left": "margin",
  "margin-right": "margin",
  "margin-top": "margin",
  "margin-bottom": "margin",
  "align-self": set("auto", "flex-start", "center", "flex-end", "stretch", "start", "end"),
};
/** Sizes a move may pin on the parent and siblings (elementDrag.tsx freezeFor) */
const FREEZE_PROPS = new Set(["width", "height"]);

const NUM = /^[+-]?(\d+\.?\d*|\.\d+)$/;
const LEN = /^[+-]?(\d+\.?\d*|\.\d+)(px|em|rem|%|vw|vh|vmin|vmax|ch|ex|pt|lh)$/i;
const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const NAMED = /^[a-z]{3,20}$/i;
const COLOR_FN = /^(rgba?|hsla?)\(([\d.,%\s/+-]{1,80})\)$/i;
const VAR = /^var\((--[A-Za-z0-9_-]{1,60})(?:\s*,\s*(.{1,80}))?\)$/;
const FAMILY = /^("[\p{L}\p{N} _-]{1,60}"|'[\p{L}\p{N} _-]{1,60}'|[\p{L}\p{N}][\p{L}\p{N} _-]{0,59})$/u;
/** Never in a value, whatever the property: statement and rule breaks, markup, escapes, at-rules, comments */
const FORBIDDEN = /[;{}<>\\@`!]|\/\*|url\s*\(|expression\s*\(|image\s*\(|attr\s*\(|javascript:|-moz-binding|behavior/i;

/** Splits at top-level separators (spaces or commas), keeping parentheses together; null when they do not balance */
function split(v, sep) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of v) {
    if (ch === "(") depth++;
    else if (ch === ")" && --depth < 0) return null;
    if (depth === 0 && (sep === "," ? ch === "," : /\s/.test(ch))) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (depth) return null;
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function isVar(t, known, inner) {
  const m = VAR.exec(t);
  if (!m || !known.has(m[1])) return false;
  return m[2] == null || inner(m[2].trim());
}
function isColor(t, known) {
  if (HEX.test(t) || isVar(t, known, (x) => isColor(x, known))) return true;
  if (NAMED.test(t)) return true; // red, transparent, currentColor: a word is never code
  return COLOR_FN.test(t);
}
const isLen = (t, known, words = []) => t === "0" || LEN.test(t) || words.includes(t.toLowerCase()) || isVar(t, known, (x) => isLen(x, known, words));

/** "" (remove the declaration) or the value as it will be written; throws EditError(400) when it is not allowed */
export function checkStyle(prop, value, known = new Set()) {
  prop = String(prop ?? "").toLowerCase();
  const kind = Object.hasOwn(STYLE_PROPS, prop) ? STYLE_PROPS[prop] : null;
  if (!kind) throw new EditError(400, `Guests cannot change ${prop.slice(0, 40) || "that property"}`);
  if (value == null) return "";
  if (typeof value !== "string") throw new EditError(400, "A style value is text");
  const v = value.trim();
  if (!v) return "";
  const bad = () => new EditError(400, `Not a value guests can set for ${prop}`);
  if (v.length > EDIT_LIMITS.value || FORBIDDEN.test(v) || /[\u0000-\u001f\u007f]/.test(v)) throw bad();
  if (kind !== "font" && /["']/.test(v)) throw bad();
  const lower = v.toLowerCase();
  if (WIDE.has(lower)) return v;
  const ok = (() => {
    if (kind instanceof Set) return kind.has(lower);
    const words = split(v, " ");
    if (!words?.length) return false;
    switch (kind) {
      case "color":
        return words.length === 1 && isColor(v, known);
      case "len":
        return words.length === 1 && isLen(v, known);
      case "margin":
        return words.length === 1 && isLen(v, known, ["auto"]);
      case "spacing":
        return words.length === 1 && isLen(v, known, ["normal"]);
      case "lineHeight":
        return words.length === 1 && (NUM.test(v) || isLen(v, known, ["normal"]));
      case "size":
        return words.length === 1 && isLen(v, known, ["auto", "fit-content", "min-content", "max-content"]);
      case "len2":
        return words.length <= 2 && words.every((w) => isLen(w, known, ["normal"]));
      case "len4":
        return words.length <= 4 && words.every((w) => isLen(w, known, ["auto"]));
      case "weight":
        return words.length === 1 && (/^[1-9]00$/.test(v) || ["normal", "bold", "lighter", "bolder"].includes(lower) || isVar(v, known, () => false));
      case "opacity": {
        if (words.length !== 1) return false;
        if (NUM.test(v)) return Number(v) >= 0 && Number(v) <= 1;
        return /%$/.test(v) && NUM.test(v.slice(0, -1)) && Number(v.slice(0, -1)) >= 0 && Number(v.slice(0, -1)) <= 100;
      }
      case "decoration":
        return words.length <= 3 && words.every((w) => ["none", "underline", "overline", "line-through"].includes(w.toLowerCase()));
      case "border":
        return words.length <= 3 && words.every((w) => isLen(w, known, ["thin", "medium", "thick"]) || STYLE_PROPS["border-style"].has(w.toLowerCase()) || isColor(w, known));
      case "shadow": {
        if (lower === "none") return true;
        const layers = split(v, ",");
        return (
          !!layers?.length &&
          layers.length <= 4 &&
          layers.every((l) => {
            const parts = split(l, " ");
            if (!parts || parts.length < 2 || parts.length > 6) return false;
            const lens = parts.filter((p) => isLen(p, known));
            const rest = parts.filter((p) => !isLen(p, known));
            return lens.length >= 2 && lens.length <= 4 && rest.length <= 2 && rest.every((p) => p.toLowerCase() === "inset" || isColor(p, known));
          })
        );
      }
      case "font": {
        if (isVar(v, known, () => false)) return true;
        const fams = split(v, ",");
        return !!fams?.length && fams.length <= 8 && fams.every((f) => FAMILY.test(f));
      }
      default:
        return false;
    }
  })();
  if (!ok) throw bad();
  return v;
}

/** Custom properties a value may name: the project's token slugs and every custom property the board declares */
export async function knownVars(ctx, html) {
  const out = new Set();
  for (const m of String(html ?? "").matchAll(/(--[A-Za-z0-9_-]{1,60})\s*:/g)) out.add(m[1]);
  try {
    const t = await readTokens(ctx.dir);
    if (t.registered) for (const theme of Object.values(t.themes ?? {})) for (const name of Object.keys(theme ?? {})) out.add(`--${slug(name)}`);
  } catch {
    /* no tokens */
  }
  return out;
}
const slug = (name) =>
  String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "token";

/* ---------- Which elements and files ---------- */

/** Elements a guest never edits, duplicates, deletes or moves (code, metadata, embedded documents and raw-text containers) */
const LOCKED = new Set(["html", "head", "body", "script", "style", "link", "meta", "base", "title", "template", "noscript", "iframe", "frame", "frameset", "object", "embed", "applet", "textarea", "xmp", "plaintext", "noembed", "noframes", "portal", "slot"]);
const PATH_RE = /^\d{1,4}(\/\d{1,4}){0,63}$/;
const TAG_RE = /^[a-z][a-z0-9-]{0,40}$/;

const err = (status, message) => new EditError(status, message);

/** A board file the owner's board.json names, inside screens/ */
export async function boardFile(ctx, f) {
  if (typeof f !== "string" || !f || f.length > 200 || !f.endsWith(".html") || f.startsWith("/") || /[\\\0]/.test(f)) throw err(400, "no such board");
  if (f.split("/").some((s) => !s || s === "." || s === ".." || s.startsWith("."))) throw err(400, "no such board");
  const board = await ctx.store.readBoard();
  if (!Object.hasOwn(board.boards, f)) throw err(400, "no such board");
  const p = safeJoin(ctx.store.screensDir, f);
  if (!p) throw err(400, "no such board");
  return { board, p };
}

/** The element is locked, or sits inside a locked one (up to <body>, which itself is never a target) */
function lockedUnder(node) {
  for (let n = node; n && isElement(n); n = n.parentNode) {
    if (n.tagName === "body") return false;
    if (LOCKED.has(n.tagName)) return true;
  }
  return true;
}
/** The element at path, of the tag the guest saw there; never a locked element or one inside one */
function element(html, path, tag) {
  if (typeof path !== "string" || !PATH_RE.test(path)) throw err(400, "bad element path");
  if (typeof tag !== "string" || !TAG_RE.test(tag)) throw err(400, "bad tag");
  const info = inspect(html, path);
  if (!info) throw err(409, "That element is gone. Select it again");
  if (info.tag !== tag) throw err(409, "The board changed. Select the element again");
  if (lockedUnder(info.node)) throw err(403, "Guests cannot change that element");
  return info;
}
const cleanText = (s) => String(s).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");

/* ---------- The ledger: each guest's changes, for their own undo and the owner's "undo all" ---------- */

/**
 * ctx: the app server's context. who(key): { name, color } of a guest still here (names are decided by the owner's side).
 * onEdited({ file, path, name, key }): an element changed (other people who have it selected are told)
 */
export function createGuestEdits(ctx, { onEdited = () => {} } = {}) {
  /** key → { name, color, done: [rec], undone: [rec], tokens, at } */
  const people = new Map();
  let seq = 0;
  const person = (g) => {
    let p = people.get(g.key);
    if (!p) people.set(g.key, (p = { key: g.key, name: g.name, color: g.color ?? null, done: [], undone: [], tokens: EDIT_LIMITS.burst, at: Date.now() }));
    p.name = g.name;
    p.color = g.color ?? p.color;
    return p;
  };
  function admit(p) {
    const now = Date.now();
    p.tokens = Math.min(EDIT_LIMITS.burst, p.tokens + ((now - p.at) / 1000) * EDIT_LIMITS.rate);
    p.at = now;
    if (p.tokens < 1) return false;
    p.tokens -= 1;
    return true;
  }
  /** Writes are serialised with board.json writes (comments, auto-placement) and run outside any request's scope: the step's author
   *  is the guest named here, never the owner's browser whose request opened the relay socket */
  const serial = (fn) => requestScope.run({}, () => ctx.store.exclusive(fn));
  const read = (p) => fs.readFile(p, "utf8").catch(() => null);
  const stepFor = (mark) => {
    const { undo } = ctx.history.entries();
    return undo.at(-1)?.guest?.mark === mark ? undo.at(-1).id : null;
  };
  /** Pushes a step with the guest's name and mark, and returns its id */
  function push(label, changes, g, extra = {}) {
    const mark = `g${++seq}`;
    ctx.history.push(label, changes, { person: g.name, guest: { key: g.key, name: g.name, color: g.color ?? null, mark }, ...extra });
    ctx.broadcast({ type: "history-changed" });
    return stepFor(mark);
  }
  function remember(p, rec) {
    p.done.push(rec);
    if (p.done.length > EDIT_LIMITS.keep) p.done.shift();
    p.undone = [];
  }
  /** Who changed this file (or board.json) after step id: the newest later step's author, for "(name) changed it after you" */
  function changedBy(stepId, filePath) {
    const { undo } = ctx.history.entries();
    const i = undo.findIndex((s) => s.id === stepId);
    const later = (i < 0 ? undo : undo.slice(i + 1)).filter((s) => s.changes.some((c) => c.path === filePath));
    const s = later.at(-1);
    if (!s) return null;
    return s.guest?.name ?? s.person ?? s.by ?? (s.outside ? null : ctx.live?.ownerName?.() || null);
  }

  /* --- applying one change (state transitions, checked against what is there now) --- */

  /** rec kinds: el (one element's source at path), file (a whole board file), board (a board's x/y), note (one note) */
  /** Two notes alike whatever their keys' order */
  const same = (x, y) => JSON.stringify(x, x && Object.keys(x).sort()) === JSON.stringify(y, y && Object.keys(y).sort());
  function check(rec, dir, cur) {
    const want = dir === "undo" ? rec.b : rec.a;
    if (rec.kind === "el") return inspect(cur, rec.path)?.source === want;
    if (rec.kind === "file") return cur === want;
    if (rec.kind === "board") {
      const b = cur.boards[rec.file];
      return !!b && b.x === want.x && b.y === want.y;
    }
    if (rec.kind === "note") return same(cur.notes[rec.note] ?? null, want);
    return false;
  }
  function turn(rec, dir, cur) {
    const to = dir === "undo" ? rec.a : rec.b;
    if (rec.kind === "el") {
      const { range } = inspect(cur, rec.path);
      return cur.slice(0, range.start) + to + cur.slice(range.end);
    }
    if (rec.kind === "file") return to;
    if (rec.kind === "board") {
      cur.boards[rec.file] = { ...cur.boards[rec.file], x: to.x, y: to.y };
      return cur;
    }
    if (to == null) delete cur.notes[rec.note];
    else cur.notes[rec.note] = { ...to };
    return cur;
  }

  /** Undo or redo a set of records (newest first for undo) in one history step. Returns { done: [rec], blocked: [{rec, by}] } */
  async function flip(recs, dir, label, g, mark = {}) {
    const files = new Map(); // abs path → { before, cur }
    let board = null; // { before, cur }
    const done = [];
    const blocked = [];
    for (const rec of recs) {
      const onBoard = rec.kind === "board" || rec.kind === "note";
      let slot;
      if (onBoard) {
        board ??= { before: await read(ctx.store.boardPath), cur: await ctx.store.readBoard() };
        slot = board;
      } else {
        if (!files.has(rec.p)) {
          const t = await read(rec.p);
          files.set(rec.p, { before: t, cur: t });
        }
        slot = files.get(rec.p);
      }
      if (slot.cur == null || !check(rec, dir, slot.cur)) {
        blocked.push({ rec, by: changedBy(rec.stepId, onBoard ? ctx.store.boardPath : rec.p) });
        continue;
      }
      slot.cur = turn(rec, dir, slot.cur);
      done.push(rec);
    }
    const changes = [];
    for (const [p, f] of files) {
      if (f.cur === f.before) continue;
      await writeAtomic(p, f.cur);
      changes.push({ path: p, before: f.before, after: f.cur });
    }
    if (board && done.some((r) => r.kind === "board" || r.kind === "note")) {
      await ctx.store.writeBoard(board.cur);
      changes.push({ path: ctx.store.boardPath, before: board.before, after: formatBoard(board.cur) });
      ctx.broadcast({ type: "board-changed", source: "server:live-undo" });
    }
    if (changes.length) {
      const extra = { ...mark, ...(dir === "undo" ? { undid: done.map((r) => r.stepId).filter(Boolean) } : {}) };
      if (g) push(label, changes, g, extra);
      else {
        ctx.history.push(label, changes, extra);
        ctx.broadcast({ type: "history-changed" });
      }
    }
    for (const r of done) if (r.kind === "el" || r.kind === "file") onEdited({ file: r.file, path: r.path ?? "", name: g?.name ?? ctx.live?.ownerName?.() ?? "", key: g?.key ?? null });
    return { done, blocked };
  }

  /* --- the guest's operations --- */

  async function editScreen(g, b, label, run, { struct = false, extra = {} } = {}) {
    const { p } = await boardFile(ctx, b.file);
    const html = await read(p);
    if (html == null) throw err(404, "no such board");
    const { next, path, a, bb } = await run(html);
    if (next === html) return { changed: false };
    // Element changes keep their element's source before and after (undo needs only that element unchanged); structural ones the file
    const rec = struct ? { kind: "file", a: html, b: next } : { kind: "el", path, a, b: bb };
    await writeAtomic(p, next);
    const stepId = push(`${b.file} ${label}`, [{ path: p, before: html, after: next }], g, extra);
    remember(person(g), { ...rec, id: `e${++seq}`, file: b.file, p, path, stepId, label });
    onEdited({ file: b.file, path, name: g.name, key: g.key });
    return { changed: true };
  }

  const OPS = {
    async text(g, b) {
      if (typeof b.text !== "string" || b.text.length > EDIT_LIMITS.text) throw err(400, `text is required (at most ${EDIT_LIMITS.text} characters)`);
      return editScreen(g, b, "setText", async (html) => {
        const info = element(html, b.path, b.tag);
        const next = applyEdit(html, { op: "setText", path: b.path, text: cleanText(b.text) });
        return { next, path: b.path, a: info.source, bb: inspect(next, b.path)?.source };
      });
    },
    async style(g, b) {
      const props = b.props && typeof b.props === "object" && !Array.isArray(b.props) ? Object.entries(b.props) : [];
      if (!props.length || props.length > EDIT_LIMITS.props) throw err(400, "props is required");
      const one = props.length === 1 ? String(props[0][0]).toLowerCase() : null;
      return editScreen(
        g,
        b,
        "setStyle",
        async (html) => {
          const info = element(html, b.path, b.tag);
          const known = await knownVars(ctx, html);
          const ops = props.map(([prop, value]) => ({ op: "setStyle", path: b.path, prop: String(prop).toLowerCase(), value: checkStyle(prop, value, known) }));
          const next = applyEdit(html, { op: "batch", ops });
          return { next, path: b.path, a: info.source, bb: inspect(next, b.path)?.source };
        },
        { extra: one ? { prop: one } : {} },
      );
    },
    async duplicate(g, b) {
      return editScreen(g, b, "duplicate", async (html) => ({ next: (element(html, b.path, b.tag), applyEdit(html, { op: "duplicate", path: b.path })), path: b.path }), { struct: true });
    },
    async delete(g, b) {
      return editScreen(g, b, "delete", async (html) => ({ next: (element(html, b.path, b.tag), applyEdit(html, { op: "delete", path: b.path })), path: b.path }), { struct: true });
    },
    async move(g, b) {
      const to = b.toParentPath ?? "";
      if (typeof to !== "string" || (to !== "" && !PATH_RE.test(to))) throw err(400, "bad target");
      if (!Number.isInteger(b.index) || b.index < 0 || b.index > 10000) throw err(400, "bad index");
      const freeze = b.freeze ?? [];
      if (!Array.isArray(freeze) || freeze.length > EDIT_LIMITS.freeze) throw err(400, "bad freeze");
      return editScreen(
        g,
        b,
        "move",
        async (html) => {
          element(html, b.path, b.tag);
          const doc = parseHtml(html);
          const parent = nodeAtPath(doc, to);
          if (!parent || (to !== "" && lockedUnder(parent))) throw err(403, "Guests cannot move an element there");
          const known = await knownVars(ctx, html);
          const fz = freeze.map((f) => {
            if (!f || typeof f.path !== "string" || !PATH_RE.test(f.path) || !nodeAtPath(doc, f.path) || lockedUnder(nodeAtPath(doc, f.path))) throw err(400, "bad freeze");
            const props = Object.entries(f.props && typeof f.props === "object" ? f.props : {});
            if (props.length > 2 || props.some(([k]) => !FREEZE_PROPS.has(k))) throw err(400, "bad freeze");
            return { path: f.path, props: Object.fromEntries(props.map(([k, v]) => [k, checkStyle(k, v, known)])) };
          });
          return { next: applyEdit(html, { op: "move", path: b.path, toParentPath: to, index: b.index, freeze: fz }), path: b.path };
        },
        { struct: true },
      );
    },
    /** Wrap consecutive siblings in a flex or grid box: the box is the server's own markup (edit.mjs wrapElements), never the guest's */
    async wrap(g, b) {
      if (!Array.isArray(b.paths) || !b.paths.length || b.paths.length > 50 || !Array.isArray(b.tags) || b.tags.length !== b.paths.length) throw err(400, "paths is required");
      if (!["flex", "grid"].includes(b.display)) throw err(400, "display must be flex or grid");
      return editScreen(
        g,
        { ...b, file: b.file },
        "wrap",
        async (html) => {
          b.paths.forEach((p, i) => element(html, p, b.tags[i]));
          return { next: applyEdit(html, { op: "wrap", paths: b.paths, display: b.display }), path: b.paths[0] };
        },
        { struct: true },
      );
    },
    /** A board's place on the canvas (not its size, name or page) */
    async board(g, b) {
      const { board } = await boardFile(ctx, b.file);
      const x = num(b.x);
      const y = num(b.y);
      const cur = board.boards[b.file];
      if (cur.x === x && cur.y === y) return { changed: false };
      return boardStep(g, "Move board", (bd) => void (bd.boards[b.file] = { ...bd.boards[b.file], x, y }), { kind: "board", file: b.file, a: { x: cur.x, y: cur.y }, b: { x, y } });
    },
    async "note-add"(g, b) {
      if (!["sticky", "title"].includes(b.kind)) throw err(400, "kind must be sticky or title");
      const board = await ctx.store.readBoard();
      if (Object.keys(board.notes).length >= 200) throw err(400, "Notes are limited to 200");
      if (b.page != null && !board.pages.some((pg) => pg.id === b.page)) throw err(400, "no such page");
      const text = typeof b.text === "string" ? cleanText(b.text).slice(0, EDIT_LIMITS.note) : "";
      let id;
      do id = `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      while (Object.hasOwn(board.notes, id));
      const note = { kind: b.kind, x: num(b.x), y: num(b.y), text, ...(b.kind === "title" ? { maxW: 2000 } : { w: 400 }), ...(b.page ? { page: b.page } : {}) };
      const r = await boardStep(g, "Add note", (bd) => void (bd.notes[id] = note), { kind: "note", note: id, a: null, b: note });
      return { ...r, id };
    },
    async "note-update"(g, b) {
      const board = await ctx.store.readBoard();
      if (typeof b.id !== "string" || !/^n[0-9a-z]{1,30}$/.test(b.id) || !Object.hasOwn(board.notes, b.id)) throw err(404, "Note not found");
      const before = board.notes[b.id];
      const patch = {};
      if (b.text !== undefined) {
        if (typeof b.text !== "string" || b.text.length > EDIT_LIMITS.note) throw err(400, "bad text");
        patch.text = cleanText(b.text);
      }
      if (b.x !== undefined) patch.x = num(b.x);
      if (b.y !== undefined) patch.y = num(b.y);
      if (b.w !== undefined) patch.w = Math.max(40, Math.min(4000, num(b.w)));
      if (!Object.keys(patch).length) throw err(400, "nothing to change");
      const after = { ...before, ...patch };
      if (JSON.stringify(after) === JSON.stringify(before)) return { changed: false };
      return boardStep(g, "Edit note", (bd) => void (bd.notes[b.id] = after), { kind: "note", note: b.id, a: before, b: after });
    },
  };
  function num(v) {
    if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > EDIT_LIMITS.coord) throw err(400, "bad coordinate");
    return Math.round(v);
  }
  async function boardStep(g, label, mutate, rec) {
    const before = await read(ctx.store.boardPath);
    const board = await ctx.store.readBoard();
    mutate(board);
    await ctx.store.writeBoard(board);
    // A note as the board list keeps it (reading fills in what writing left out), so undo compares like with like
    if (rec.kind === "note") rec.b = (await ctx.store.readBoard()).notes[rec.note] ?? null;
    const stepId = push(label, [{ path: ctx.store.boardPath, before, after: formatBoard(board) }], g);
    ctx.broadcast({ type: "board-changed", source: "server:live-guest" });
    remember(person(g), { ...rec, id: `e${++seq}`, stepId, label });
    return { changed: true };
  }

  const counts = (p) => ({ canUndo: !!p?.done.length, canRedo: !!p?.undone.length });

  return {
    /** One edit from a guest with an open edit link: body is the parsed JSON. Resolves to { status, body } */
    async edit(g, b) {
      const p = person(g);
      if (!admit(p)) return { status: 429, body: { error: "slow down" } };
      const op = typeof b?.op === "string" && Object.hasOwn(OPS, b.op) ? OPS[b.op] : null;
      if (!op) return { status: 400, body: { error: "Guests cannot do that" } };
      try {
        const r = await serial(() => op(g, b));
        return { status: 200, body: { ok: true, ...r, ...counts(p) } };
      } catch (e) {
        if (e instanceof EditError) return { status: e.status, body: { error: e.message } };
        throw e;
      }
    },
    /** The guest's own last change (dir "undo") or the last one they took back ("redo"); refused when someone changed it since */
    async step(g, dir) {
      const p = person(g);
      if (!admit(p)) return { status: 429, body: { error: "slow down" } };
      return serial(async () => {
        const from = dir === "undo" ? p.done : p.undone;
        const rec = from.at(-1);
        if (!rec) return { status: 409, body: { error: "nothing to " + dir, ...counts(p) } };
        const r = await flip([rec], dir, rec.label, g);
        if (!r.done.length) {
          // Somebody changed it after: this change cannot come back or go, so it leaves the guest's stack
          from.pop();
          return { status: 409, body: { error: "Someone changed it since", blocked: true, by: r.blocked[0]?.by ?? null, ...counts(p) } };
        }
        from.pop();
        (dir === "undo" ? p.undone : p.done).push(rec);
        return { status: 200, body: { ok: true, ...counts(p) } };
      });
    },
    /** The owner's "Undo all" for one guest: every change of theirs still standing, newest first, as one step. { done, blocked } */
    async undoAll(key) {
      const p = people.get(String(key ?? ""));
      if (!p || !p.done.length) return { done: 0, blocked: 0 };
      return requestScope.run(requestScope.getStore() ?? {}, () =>
        ctx.store.exclusive(async () => {
          const recs = [...p.done].reverse();
          const r = await flip(recs, "undo", `Undo ${recs.length} changes by ${p.name}`, null, { undoGuest: p.key });
          p.done = p.done.filter((x) => !r.done.includes(x) && !r.blocked.some((b) => b.rec === x));
          p.undone = [];
          return { done: r.done.length, blocked: r.blocked.length };
        }),
      );
    },
    /** Per guest: their changes still standing (history step ids), for the owner's History grouping */
    groups() {
      const { undo } = ctx.history.entries();
      const live = new Set(undo.map((s) => s.id));
      return [...people.values()]
        .map((p) => ({ key: p.key, name: p.name, color: p.color, steps: p.done.map((r) => r.stepId).filter((id) => id && live.has(id)) }))
        .filter((x) => x.steps.length);
    },
    counts: (key) => counts(people.get(key)),
    /** The project's design tokens, for the guest's swatches, sizes and weights (the same values the board's styles use) */
    async tokens() {
      const t = await readTokens(ctx.dir).catch(() => null);
      if (!t?.registered) return { registered: false };
      const pick = ["version", "active", "themes", "fontSizes", "fontWeights", "radii", "spacing", "fontFamily", "minTarget"];
      return { registered: true, ...Object.fromEntries(pick.filter((k) => k in t).map((k) => [k, t[k]])) };
    },
    /** Everything is forgotten when the room ends */
    clear() {
      people.clear();
    },
  };
}
