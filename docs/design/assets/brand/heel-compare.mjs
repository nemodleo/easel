// AI-generated with Claude Code, 2026-12-05, for Hyun Park's review
// Writes docs/design/screens/brand-heel-compare.html: the mark with six heel heights, everything else as in brand/src/mark.json.
// Nothing in brand/ changes. Run: node docs/design/assets/brand/heel-compare.mjs
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SRC, INK, PAPER, CAP, GLYPHS, markD, wordmarkD } from "../../../../brand/lib.mjs";

const SCREENS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../screens");
const MUTED = "#4a4a45";
const n = (v) => String(Math.round(v * 100) / 100);
const M = SRC.mark, bar = (k) => M.bars.find((b) => b.name === k);
const T = bar("top"), MID = bar("middle"), BOT = bar("bottom");

// the heel's width is the E's stem, measured from the glyph outline (Instrument Sans 600: M62 0V-720H192V0Z)
const E = GLYPHS.glyphs.E.d.match(/^M([\d.]+) 0V-720H([\d.]+)V0Z/);
const STEM = parseFloat(E[2]) - parseFloat(E[1]);
const W = STEM; // the same in every column
const THICK = T.y1 - T.y0; // 98
const upperGap = T.y0 - MID.y1; // 205.5

const COLS = [
  { k: "A", h: 0, label: "h 0 · 뒤꿈치 없음" },
  { k: "B", h: 20, label: "h 20 · 굵기의 1/5" },
  { k: "C", h: 33, label: "h 33 · 굵기의 1/3", pick: true },
  { k: "D", h: 49, label: "h 49 · 굵기의 1/2" },
  { k: "E", h: THICK, label: `h ${THICK} · 굵기와 같음` },
  { k: "F", h: upperGap / 2, label: `h ${n(upperGap / 2)} · 위 틈의 1/2` },
];

/** the mark with heel height h, as path data: scale s px per unit, cap top at (ox, oy) */
function markH(h, ox = 0, oy = 0, s = 1) {
  const P = (pts) => "M" + pts.map(([x, y]) => `${n(ox + x * s)} ${n(oy + (CAP - y) * s)}`).join("L") + "Z";
  const top = h > 0 ? [[T.x0, T.y1], [T.x1, T.y1], [T.x1, T.y0], [W, T.y0], [W, T.y0 - h], [T.x0, T.y0 - h]] : [[T.x0, T.y1], [T.x1, T.y1], [T.x1, T.y0], [T.x0, T.y0]];
  const bot = h > 0 ? [[BOT.x0, BOT.y0], [BOT.x1, BOT.y0], [BOT.x1, BOT.y1], [W, BOT.y1], [W, BOT.y1 + h], [BOT.x0, BOT.y1 + h]] : [[BOT.x0, BOT.y0], [BOT.x1, BOT.y0], [BOT.x1, BOT.y1], [BOT.x0, BOT.y1]];
  return P(top) + P([[MID.x0, MID.y1], [MID.x1, MID.y1], [MID.x1, MID.y0], [MID.x0, MID.y0]]) + P(bot);
}
const sv = (w, h, body, style = "") => `<svg width="${n(w)}" height="${n(h)}" viewBox="0 0 ${n(w)} ${n(h)}"${style ? ` style="${style}"` : ""}>${body}</svg>`;
const mark = (h, cap) => sv(M.box.w * cap / CAP, cap, `<path fill="${INK}" d="${markH(h, 0, 0, cap / CAP)}"/>`);
function wordmark(h, fs) {
  const s = fs / 1000, full = wordmarkD(fs), rest = full.d.slice(markD(0, 0, s).length); // "asel" exactly as in the wordmark
  return sv(full.width, full.height, `<path fill="${INK}" d="${markH(h, 0, 0, s)}${rest}"/>`);
}
// fitted tiles: the current fit with the heel height rounded to whole pixels (cap height in pixels: top of top bar to bottom of bottom bar)
function fitted(S, h) {
  const f = SRC.fit[S], [t, m, b] = f.bars, capPx = b[1] + b[3] - t[1], hp = Math.round((h / CAP) * capPx), wp = f.heels[0][2];
  const cells = [t, m, b].map(([x, y, w, hh]) => [x, y, w, hh]);
  if (hp > 0) cells.push([t[0], t[1] + t[3], wp, hp], [b[0], b[1] - hp, wp, hp]);
  const d = cells.map(([x, y, w, hh]) => `M${x} ${y}h${w}v${hh}h${-w}z`).join("");
  return { el: sv(S, S, `<rect width="${S}" height="${S}" rx="${n(S * SRC.tile.radius)}" fill="${INK}"/><path fill="${PAPER}" d="${d}"/>`, "shape-rendering:crispEdges"), hp };
}

