// Draws the built site onto Easel's own design canvas (docs/design) as two boards: the page at 1440 and the phone's first screen
// at 390, each a capture of site/dist in Chromium (the hero is a scripted replay, so a capture is what it looks like). The hero is
// held at 6.6 s: the three agents at work, Codex's fork beside the Ticket, you typing your note on the Show ticket bar.
// Section 2 is drawn in place (not as the 320vh scroll track) at 60% of the run.
// Usage: npm run site && node site/boards.mjs   (needs Playwright and ffmpeg). The decisions board (site-decisions.html) is
// written by hand.
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { serve } from "./serve.mjs";

const SITE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(SITE);
const DESIGN = path.join(ROOT, "docs", "design");
const ASSETS = path.join(DESIGN, "assets", "site");
const SCREENS = path.join(DESIGN, "screens");
const TMP = path.join(SITE, ".cache");
const HERO_T = 6.6;

await fs.rm(ASSETS, { recursive: true, force: true });
await fs.mkdir(ASSETS, { recursive: true });
await fs.mkdir(TMP, { recursive: true });
const server = serve(0);
await new Promise((r) => server.on("listening", r));
const url = `http://127.0.0.1:${server.address().port}/`;
const { chromium } = await import("playwright");
const browser = await chromium.launch();

async function capture(w, h, name, full) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: "light" });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => window.__hero?.ready, null, { timeout: 20000 });
  await page.evaluate((t) => { window.__hero.pause(); window.__hero.set(t); }, HERO_T);
  if (full) {
    await page.addStyleTag({ content: ".rec-track{height:auto!important}.rec-sticky{position:static!important;height:auto!important;padding:128px 0}" });
    await page.evaluate(() => document.querySelectorAll("iframe[loading=lazy]").forEach((f) => f.removeAttribute("loading")));
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(800);
    await page.evaluate((t) => { scrollTo(0, 0); window.__rec.fix(0.6); window.__hero.set(t); }, HERO_T);
  }
  await page.waitForTimeout(800);
  const png = path.join(TMP, `${name}.png`);
  await page.screenshot({ path: png, fullPage: full });
  const height = full ? await page.evaluate(() => document.documentElement.scrollHeight) : h;
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", png, "-c:v", "libwebp", "-quality", "84", path.join(ASSETS, `${name}.webp`)]);
  await ctx.close();
  return height;
}
const pageH = await capture(1440, 900, "page-1440", true);
await capture(390, 844, "phone-390", false);
await browser.close();
server.close();

const stamp = new Date().toISOString().slice(0, 10);
const board = (file, title, w, h, img, alt) =>
  fs.writeFile(
    path.join(SCREENS, file),
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${w}">
<meta name="board-size" content="${w}x${h}">
<title>${title}</title>
<!-- Drawn from the built site (site/dist, ${stamp}) by site/boards.mjs; edit the site, not this file. -->
<style>html,body{margin:0;background:#ebeae6}img{display:block;width:${w}px;height:${h}px}</style>
</head>
<body>
<img src="../assets/site/${img}" width="${w}" height="${h}" alt="${alt}">
</body>
</html>
`,
  );
await board("site-page.html", "Site · page 1440", 1440, pageH, "page-1440.webp", `easel.d-t-it.com at 1440 wide, the hero held at ${HERO_T} s and section 2 drawn in place at 60% of the run, captured in Chromium`);
await board("site-phone.html", "Site · phone, first screen", 390, 844, "phone-390.webp", `easel.d-t-it.com on a 390×844 phone, the hero at ${HERO_T} s, captured in Chromium`);
console.log(`Boards: site-page.html 1440×${pageH}, site-phone.html 390×844 · assets/site/ 2 files`);
