// AI-generated with Claude Code, 2026-12-05, for Hyun Park's review
// Easel brand geometry and SVG builders. Everything is drawn from brand/src/mark.json (the mark, pixel fits, colours,
// rules) and brand/src/glyphs.json (Instrument Sans 600 outlines, SIL OFL 1.1). No fonts are used at render time.
import { readFileSync } from "node:fs";

export const SRC = JSON.parse(readFileSync(new URL("./src/mark.json", import.meta.url), "utf8"));
export const GLYPHS = JSON.parse(readFileSync(new URL("./src/glyphs.json", import.meta.url), "utf8"));
export const INK = SRC.colours.ink, PAPER = SRC.colours.paper;
export const CAP = 720;
const M = SRC.mark;
const bar = (n) => M.bars.find((b) => b.name === n);
const heel = (n) => M.heels.find((h) => h.on === n);

const n = (v) => { const r = Math.round(v * 100) / 100; return Object.is(r, -0) ? "0" : String(r); };

/** the mark as three closed polygons, font units, y up: top bar with its heel, the middle bar, bottom bar with its heel */
export function markPolys() {
  const t = bar("top"), m = bar("middle"), b = bar("bottom"), th = heel("top"), bh = heel("bottom");
  return [
    [[t.x0, t.y1], [t.x1, t.y1], [t.x1, t.y0], [th.x1, t.y0], [th.x1, th.y0], [t.x0, th.y0]],
    [[m.x0, m.y1], [m.x1, m.y1], [m.x1, m.y0], [m.x0, m.y0]],
    [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [bh.x1, b.y1], [bh.x1, bh.y1], [b.x0, bh.y1]],
  ];
}
/** area centroid x of the mark (font units): used to centre it optically in a tile */
export function centroidX() {
  let A = 0, X = 0;
  for (const p of markPolys()) {
    let a = 0, x = 0; // per polygon, then by absolute area: the three outlines do not share a winding direction
    for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length], c = x0 * y1 - x1 * y0; a += c; x += (x0 + x1) * c; }
    A += Math.abs(a) / 2; X += Math.abs(a) / 2 * (x / (3 * a));
  }
  return X / A;
}
/** path data for the mark: scale s px per unit, cap top at (ox, oy), y down */
export function markD(ox = 0, oy = 0, s = 1) {
  return markPolys().map((p) => "M" + p.map(([x, y]) => `${n(ox + x * s)} ${n(oy + (CAP - y) * s)}`).join("L") + "Z").join("");
}

// ---------------------------------------------------------------- glyph outlines: translate/scale absolute M L H V Q Z path data
function moveD(d, dx, dy, s) {
  const tok = d.match(/[MLHVQZ]|-?\d*\.?\d+(?:e-?\d+)?/g); let out = "", cmd = "", i = 0, args = [];
  const flush = () => {
    if (!cmd) return;
    if (cmd === "H") out += "H" + args.map((v) => n(dx + v * s)).join(" ");
    else if (cmd === "V") out += "V" + args.map((v) => n(dy + v * s)).join(" ");
    else if (cmd === "Z") out += "Z";
    else out += cmd + args.map((v, k) => n(k % 2 ? dy + v * s : dx + v * s)).join(" ");
    args = [];
  };
  for (; i < tok.length; i++) { const t = tok[i]; if (/[MLHVQZ]/.test(t)) { flush(); cmd = t; } else args.push(parseFloat(t)); }
  flush(); return out;
}
/** text in Instrument Sans 600 as one path; returns { d, width } in px for a font size fs, baseline at (x, y) */
export function textD(str, fs, x = 0, y = 0, tracking = 0) {
  const s = fs / 1000; let pen = 0, d = "";
  for (let i = 0; i < str.length; i++) {
    const ch = str[i], g = GLYPHS.glyphs[ch]; if (!g) throw new Error(`no glyph for ${ch}`);
    if (g.d) d += moveD(g.d, x + pen * s, y, s);
    pen += g.adv + (GLYPHS.kern[ch + (str[i + 1] ?? "")] ?? 0) + (i < str.length - 1 ? tracking : 0);
  }
  return { d, width: pen * s };
}