const X0 = 120, COLW = 1680 / 6;
const ROWS = { head: 236, big: 330, m64: 620, wm: 730, tile: 836 };
const cell = (i, top, inner, align = "flex-end", height) => `<div style="position:absolute;left:${n(X0 + i * COLW)}px;top:${top}px;width:${n(COLW - 40)}px;${height ? `height:${height}px;` : ""}display:flex;flex-direction:column;justify-content:${align}">${inner}</div>`;
let body = "";
COLS.forEach((c, i) => {
  body += cell(i, ROWS.head, `<div style="display:flex;align-items:baseline;gap:12px"><b style="font-size:40px;line-height:1">${c.k}</b>${c.pick ? `<span class="cap" style="font-size:16px">선택</span>` : ""}</div><div class="cap mono" style="font-size:18px;margin-top:10px">${c.label}</div>`, "flex-start");
  body += cell(i, ROWS.big, mark(c.h, 240), "flex-end", 240);
  body += cell(i, ROWS.m64, mark(c.h, 64), "flex-end", 64);
  body += cell(i, ROWS.wm, wordmark(c.h, 64), "flex-end", 48);
  const t32 = fitted(32, c.h), t16 = fitted(16, c.h);
  body += cell(i, ROWS.tile, `<div style="display:flex;gap:24px;align-items:flex-end;height:32px">${t32.el}${t16.el}</div><div class="cap mono" style="font-size:18px;margin-top:14px">32: ${t32.hp}px · 16: ${t16.hp}px</div>`, "flex-start");
});

const CSS = `html,body{margin:0;width:1920px;height:1080px;overflow:hidden}
body{background:${PAPER};color:${INK};font-family:-apple-system,"Apple SD Gothic Neo",Pretendard,sans-serif;-webkit-font-smoothing:antialiased}
.b{position:relative;width:1920px;height:1080px;box-sizing:border-box;padding:96px 120px}
.no{position:absolute;left:120px;top:72px;font:600 20px/1 ui-monospace,"SF Mono",Menlo,monospace;color:${MUTED}}
h1{margin:0;font-size:56px;line-height:1.15;font-weight:700;letter-spacing:-0.02em}
.cap{font-size:22px;line-height:1.4;color:${MUTED}}
.mono{font-family:ui-monospace,"SF Mono",Menlo,monospace}
svg{display:block}`;
writeFileSync(path.join(SCREENS, "brand-heel-compare.html"), `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="board-size" content="1920x1080">
<title>Brand · Heel height</title>
<!-- Generated by docs/design/assets/brand/heel-compare.mjs from brand/src (not changed). Heel width ${W} = the E's stem in Instrument Sans 600 (SIL OFL 1.1). -->
<style>${CSS}</style>
</head>
<body>
<div class="b"><h1>뒤꿈치 높이</h1><p class="cap" style="margin:12px 0 0">나머지는 같다. 높이만 다르다.</p>
${body}</div>
</body>
</html>
`);
console.log(`stem ${STEM}, heel width ${W}`);
for (const c of COLS) console.log(c.k, n(c.h), "32:", fitted(32, c.h).hp, "16:", fitted(16, c.h).hp);
