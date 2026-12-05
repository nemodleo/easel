// AI-generated with Claude Code, 2026-12-05, for Hyun Park's review
// Regenerates every file in brand/ from brand/src (mark.json + glyphs.json). Run: node brand/build.mjs
// SVGs need nothing; PNGs are drawn by Chromium through Playwright (an optional dependency of this repo).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { SRC, INK, PAPER, CAP, markD, wordmarkD, textD, tileFitEls, tileDisplayEls, lockupEls, svg, FIT_SIZES, contrast } from "./lib.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PNG = path.join(DIR, "png");
mkdirSync(PNG, { recursive: true });
const out = (name, body) => { writeFileSync(path.join(DIR, name), body + "\n"); files.push(name); };
const files = [];

// mark: the display drawing, 516 x 720 units, ink and paper
const MW = SRC.mark.box.w;
for (const [suffix, fill] of [["", INK], ["-dark", PAPER]]) out(`mark${suffix}.svg`, svg(MW, CAP, `<path fill="${fill}" d="${markD()}"/>`));
// pixel-fitted tiles for small places
for (const S of FIT_SIZES.filter((s) => s <= 32)) for (const [suffix, dark] of [["", false], ["-dark", true]]) out(`mark-small-${S}${suffix}.svg`, svg(S, S, tileFitEls(S, dark)));
// display tile, 512 units (scales without hinting; use the fitted files below 48 px)
for (const [suffix, dark] of [["", false], ["-dark", true]]) out(`tile${suffix}.svg`, svg(512, 512, tileDisplayEls(512, dark)));
// wordmark at 1000 units per em (cap 720)
const wm = wordmarkD(1000);
for (const [suffix, fill] of [["", INK], ["-dark", PAPER]]) out(`wordmark${suffix}.svg`, svg(wm.width, wm.height, `<path fill="${fill}" d="${wm.d}"/>`));
// lockup: display tile + regular wordmark (font size 100 units), and the fitted one for a 20 px header
for (const [suffix, dark] of [["", false], ["-dark", true]]) {
  const l = lockupEls(100, dark); out(`lockup${suffix}.svg`, svg(l.width, l.height, l.els));
  const s = lockupEls(20, dark); out(`lockup-20${suffix}.svg`, svg(Math.ceil(s.width), 20, s.els));
}
// favicon.svg: the 16 px fit, ink tile on light, paper tile on dark (follows prefers-color-scheme, as the old one did).
// The same file is copied to the places that serve it: the site (site/favicon.svg) and the app (app/public, served at /_app/).
{
  const f = SRC.fit[16], r = 16 * SRC.tile.radius;
  const cells = [...f.bars, ...f.heels].map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join("");
  out("favicon.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><style>.t{fill:${INK}}.m{fill:${PAPER}}@media (prefers-color-scheme:dark){.t{fill:${PAPER}}.m{fill:${INK}}}</style><rect class="t" width="16" height="16" rx="${r}"/><path class="m" shape-rendering="crispEdges" d="${cells}"/></svg>`);
  const fav = readFileSync(path.join(DIR, "favicon.svg"));
  mkdirSync(path.join(DIR, "..", "app", "public"), { recursive: true });
  for (const to of ["site/favicon.svg", "app/public/favicon.svg"]) { writeFileSync(path.join(DIR, "..", to), fav); files.push(`../${to}`); }
}

// ---------------------------------------------------------------- PNGs
function card(W, H) {
  const fs = Math.round(W * 0.235), w = wordmarkD(fs);
  const x = (W - w.width) / 2, y = H * 0.44 - w.height / 2;
  const tag = textD("An HTML design canvas for AI agents", Math.round(W * 0.027));
  const ty = y + w.height + H * 0.13;
  return svg(W, H, `<rect width="${W}" height="${H}" fill="${PAPER}"/><path fill="${INK}" d="${wordmarkD(fs, x, y).d}"/><path fill="${INK}" d="${textD("An HTML design canvas for AI agents", Math.round(W * 0.027), (W - tag.width) / 2, ty).d}"/>`);
}
const pngs = [
  ["favicon-16.png", 16, svg(16, 16, tileFitEls(16)), true],
  ["favicon-32.png", 32, svg(32, 32, tileFitEls(32)), true],
  ["favicon-48.png", 48, svg(48, 48, tileFitEls(48)), true],
  ["apple-touch-icon.png", 180, svg(180, 180, tileDisplayEls(180, false, 0, 0, { square: true })), false],
  ["icon-192.png", 192, svg(192, 192, tileDisplayEls(192)), true],
  ["icon-512.png", 512, svg(512, 512, tileDisplayEls(512)), true],
  ["icon-maskable-512.png", 512, svg(512, 512, tileDisplayEls(512, false, 0, 0, { square: true })), false],
  ["avatar-400.png", 400, svg(400, 400, tileDisplayEls(400, false, 0, 0, { square: true })), false],
  ["social-card.png", [1200, 630], card(1200, 630), false],
  ["github-social-preview.png", [1280, 640], card(1280, 640), false],
];
let pw = null;
try { pw = await import("playwright"); } catch { console.log("Playwright not installed: SVGs written, PNGs skipped"); }
if (pw) {
  const browser = await pw.chromium.launch(); const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [name, size, markup, transparent] of pngs) {
    const [W, H] = Array.isArray(size) ? size : [size, size];
    await page.setViewportSize({ width: W, height: H });
    await page.setContent(`<html><body style="margin:0;background:transparent">${markup}</body></html>`);
    await page.screenshot({ path: path.join(PNG, name), clip: { x: 0, y: 0, width: W, height: H }, omitBackground: transparent });
    files.push(`png/${name}`);
  }
  await browser.close();
}
console.log(files.length, "files");
console.log(`contrast ink/paper ${contrast(INK, PAPER).toFixed(2)}:1`);