// ---------------------------------------------------------------- wordmark: the mark as the E of "Easel"
/** returns { d, width, height } for a font size fs; the box is the ink: x from the mark's left edge, y from cap top to 10 below baseline */
export function wordmarkD(fs, x = 0, y = 0) {
  const s = fs / 1000, W = SRC.wordmark; let d = markD(x, y, s);
  const kern = (a, b) => (GLYPHS.kern[a + b] ?? 0) + (W.kernAdjust[a + b] ?? 0);
  let pen = M.box.w + W.markToA - GLYPHS.glyphs.a.lsb; const str = "asel";
  for (let i = 0; i < str.length; i++) {
    const g = GLYPHS.glyphs[str[i]]; d += moveD(g.d, x + pen * s, y + CAP * s, s); pen += g.adv + kern(str[i], str[i + 1] ?? "");
  }
  const l = GLYPHS.glyphs.l; const width = (pen - l.adv + l.lsb + 126) * s; // the l's stem is 126 wide: end on its right edge
  return { d, width, height: (CAP + 10) * s };
}
/** the regular word "Easel" (with the typeface's own E), for the lockup */
export function wordD(fs, x = 0, yBaseline = 0) { return textD("Easel", fs, x - GLYPHS.glyphs.E.lsb * fs / 1000, yBaseline); }

// ---------------------------------------------------------------- tiles
export const FIT_SIZES = Object.keys(SRC.fit).map(Number);
const tileFill = (dark) => (dark ? PAPER : INK), markFill = (dark) => (dark ? INK : PAPER);
/** a pixel-fitted tile, S px, as svg elements in a S x S box at (x, y) */
export function tileFitEls(S, dark = false, x = 0, y = 0) {
  const f = SRC.fit[S]; if (!f) throw new Error(`no fit for ${S}`);
  const r = n(S * SRC.tile.radius);
  const cells = [...f.bars, ...f.heels].map(([cx, cy, w, h]) => `M${x + cx} ${y + cy}h${w}v${h}h${-w}z`).join("");
  return `<rect x="${x}" y="${y}" width="${S}" height="${S}" rx="${r}" fill="${tileFill(dark)}"/><path fill="${markFill(dark)}" shape-rendering="crispEdges" d="${cells}"/>`;
}
/** the display tile (48 px and up), vector, T px; square: full-bleed square (iOS / maskable), else rounded */
export function tileDisplayEls(T, dark = false, x = 0, y = 0, { square = false, cap = SRC.tile.cap } = {}) {
  const s = (T * cap) / CAP, ox = x + T / 2 - centroidX() * s, oy = y + (T - T * cap) / 2;
  const bg = square ? `<rect x="${x}" y="${y}" width="${T}" height="${T}" fill="${tileFill(dark)}"/>` : `<rect x="${x}" y="${y}" width="${T}" height="${T}" rx="${n(T * SRC.tile.radius)}" fill="${tileFill(dark)}"/>`;
  return bg + `<path fill="${markFill(dark)}" d="${markD(ox, oy, s)}"/>`;
}
export const tileEls = (T, dark, x = 0, y = 0) => (SRC.fit[T] ? tileFitEls(T, dark, x, y) : tileDisplayEls(T, dark, x, y));

// ---------------------------------------------------------------- lockup: tile + regular wordmark, font size fs
export function lockupEls(fs, dark = false, x = 0, y = 0) {
  const L = SRC.lockup, T = (L.tile * fs) / 1000, gap = (L.gap * fs) / 1000, capPx = (CAP * fs) / 1000;
  const baseline = y + T / 2 + capPx / 2; const w = wordD(fs, x + T + gap, baseline);
  const ink = dark ? PAPER : INK;
  return { els: tileEls(T, dark, x, y) + `<path fill="${ink}" d="${w.d}"/>`, width: T + gap + w.width - (GLYPHS.glyphs.l.adv - GLYPHS.glyphs.l.lsb - 126) * fs / 1000, height: T };
}

export const svg = (w, h, body, extra = "") => `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}" height="${n(h)}" viewBox="0 0 ${n(w)} ${n(h)}"${extra}>${body}</svg>`;

/** WCAG contrast ratio */
export function contrast(a, b) {
  const L = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05);
}
