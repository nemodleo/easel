// AI-generated with Claude Code, 2026-11-29
// Zoomed-out thumbnails follow what the board really shows: after the file changed while the canvas was closed, after a reload,
// and when a stylesheet the board loads changed (open or closed). The browser keeps thumbnails for a year, so the URL has to change
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";

import { openBoard, startEnv, wait } from "./helpers.mjs";

let env;
const COLORS = { red: [220, 0, 0], blue: [0, 0, 220], green: [0, 170, 0], yellow: [230, 230, 0], purple: [150, 0, 150] };
const page = (body, css) => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="../assets/${css}"></head><body${body}><p>board</p></body></html>`;
const sheet = (c) => `body { margin: 0; background: rgb(${COLORS[c].join(",")}); }\n`;
const BOARDS = ["t1a.html", "t1b.html", "t2.html", "t3.html", "t4.html", "t5.html"];

before(async () => {
  env = await startEnv();
  await fs.mkdir(path.join(env.dir, "assets"), { recursive: true });
  await env.write("assets/shared.css", sheet("red"));
  for (const c of ["t2", "t3", "t4", "t5"]) await env.write(`assets/${c}.css`, sheet("red"));
  await env.write("screens/t1a.html", page("", "shared.css"));
  await env.write("screens/t1b.html", page("", "shared.css"));
  for (const c of ["t2", "t3", "t4", "t5"]) await env.write(`screens/${c}.html`, page("", `${c}.css`));
  const b = JSON.parse(await env.read("board.json"));
  // A board far away makes the fitted view small enough that every board is a thumbnail
  b.boards["f-3.html"].x = 14000;
  BOARDS.forEach((f, i) => {
    b.boards[f] = { x: i * 470, y: 1100, w: 390, h: 844, title: f };
    b.order.push(f);
  });
  await env.write("board.json", JSON.stringify(b, null, 1));
  await wait(500);
});
after(async () => env?.close());

/** The colour in the middle of a board's thumbnail, or null while it has none */
const thumbColor = (f) =>
  env.page.evaluate((f) => {
    const img = document.querySelector(`.board[data-file="${f}"] img.board-thumb`);
    if (!img || !img.complete || !img.naturalWidth) return null;
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    return [...g.getImageData(c.width >> 1, c.height >> 1, 1, 1).data.slice(0, 3)];
  }, f);

const near = (got, want) => !!got && got.every((v, i) => Math.abs(v - COLORS[want][i]) < 40);

async function expectThumb(f, want, ms = 20000) {
  let got = null;
  for (let t = 0; t < ms; t += 200) {
    got = await thumbColor(f);
    if (near(got, want)) return;
    await wait(200);
  }
  assert.fail(`${f}: thumbnail is ${JSON.stringify(got)}, expected ${want}`);
}

async function openCanvas() {
  await env.page.goto(env.url);
  await env.page.waitForSelector(".board");
  await env.page.mouse.click(800, 500);
  await env.page.keyboard.press("Shift+Digit1"); // fit all
  await wait(300);
  const zoom = await env.page.evaluate(() => Number(/scale\(([\d.e-]+)\)/.exec(document.querySelector(".world").style.transform)[1]));
  assert.ok(zoom < 0.25, `the canvas is zoomed out to thumbnails (zoom ${zoom})`);
}
const closeCanvas = () => env.page.goto("about:blank");

test("a stylesheet changed while the canvas is open redraws the thumbnails of every board using it", async () => {
  await openCanvas();
  await expectThumb("t1a.html", "red");
  await expectThumb("t1b.html", "red");
  await env.write("assets/shared.css", sheet("blue"));
  await expectThumb("t1a.html", "blue");
  await expectThumb("t1b.html", "blue");
});

test("a board changed while open still shows its new thumbnail after a reload", async () => {
  await openCanvas();
  await expectThumb("t2.html", "red");
  await env.write("screens/t2.html", page(` style="background: rgb(${COLORS.green.join(",")})"`, "t2.css"));
  await expectThumb("t2.html", "green");
  await env.page.reload();
  await env.page.waitForSelector(".board");
  await wait(800);
  await expectThumb("t2.html", "green");
});

test("a board changed while the canvas was closed shows its new thumbnail when reopened", async () => {
  await openCanvas();
  await expectThumb("t3.html", "red");
  await closeCanvas();
  await env.write("screens/t3.html", page(` style="background: rgb(${COLORS.yellow.join(",")})"`, "t3.css"));
  await wait(400);
  await openCanvas();
  await wait(500);
  await expectThumb("t3.html", "yellow");
});

test("a stylesheet changed while the canvas was closed shows in the thumbnail when reopened", async () => {
  await openCanvas();
  await expectThumb("t4.html", "red");
  await closeCanvas();
  await env.write("assets/t4.css", sheet("purple"));
  await wait(400);
  await openCanvas();
  await wait(500);
  await expectThumb("t4.html", "purple");
});

test("a stylesheet changed while a board is live reloads its frame", async () => {
  await env.page.goto(env.url);
  await env.page.waitForSelector(".board");
  const frame = await openBoard(env.page, env.url, "t5.html");
  const bg = () => frame.locator("body").evaluate((b) => getComputedStyle(b).backgroundColor);
  assert.equal(await bg(), `rgb(${COLORS.red.join(", ")})`);
  await env.write("assets/t5.css", sheet("green"));
  let got;
  for (let t = 0; t < 10000; t += 200) {
    got = await bg().catch(() => null);
    if (got === `rgb(${COLORS.green.join(", ")})`) break;
    await wait(200);
  }
  assert.equal(got, `rgb(${COLORS.green.join(", ")})`);
});

test("only a URL with the current stamp is cached for good; old versions are removed, and a failed render keeps the last picture", async () => {
  const f = "t6.html";
  await env.write("assets/t6.css", sheet("red"));
  await env.write(`screens/${f}`, page("", "t6.css"));
  await wait(500);
  // A thumbnail cached by 0.3.0 (named by the HTML's modification time) is cleaned up by the next render
  await fs.mkdir(path.join(env.dir, ".thumbs"), { recursive: true });
  await fs.writeFile(path.join(env.dir, `.thumbs/${f}.1700000000000.600.jpg`), "old");
  const thumbs = async () => (await fs.readdir(path.join(env.dir, ".thumbs"))).filter((n) => n.startsWith(f + ".")).sort();
  const stampOf = async () => (await env.api("GET", "/api/board")).body.stamps[f];
  const get = (q) => fetch(`${env.url}/api/thumb?f=${f}${q}`);
  const s0 = await stampOf();
  assert.match(s0, /^[0-9a-f]{12}$/);
  const r0 = await get(`&s=${s0}&px=600`);
  assert.equal(r0.status, 200);
  assert.equal(r0.headers.get("cache-control"), "max-age=31536000, immutable");
  assert.deepEqual(await thumbs(), [`${f}.${s0}.600.jpg`], "the 0.3.0 thumbnail is gone");
  assert.equal((await get("&px=600")).headers.get("cache-control"), "no-cache", "no stamp: revalidated");
  assert.equal((await get("&s=000000000000&px=600")).headers.get("cache-control"), "no-cache", "a stamp that is not current: revalidated");

  // The page never finishes loading, so no new picture can be made: the last one is served (and not cached)
  await env.write(`screens/${f}`, `<!doctype html><link rel="stylesheet" href="../assets/t6.css"><script>for(;;){}</script>`);
  await wait(400);
  const s1 = await stampOf();
  assert.notEqual(s1, s0);
  const r1 = await get(`&s=${s1}&px=600`);
  assert.equal(r1.status, 200, "a failed render still answers with the board's last thumbnail");
  assert.equal(r1.headers.get("cache-control"), "no-cache");
  assert.deepEqual(await thumbs(), [`${f}.${s0}.600.jpg`], "the last picture is kept while no new one could be made");

  await env.write("assets/t6.css", sheet("blue"));
  await env.write(`screens/${f}`, page("", "t6.css"));
  await wait(400);
  const s2 = await stampOf();
  assert.equal((await get(`&s=${s2}&px=600`)).headers.get("cache-control"), "max-age=31536000, immutable");
  assert.deepEqual(await thumbs(), [`${f}.${s2}.600.jpg`]);
});
