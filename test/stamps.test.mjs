// AI-generated with Claude Code, 2026-11-29
// Render stamps (server/stamps.mjs): what a board loads changes its stamp, what it only links to does not
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { createStamps, refsIn } from "../server/stamps.mjs";

async function folder(files) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "dc-stamps-")));
  for (const [rel, text] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
    await fs.writeFile(path.join(dir, rel), text);
  }
  return dir;
}
const later = async (p, text) => {
  await fs.writeFile(p, text);
  const t = new Date(Date.now() + 5000);
  await fs.utimes(p, t, t);
};

test("refsIn finds what a page loads and leaves out plain links", () => {
  const html = `<link rel="stylesheet" href="../assets/a.css"><script src='x.js'></script><img src=pic.png srcset="p1.png 1x, p2.png 2x">
    <a href="other.html">x</a><iframe src="emb.html"></iframe><div style="background:url('../assets/bg.jpg')"></div>
    <style>@import "../assets/b.css"; .x { background: url(data:image/png;base64,AA) }</style><svg><use href="#i"/></svg>`;
  assert.deepEqual(refsIn(html, "html").sort(), ["#i", "../assets/a.css", "../assets/b.css", "../assets/bg.jpg", "data:image/png;base64,AA", "emb.html", "p1.png", "p2.png", "pic.png", "x.js"].sort());
  assert.deepEqual(refsIn(`@import url("c.css"); @font-face { src: url(../fonts/f.woff2) }`, "css"), ["c.css", "../fonts/f.woff2"]);
});

test("a stamp follows the HTML, its stylesheets, what they import, fonts and embedded boards", async () => {
  const dir = await folder({
    "screens/a.html": `<link rel="stylesheet" href="../assets/s.css"><a href="b.html">b</a><img src="/assets/i.png">`,
    "screens/b.html": `<p>b</p>`,
    "screens/host.html": `<iframe src="a.html"></iframe>`,
    "assets/s.css": `@import "t.css"; body { background: url(i.png) }`,
    "assets/t.css": `@font-face { src: url("fonts/f.woff2") }`,
    "assets/fonts/f.woff2": "font",
    "assets/i.png": "png",
  });
  try {
    const st = createStamps(dir);
    const a0 = await st.stamp("a.html");
    const h0 = await st.stamp("host.html");
    assert.match(a0, /^[0-9a-f]{12}$/);
    assert.equal(await st.stamp("a.html"), a0, "same files, same stamp");
    await later(path.join(dir, "screens/b.html"), "<p>changed</p>");
    assert.equal(await st.stamp("a.html"), a0, "a page it only links to does not count");
    await later(path.join(dir, "assets/fonts/f.woff2"), "font2");
    const a1 = await st.stamp("a.html");
    assert.notEqual(a1, a0, "a font imported by an imported stylesheet counts");
    const h1 = await st.stamp("host.html");
    assert.notEqual(h1, h0, "an embedded board's files count for the board embedding it");
    assert.deepEqual(st.users(path.join(dir, "assets/fonts/f.woff2")).sort(), ["a.html", "host.html"]);
    assert.deepEqual(st.users(path.join(dir, "screens/b.html")), [], "b.html is only linked");
    await later(path.join(dir, "assets/i.png"), "png2");
    assert.notEqual(await st.stamp("a.html"), a1, "an image counts");
    assert.equal(await st.stamp("missing.html"), null);
    const all = await st.stampAll(["a.html", "host.html", "missing.html"]);
    assert.deepEqual(Object.keys(all).sort(), ["a.html", "host.html"]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("a file the board asks for that does not exist yet still counts once it appears", async () => {
  const dir = await folder({ "screens/a.html": `<link rel="stylesheet" href="../assets/late.css">` });
  try {
    const st = createStamps(dir);
    const s0 = await st.stamp("a.html");
    assert.deepEqual(st.users(path.join(dir, "assets/late.css")), ["a.html"]);
    await fs.mkdir(path.join(dir, "assets"));
    await fs.writeFile(path.join(dir, "assets/late.css"), "body{}");
    assert.notEqual(await st.stamp("a.html"), s0);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("references outside the design folder and remote URLs are ignored, and embedding cycles end", async () => {
  const dir = await folder({
    "screens/a.html": `<link href="https://cdn.example/x.css" rel="stylesheet"><img src="../../outside.png"><iframe src="b.html"></iframe>`,
    "screens/b.html": `<iframe src="a.html"></iframe>`,
  });
  try {
    const st = createStamps(dir);
    assert.match(await st.stamp("a.html"), /^[0-9a-f]{12}$/);
    assert.deepEqual(st.users(path.join(path.dirname(dir), "outside.png")), []);
    assert.deepEqual(st.users(path.join(dir, "screens/b.html")), ["a.html"]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
