// AI-generated with Claude Code, 2026-12-01
// Deep links (Claude Design parity, batch 4). The URL's fragment follows where you are: #page-<id>, #artboard-<file> (one board picked),
// #play-<file> (the prototype view). A page and the prototype view are steps in the browser's history, a pick rewrites the current
// step. A link opened in a new tab lands there; Copy page link (the page's ⋯) and Copy link (a board's menu) copy them.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startEnv, wait } from "./helpers.mjs";

let env;
let pages;
before(async () => {
  env = await startEnv();
  for (const name of ["Flows", "Proposals"]) await env.api("POST", "/api/pages", { action: "add", name });
  const b = JSON.parse(await env.read("board.json"));
  pages = b.pages;
  // scr-32 lives on Proposals
  b.boards["scr-32.html"].page = pages[2].id;
  await env.write("board.json", JSON.stringify(b, null, 2));
  await wait(500);
});
after(async () => env?.close());

async function fresh(page, url, hash = "") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.evaluate(() => (sessionStorage.clear(), localStorage.clear(), localStorage.setItem("design-canvas:hint", JSON.stringify({ picks: 2, edits: 2, sessions: 3 }))));
  await page.goto(url + hash);
  await page.locator(".oc-page").waitFor();
  await wait(1600);
}
const hash = (page) => page.evaluate(() => location.hash);
const pageName = (page) => page.locator(".oc-page .oc-page-name").textContent().then((s) => s.trim());

test("the fragment follows the page, the pick and the prototype view; back and forward walk pages and the view", async () => {
  const { page, url } = env;
  await fresh(page, url);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await wait(200);
  assert.equal(await hash(page), `#page-${pages[0].id}`);
  // a page: a new step
  await page.locator(".oc-page").click();
  await page.getByRole("menuitemcheckbox", { name: "Proposals" }).click();
  await page.waitForFunction((h) => location.hash === h, `#page-${pages[2].id}`);
  // a pick: the same step, rewritten
  await page.evaluate(() => { const l = document.querySelector('.board[data-file="scr-32.html"] .board-label'); for (const t of ["pointerdown", "pointerup"]) l.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1 })); });
  await page.waitForFunction(() => location.hash === "#artboard-scr-32.html");
  // the prototype view: a new step
  await page.keyboard.press("f");
  await page.waitForFunction(() => location.hash === "#play-scr-32.html");
  // back: the canvas again (the pick), then the first page
  await page.goBack();
  await page.locator(".oc-full").waitFor({ state: "detached" });
  assert.equal(await hash(page), "#artboard-scr-32.html");
  assert.equal(await page.locator('.board.selected[data-file="scr-32.html"]').count(), 1);
  await page.goBack();
  await page.waitForFunction((n) => document.querySelector(".oc-page .oc-page-name")?.textContent.trim() === n, pages[0].name);
  // forward: Proposals, then the prototype view
  await page.goForward();
  await page.waitForFunction(() => document.querySelector(".oc-page .oc-page-name")?.textContent.trim() === "Proposals");
  await page.goForward();
  await page.locator(".oc-full.is-proto").waitFor();
  await page.keyboard.press("Escape");
  assert.deepEqual(env.errors, []);
});

test("a link lands where it says: a page, a board picked and in view, a board in the prototype view", async () => {
  const { page, url } = env;
  await fresh(page, url, `#page-${pages[1].id}`);
  assert.equal(await pageName(page), "Flows");
  await fresh(page, url, "#artboard-scr-32.html");
  assert.equal(await pageName(page), "Proposals", "the board's own page");
  await page.locator('.board.selected[data-file="scr-32.html"]').waitFor();
  const r = await page.locator('.board[data-file="scr-32.html"] .board-frame').boundingBox();
  assert.ok(r.x >= 0 && r.y >= 40 && r.x + r.width <= 1440 && r.y + r.height <= 900, "in view");
  await fresh(page, url, "#play-scr-15.html");
  await page.locator(".oc-full.is-proto").waitFor();
  assert.equal((await page.locator(".oc-proto-board .oc-page-name").textContent()).trim(), ((await env.api("GET", "/api/board")).body.board.boards["scr-15.html"].title ?? "scr-15.html"));
  // a fragment that names nothing leaves the canvas as it would be
  await fresh(page, url, "#artboard-gone.html");
  assert.equal(await page.locator(".oc-full").count(), 0);
  assert.deepEqual(env.errors, []);
});

test("Copy page link and a board's Copy link put the link on the clipboard", async () => {
  const { page, url } = env;
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: url });
  await fresh(page, url);
  await page.locator(".oc-page").click();
  await page.locator(".menu-row").nth(1).locator(".menu-more").click();
  await page.getByRole("menuitem", { name: "Copy page link" }).click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${url}/#page-${pages[1].id}`);
  await page.locator('.board[data-file="scr-15.html"] .board-label').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Copy link" }).click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${url}/#artboard-scr-15.html`);
  assert.deepEqual(env.errors, []);
});
