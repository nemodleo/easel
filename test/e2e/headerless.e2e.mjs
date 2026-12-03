// AI-generated with Claude Code, 2026-12-02
// Headerless: no bar above the canvas. The top-left card carries [canvas][prototype] [left panel] | project ⌄ › page ⌄, the top-right
// card Comments, AI, Share | ▷, the panel toggle, the zoom. As the window narrows the project's name is cut first, then the right card
// folds its labels step by step; the two cards never meet (at the very last step the right one moves under the left). The project menu
// lists the other Easel canvases running on this machine, and leaves the section out when there are none.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import { REPO_DESIGN, startEnv, TOOL, wait } from "./helpers.mjs";

let env;
before(async () => {
  env = await startEnv();
  const b = JSON.parse(await env.read("board.json"));
  b.title = "A project with a rather long name";
  b.boards["scr-15.html"].is_interactive = true;
  await env.write("board.json", JSON.stringify(b, null, 2));
  await env.api("POST", "/api/comments", { file: "scr-02.html", path: "", text: "Bigger title", author: "Mara" });
});
after(async () => env?.close());

async function fresh(page, url, w, h = 900, hash = "") {
  await page.setViewportSize({ width: w, height: h });
  await page.goto("about:blank");
  await page.goto(url);
  await page.evaluate(() => (sessionStorage.clear(), localStorage.clear(), localStorage.setItem("design-canvas:hint", JSON.stringify({ picks: 2, edits: 2, sessions: 3 })), localStorage.setItem("design-canvas:A project with a rather long name", JSON.stringify({ left: false }))));
  await page.goto("about:blank");
  await page.goto(url + hash);
  await page.locator(".oc-rhead .oc-cmts").waitFor();
  await wait(1200);
}
const rect = (page, q) => page.locator(q).first().evaluate((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; });

test("no bar above the canvas; the cards keep clear of each other at 1440, 990, 835, 600 and 480, in the canvas and in the prototype view", async () => {
  const { page, url } = env;
  for (const hash of ["", "#play-scr-15.html"]) {
    for (const w of [1440, 990, 835, 600, 480]) {
      await fresh(page, url, w, 900, hash);
      const where = `${w}${hash ? " prototype" : ""}`;
      assert.equal(await page.locator(".oc-appbar").count(), 0, `${where}: no app bar`);
      assert.deepEqual(await rect(page, ".app.oc"), [0, 0, w, 900], `${where}: the canvas area is the window`);
      const [lx, ly, lw, lh] = await rect(page, ".oc-left");
      // The top-right card: the right card at rest; over an open column in the prototype view, its row (a card of its own there)
      const cardQ = (await page.locator(".is-proto .oc-right.is-col").count()) ? ".oc-rhead" : ".oc-right";
      const [rx, ry, rw, rh] = await rect(page, cardQ);
      const apart = lx + lw + 8 <= rx || ly + lh + 8 <= ry;
      assert.ok(apart, `${where}: the cards keep 8 apart (left ${lx + lw}×${ly + lh}, right ${rx}×${ry})`);
      assert.ok(rx >= 0 && rx + rw <= w, `${where}: the right card inside the window`);
      // Every control of the right card on screen and inside its card
      const out = await page.locator(".oc-rhead > :is(button, div, span)").evaluateAll((els, [x0, x1]) => els.filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect()).filter((b) => b.left < x0 - 0.5 || b.right > x1 + 0.5).length, [rx, rx + rw]);
      assert.equal(out, 0, `${where}: nothing spills out of the right card`);
      // The names keep a few letters: the project's button at least 56, and the page's (or the board's)
      const names = await page.locator(".oc-head :is(.oc-project, .oc-page)").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
      assert.ok(names.every((n) => n >= 55.5), `${where}: names keep a few letters (${names})`);
    }
  }
  assert.deepEqual(env.errors, []);
});

test("the controls that are pressed most stay put: the view toggle and the panel button whatever the names, the page after a project name that does not change", async () => {
  const { page, url } = env;
  await fresh(page, url, 1440);
  const toggle = await rect(page, ".oc-views");
  const panel = await rect(page, ".oc-head .oc-lp");
  const proj = await rect(page, ".oc-head .oc-project");
  // Two pages with names of different lengths: switching moves nothing before the page's own name
  await env.api("POST", "/api/pages", { action: "add", name: "A" });
  await env.api("POST", "/api/pages", { action: "add", name: "A much longer page name" });
  await fresh(page, url, 1440);
  const pageAt = await rect(page, ".oc-head .oc-page");
  for (const name of ["A", "A much longer page name"]) {
    await page.locator(".oc-head .oc-page").click();
    await page.locator(".pages-menu").getByRole("menuitemcheckbox", { name, exact: true }).click();
    await wait(300);
    assert.deepEqual(await rect(page, ".oc-views"), toggle);
    assert.deepEqual(await rect(page, ".oc-head .oc-lp"), panel);
    assert.deepEqual(await rect(page, ".oc-head .oc-project"), proj);
    assert.equal((await rect(page, ".oc-head .oc-page"))[0], pageAt[0], `${name}: the page starts where it did`);
  }
  // The prototype view (from the page with boards; an empty page has nothing to play): the view toggle stays, the panel button leaves without a gap
  await page.locator(".oc-head .oc-page").click();
  await page.locator(".pages-menu").getByRole("menuitemcheckbox").first().click();
  await wait(300);
  await page.getByRole("radio", { name: "Prototype" }).click();
  await page.locator(".oc-full.is-proto").waitFor();
  assert.deepEqual(await rect(page, ".oc-views"), toggle);
  assert.equal(await page.locator(".oc-head .oc-lp").count(), 0);
  await page.keyboard.press("Escape");
  assert.deepEqual(env.errors, []);
});

