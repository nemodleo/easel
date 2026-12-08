// AI-generated with Claude Code, 2026-12-08, reviewed by Hyun Park
// The dashboard's canvases as frames (docs/design/screens/cloud-board-feel-*.html). The page arrives as rows, which is what a tab without
// script or without link keys keeps. When this tab holds a view link for at least one listed canvas (Easel opened it with #k=, dash.js
// kept the links in sessionStorage), the rows become frames on the paper: name above, the canvas's board layout inside, status below.
// The layout comes from the manifest, read as ciphertext from /dashboard/canvases/<id>/sealed and opened here with the link's key
// (./proto.js, the same module Easel and the link page use); the key never leaves this tab. Waiting guest comments open with the same
// key and mark the board they are on. k.js hides the list until this has run, so the buttons never move under the cursor; a canvas
// whose layout cannot be opened gets one sentence in its frame's place and the others still draw.
// Everything from a manifest is owner-authored data: drawn with DOM/SVG built by API, text only through textContent.
import { commentAad, deriveCloud, fileAad, openJson, parseCloudFragment, unb64u } from "./proto.js";
import { FRAME_H, FRAME_W, fitLayout } from "./layout.js";

const LINKS = "easel-cloud:links";
const CACHE = "easel-cloud:layout:v1:";
const NS = "http://www.w3.org/2000/svg";
const LINK_RE = /^https?:\/\/[^#\s]+#c\.[A-Za-z0-9_.-]+$/;
const PARALLEL = 3;

const root = document.documentElement;
const reveal = () => root.classList.remove("k");
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
/** "%s" / "%n" / "%b" / "%r" in a template from the page, filled with plain text */
const fill = (tpl, vals) => Object.entries(vals).reduce((s, [k, v]) => s.split(k).join(String(v)), String(tpl ?? ""));

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function readLinks() {
  try {
    const v = JSON.parse(sessionStorage.getItem(LINKS) || "null");
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/** This tab's view link for canvas id: { href, secret } when it is a cloud link for exactly that canvas */
function linkFor(links, id) {
  if (!own(links, id)) return null;
  const href = links[id];
  if (typeof href !== "string" || !LINK_RE.test(href)) return null;
  const f = parseCloudFragment(href.slice(href.indexOf("#")));
  return f && f.id === id ? { href, secret: f.secret } : null;
}

/** One sentence where the frame would be (no layout to show) */
function none(text, extra = "") {
  const d = el("div", `cv-fr none${extra}`);
  d.append(el("p", "t13 mut", text));
  return d;
}

/** A row becomes a frame cell in place (its buttons and forms move, so CSRF fields and listeners stay). Returns a job when it can draw */
function cell(li, key, T) {
  const id = li.dataset.id ?? "";
  const v = li.dataset.v ?? "";
  const down = li.classList.contains("down");
  const name = li.querySelector(".nm");
  const meta = li.querySelector(".c-nm > p");
  const l1 = li.querySelector(".l1");
  const l2 = li.querySelector(".l2");
  const acts = li.querySelector(".c-ac");
  if (!name || !l1 || !l2) throw new Error("unexpected row");
  const title = name.textContent ?? "";
  name.className = "cv-nm";
  name.title = title;
  const st = el("div", "cv-st");
  st.append(l1);
  if (meta) st.append(meta);
  st.append(l2);
  if (acts) {
    acts.className = "acts";
    st.append(acts);
  }
  let fr;
  if (!v) fr = none(T.none);
  else if (!key) fr = none(T.other);
  else if (down) {
    // A canvas that is down has no link to open: the layout only, behind a 1 px line
    fr = el("div", "cv-fr");
    fr.setAttribute("role", "img");
    fr.setAttribute("aria-label", title);
  } else {
    const a = el("a", "cv-fr");
    a.href = key.href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.setAttribute("aria-label", fill(T.open, { "%s": title }));
    fr = a;
  }
  li.className = down ? "cv down" : "cv";
  li.replaceChildren(name, fr, st);
  return v && key ? { li, fr, key, id, v, n: li.dataset.n ?? "0", down, l2 } : null;
}

/** The rows → frames, when this tab has a key for at least one uploaded canvas. null: the rows stay */
function upgrade(list, links) {
  const rows = [...list.children].filter((li) => li.matches("li.row[data-id]"));
  const keys = rows.map((li) => linkFor(links, li.dataset.id ?? ""));
  if (!rows.some((li, i) => keys[i] && li.dataset.v)) return null;
  const T = JSON.parse(list.dataset.t || "{}");
  list.className = "cvs";
  const jobs = [];
  rows.forEach((li, i) => {
    const j = cell(li, keys[i], T);
    if (j) jobs.push(j);
  });
  const fn = document.querySelector(".list-sec .fn[data-frames]");
  if (fn) fn.textContent = fn.getAttribute("data-frames");
  return { T, jobs };
}

/** The layout of one canvas: this tab's cache (per canvas, copy and waiting comments), else fetched and opened here */
async function load(j) {
  const ck = `${CACHE}${j.id}:${j.v}:${j.n}`;
  try {
    const c = JSON.parse(sessionStorage.getItem(ck) || "null");
    if (c && c.fit && Array.isArray(c.fit.boards)) return c;
  } catch {}
  if (!globalThis.crypto?.subtle) throw new Error("no Web Crypto here");
  const r = await fetch(`/dashboard/canvases/${encodeURIComponent(j.id)}/sealed`, { credentials: "same-origin", headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`sealed ${r.status}`);
  const body = await r.json();
  if (typeof body?.ct !== "string" || typeof body.version !== "string" || !Number.isInteger(body.n)) throw new Error("unexpected answer");
  const key = await deriveCloud(j.key.secret, j.id);
  const manifest = await openJson(key, fileAad(j.id, body.version, body.n), unb64u(body.ct));
  const board = manifest?.board;
  const fit = fitLayout(board);
  if (!fit) throw new Error("no layout");
  // Waiting guest comments: the board each is on (a reply is on its parent's board, from the copy's comments)
  const boards = board.boards;
  const parents = Array.isArray(manifest.comments) ? manifest.comments : [];
  const hot = new Set();
  for (const c of Array.isArray(body.comments) ? body.comments.slice(0, 500) : []) {
    try {
      const g = await openJson(key, commentAad(j.id), unb64u(c.ct));
      let f = typeof g?.file === "string" ? g.file : "";
      if (!f && typeof g?.replyTo === "string") {
        const p = parents.find((x) => x && x.id === g.replyTo);
        f = typeof p?.file === "string" ? p.file : "";
      }
      if (f && own(boards, f)) hot.add(f);
    } catch {
      /* sealed with an older key: not for this link */
    }
  }
  for (const b of fit.boards) if (hot.has(b.file)) b.cm = 1;
  const first = [...hot][0];
  const t0 = first ? boards[first]?.title : "";
  const out = { fit, hotN: hot.size, hotTitle: first ? (typeof t0 === "string" && t0.trim() ? t0.trim().slice(0, 200) : first.replace(/\.html?$/i, "").split("/").pop()) : "" };
  try {
    sessionStorage.setItem(ck, JSON.stringify(out));
  } catch {
    /* full: draw without caching */
  }
  return out;
}

function rect(cls, r) {
  const e = document.createElementNS(NS, "rect");
  e.setAttribute("class", cls);
  for (const k of ["x", "y", "width", "height"]) e.setAttribute(k, String(r[k === "width" ? "w" : k === "height" ? "h" : k]));
  return e;
}

function draw(j, data, T) {
  const { fit } = data;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${FRAME_W} ${FRAME_H}`);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const l of fit.labels) svg.append(rect("tn", l));
  for (const b of fit.boards) {
    const r = rect(b.cm ? "b cm" : "b", b);
    const t = document.createElementNS(NS, "title");
    t.textContent = String(b.title ?? "");
    r.append(t);
    svg.append(r);
  }
  const alt = fill(T.alt?.[fit.total === 1 ? 0 : fit.rows === 1 ? 1 : 2], { "%b": fit.total, "%r": fit.rows });
  if (j.down) {
    j.fr.setAttribute("aria-label", alt);
    j.fr.replaceChildren(svg);
  } else {
    const d = el("span", "sr", alt);
    d.id = `fr-${j.id}`;
    j.fr.setAttribute("aria-describedby", d.id);
    j.fr.replaceChildren(svg, d);
  }
  // "2 new" now says which board: the one title, or how many boards
  const tail = j.l2.querySelector(".new + .t13");
  if (tail && data.hotN > 0) tail.textContent = data.hotN === 1 ? fill(T.onBoard, { "%s": data.hotTitle }) : fill(T.onBoards, { "%n": data.hotN });
}

function fail(j, T) {
  j.fr.replaceWith(none(T.failed, " fail"));
}

async function run() {
  const list = document.querySelector("ul.list[data-t]");
  const links = readLinks();
  let up = null;
  try {
    if (list && links) up = upgrade(list, links);
  } finally {
    reveal();
  }
  if (!up) return;
  const queue = up.jobs.slice();
  const worker = async () => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      try {
        draw(j, await load(j), up.T);
      } catch {
        fail(j, up.T);
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

run().catch(() => reveal());
