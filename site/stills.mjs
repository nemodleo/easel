// Remakes the pictures of the hero that are not the live scene: site/media/hero-light.webp and hero-dark.webp (the stage as a
// still, shown with JS off), the reduced-motion still of the built page. The social card is brand/png/social-card.png.
// Usage: npm run site && node site/stills.mjs && npm run site   (needs Playwright and ffmpeg)
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { serve } from "./serve.mjs";

const SITE = path.dirname(fileURLToPath(import.meta.url));
const MEDIA = path.join(SITE, "media");
const TMP = path.join(SITE, ".cache");
await fs.mkdir(TMP, { recursive: true });
const server = serve(0);
await new Promise((r) => server.on("listening", r));
const url = `http://127.0.0.1:${server.address().port}/`;
const { chromium } = await import("playwright");
const browser = await chromium.launch();

async function open(w, h, scheme, scale = 1) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: "reduce", deviceScaleFactor: scale });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => window.__hero?.ready, null, { timeout: 20000 });
  await page.waitForTimeout(600); // the stage fades in
  return { ctx, page };
}

const size = {};
for (const scheme of ["light", "dark"]) {
  const { ctx, page } = await open(1440, 900, scheme);
  const png = path.join(TMP, `hero-${scheme}.png`);
  await page.locator("#stage").screenshot({ path: png });
  const box = await page.locator("#stage").boundingBox();
  size[scheme] = [Math.round(box.width), Math.round(box.height)];
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", png, "-c:v", "libwebp", "-quality", "82", path.join(MEDIA, `hero-${scheme}.webp`)]);
  await ctx.close();
}

await browser.close();
server.close();
await fs.writeFile(path.join(SITE, "stills.json"), JSON.stringify({ hero: size.light, made: new Date().toISOString().slice(0, 10) }) + "\n");
console.log(`media/hero-light.webp, hero-dark.webp (${size.light.join("×")})`);