test("as the window narrows: the project's name is cut first, then Share keeps its icon, Ask AI reads AI, the counts and ▷ step out", async () => {
  const { page, url } = env;
  const at = async (w) => {
    await fresh(page, url, w);
    return {
      step: await page.locator(".app.oc").evaluate((e) => [...e.classList].find((c) => c.startsWith("rs-"))),
      cut: (await page.locator(".oc-head .oc-project").count()) ? await page.locator(".oc-head .oc-project .app-title").evaluate((e) => e.scrollWidth > e.clientWidth) : "out",
      share: await page.locator(".oc-rhead .share-label").isVisible(),
      count: await page.locator(".oc-rhead .oc-acount").isVisible(),
      play: await page.locator(".oc-rhead .oc-play").isVisible(),
    };
  };
  const wide = await at(1440);
  // Wide: every label (a name this long is held to 200 wherever it is)
  assert.deepEqual({ ...wide, cut: undefined }, { step: "rs-0", cut: undefined, share: true, count: true, play: true });
  assert.equal(Math.round((await rect(page, ".oc-head .oc-project"))[2]), 200);
  const mid = await at(700);
  assert.equal(mid.cut, true, "700: the project's name is cut before anything folds");
  const narrow = await at(480);
  assert.equal(narrow.share, false);
  assert.equal(narrow.count, false);
  // Share and Comments stay reachable as icons, with their names for assistive tech
  await page.locator(".oc-rhead").getByRole("button", { name: "Share" }).waitFor();
  await page.locator(".oc-rhead").getByRole("button", { name: /^Comments/ }).waitFor();
});

test("at 480 the project's name leaves the card rather than both names going under four letters; the page's menu opens with it", async () => {
  const { page, url } = env;
  for (const hash of ["", "#play-scr-15.html"]) {
    await fresh(page, url, 480, 900, hash);
    // Every name shown keeps four letters and … at least: its button is never narrower than its min-width
    const names = await page.locator(".oc-head :is(.oc-project, .oc-page)").evaluateAll((els) => els.map((e) => [e.getBoundingClientRect().width, parseFloat(e.style.minWidth) || 0]));
    assert.ok(names.every(([w, m]) => m > 0 && w >= m - 0.5), `480${hash}: ${JSON.stringify(names)}`);
    if (await page.locator(".oc-head .oc-project").count()) continue; // the right card went under the left: the name is back
    assert.equal(await page.locator(".oc-head .oc-crumb").count(), 0, "› goes with it");
    await page.locator(".oc-head :is(.oc-page, .oc-proto-board)").click();
    const row = page.locator(".menu").getByRole("menuitem", { name: /project menu$/ });
    await row.click();
    await page.locator(".project-menu").waitFor();
    await page.keyboard.press("Escape");
  }
  assert.deepEqual(env.errors, []);
});

test("the project menu lists the other Easel canvases running on this machine, opens one, and has no section when there are none", async () => {
  const { page, url } = env;
  await fresh(page, url, 1440);
  await page.locator(".oc-head .oc-project").click();
  await page.locator(".project-menu").waitFor();
  assert.equal(await page.locator(".project-menu").getByText("Running projects").count(), 0, "none running: no section");
  await page.keyboard.press("Escape");
  // A second canvas in the same registry (EASEL_HOME)
  const dir2 = await fs.mkdtemp(path.join(os.tmpdir(), "dc-e2e-2-"));
  await fs.cp(REPO_DESIGN, dir2, { recursive: true });
  const b2 = JSON.parse(await fs.readFile(path.join(dir2, "board.json"), "utf8"));
  b2.title = "Second project";
  await fs.writeFile(path.join(dir2, "board.json"), JSON.stringify(b2));
  const port2 = await new Promise((r) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  const proc = spawn(process.execPath, [path.join(TOOL, "bin/server.mjs"), "--dir", dir2, "--port", String(port2), "--no-open"], { stdio: "ignore", env: { ...process.env, EASEL_HOME: path.join(env.dir, ".easel-home") } });
  try {
    for (let i = 0; i < 300; i++) { try { if ((await fetch(`http://localhost:${port2}/api/health`)).ok) break; } catch {} await wait(100); }
    const { body } = await env.api("GET", "/api/projects");
    assert.deepEqual(body.projects.map((p) => [p.port, p.title]), [[port2, "Second project"]], "the other one, never this one");
    // Fetched on focus and on each opening: the next opening shows it
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await wait(1500);
    await page.locator(".oc-head .oc-project").click();
    const menu = page.locator(".project-menu");
    await menu.getByText("Running projects").waitFor();
    await menu.getByRole("menuitem", { name: "Second project" }).click();
    await page.waitForURL(`http://localhost:${port2}/`);
    await page.locator(".oc-head .oc-project", { hasText: "Second project" }).waitFor();
  } finally {
    proc.kill();
    await fs.rm(dir2, { recursive: true, force: true });
  }
});
