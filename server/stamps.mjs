// AI-generated with Claude Code, 2026-11-29
// A board's render stamp: a short hash of the modification time and size of its HTML and of every local file the page loads
// (stylesheets and what they import, scripts, images, fonts, media, embedded boards and what those load). It changes whenever
// the rendered board can change, so the zoomed-out thumbnail is keyed by it on disk and in its URL (cached for a year by the
// browser). Not followed: what scripts fetch at run time, and remote URLs (both rarely change what a board looks like).
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

/** Tags whose attributes load something into the page (an <a href> only links, so it is not one) */
const LOADING_TAG = /<(link|script|img|source|video|audio|track|iframe|frame|object|embed|image|use|feimage|input)\b([^>]*)>/gi;
const LOADING_ATTR = /(?:^|\s)(src|href|srcset|poster|data|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi;
const CSS_IMPORT = /@import\s+(?:"([^"]*)"|'([^']*)')/gi;
/** A board's page loads at most this many local files that count (a runaway page still gets a stamp) */
const MAX_FILES = 400;

const kindOf = (p) => (/\.html?$/i.test(p) ? "html" : /\.css$/i.test(p) ? "css" : "leaf");

/** The local references in an HTML page or a stylesheet, as written */
export function refsIn(text, kind) {
  const out = [];
  const css = (s) => {
    for (const m of s.matchAll(CSS_URL)) out.push(m[1] ?? m[2] ?? m[3]);
    for (const m of s.matchAll(CSS_IMPORT)) out.push(m[1] ?? m[2]);
  };
  if (kind === "css") {
    css(text);
    return out;
  }
  for (const t of text.matchAll(LOADING_TAG)) {
    for (const a of t[2].matchAll(LOADING_ATTR)) {
      const v = a[2] ?? a[3] ?? a[4] ?? "";
      if (a[1].toLowerCase() === "srcset") for (const part of v.split(",")) out.push(part.trim().split(/\s+/)[0]);
      else out.push(v);
    }
  }
  // Inline <style> blocks and style="" attributes (a url() inside a script only adds a needless dependency)
  css(text);
  return out;
}

export function createStamps(dir) {
  const root = path.resolve(dir);
  const screensDir = path.join(root, "screens");
  const parsed = new Map(); // abs → { key, refs: abs[] }
  const depsOf = new Map(); // board file → Set(abs) its last stamp covered

  /** Where the server finds what a page at `fromAbs` asks for with `ref` (the same mapping as the static routes), or null */
  async function resolve(fromAbs, ref) {
    ref = String(ref ?? "").trim();
    if (!ref || ref.startsWith("#") || ref.startsWith("//") || /^[a-z][\w+.-]*:/i.test(ref)) return null;
    let pathname;
    try {
      const base = new URL("http://x/" + path.relative(root, fromAbs).split(path.sep).map(encodeURIComponent).join("/"));
      pathname = decodeURIComponent(new URL(ref, base).pathname);
    } catch {
      return null;
    }
    const inside = (p) => (p === root || p.startsWith(root + path.sep) ? p : null);
    if (pathname.startsWith("/screens/") || pathname.startsWith("/assets/")) return inside(path.join(root, pathname));
    // Other root paths: the server sends them to screens/ when the file is there, else serves them from the design folder
    const inScreens = inside(path.join(screensDir, pathname));
    if (inScreens && (await fs.stat(inScreens).catch(() => null))) return inScreens;
    return inside(path.join(root, pathname));
  }

  async function refsOf(abs, key) {
    const hit = parsed.get(abs);
    if (hit?.key === key) return hit.refs;
    const kind = kindOf(abs);
    let refs = [];
    if (kind !== "leaf") {
      const text = await fs.readFile(abs, "utf8").catch(() => "");
      refs = (await Promise.all(refsIn(text, kind).map((r) => resolve(abs, r)))).filter((p) => p && p !== abs);
    }
    parsed.set(abs, { key, refs });
    return refs;
  }

  /**
   * The stamp of a board (path under screens/), or null when its file is missing. memo: stats shared by several stamps made
   * together (a hundred boards using the same fonts stat them once)
   */
  async function stamp(file, memo = new Map()) {
    const start = path.join(screensDir, file);
    const statOf = (p) => {
      if (!memo.has(p)) memo.set(p, fs.stat(p).then((s) => (s.isFile() ? `${Math.round(s.mtimeMs)}:${s.size}` : "-"), () => "-"));
      return memo.get(p);
    };
    const first = await statOf(start);
    if (first === "-") {
      depsOf.delete(file);
      return null;
    }
    const seen = new Map([[start, first]]);
    let level = [start];
    while (level.length && seen.size < MAX_FILES) {
      const next = [];
      for (const refs of await Promise.all(level.map(async (p) => (kindOf(p) === "leaf" || seen.get(p) === "-" ? [] : refsOf(p, seen.get(p)))))) {
        for (const r of refs) if (!seen.has(r) && seen.size < MAX_FILES) {
          seen.set(r, null);
          next.push(r);
        }
      }
      await Promise.all(next.map(async (p) => seen.set(p, await statOf(p))));
      level = next;
    }
    depsOf.set(file, new Set(seen.keys()));
    const h = createHash("sha1");
    for (const [p, s] of [...seen].sort((a, b) => (a[0] < b[0] ? -1 : 1))) h.update(`${path.relative(root, p)}\0${s}\n`);
    return h.digest("hex").slice(0, 12);
  }

  /** Stamps of many boards at once */
  async function stampAll(files) {
    const memo = new Map();
    const out = {};
    await Promise.all(files.map(async (f) => {
      const s = await stamp(f, memo);
      if (s) out[f] = s;
    }));
    return out;
  }

  /** Boards whose last stamp covered abs (a file they load, directly or through a stylesheet or an embedded board) */
  function users(abs) {
    const out = [];
    for (const [f, set] of depsOf) if (set.has(abs)) out.push(f);
    return out;
  }

  return { stamp, stampAll, users, forget: (file) => depsOf.delete(file) };
}
