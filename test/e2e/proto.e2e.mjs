// AI-generated with Claude Code, 2026-12-01
// The play menu and the prototype view (Claude Design parity, batch 3). ▷ in the top-right card lists this page's prototypes (boards
// marked playable) and then its static boards, under two headings; a choice opens it in the prototype view. The view is one board
// under the app bar; the two canvas cards stay where they are and carry its controls: the board switcher (every board, grouped by
// page) in place of the page, ← → and Fill / Fit in place of the panel toggle and the zoom. Esc or Canvas goes back with the board
// selected and the canvas where it was.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startEnv, wait } from "./helpers.mjs";

let env;
before(async () => {
  env = await startEnv();
  const b = JSON.parse(await env.read("board.json"));
  b.boards["scr-15.html"].is_interactive = true;
  await env.write("board.json", JSON.stringify(b, null, 2));
});
after(async () => env?.close());

async function fresh(page, url) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.evaluate(() => (sessionStorage.clear(), localStorage.clear(), localStorage.setItem("design-canvas:hint", JSON.stringify({ picks: 2, edits: 2, sessions: 3 }))));
  await page.goto(url);
  await page.locator(".board iframe").first().waitFor();
  await wait(1600);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await wait(300);
}
const box = async (page, q) => { const r = await page.locator(q).first().boundingBox(); return [r.x, r.y, r.width, r.height]; };

test("▷ lists this page's prototypes, then its static boards; a choice opens it in the prototype view", async () => {
  const { page, url } = env;
  await fresh(page, url);
  await page.locator(".oc-rhead .oc-play").click();
  const menu = page.getByRole("menu", { name: "Play" });
  await menu.waitFor();
  const rows = await menu.evaluate((m) => [...m.querySelectorAll(".menu-heading, .menu-item")].map((e) => (e.classList.contains("menu-heading") ? `# ${e.textContent.trim()}` : e.querySelector(".menu-label").textContent.trim())));
  const titles = (await env.api("GET", "/api/board")).body.board.boards;
  const t = (f) => titles[f].title ?? f;
  assert.deepEqual(rows, ["# Prototypes", t("scr-15.html"), "# Static boards", t("scr-02.html"), t("scr-32.html"), t("f-3.html")]);
  await menu.getByRole("menuitem", { name: t("scr-15.html"), exact: true }).click();
  await page.locator(".oc-full.is-proto").waitFor();
  assert.equal(await page.getByRole("radio", { name: "Prototype" }).getAttribute("aria-checked"), "true");
  assert.equal((await page.locator(".oc-proto-board .oc-page-name").textContent()).trim(), t("scr-15.html"));
  await page.keyboard.press("Escape");
  await page.locator(".oc-full").waitFor({ state: "detached" });
  assert.deepEqual(env.errors, []);
});

test("the prototype view: the cards stay in place over it, the board switcher, ← → between boards, Fill / Fit; Esc goes back where it was", async () => {
  const { page, url } = env;
  await fresh(page, url);
  const world = await page.locator(".world").getAttribute("style");
  const toggle = await box(page, ".oc-views");
  const card = await box(page, ".oc-right");
  const titles = (await env.api("GET", "/api/board")).body.board.boards;
  const t = (f) => titles[f].title ?? f;
  // F on a selected board, or Prototype in the view toggle
  await page.getByRole("radio", { name: "Prototype" }).click();
  const view = page.locator(".oc-full.is-proto");
  await view.waitFor();
  assert.deepEqual(await box(page, ".oc-views"), toggle, "the view toggle stays where it was");
  const c2 = await box(page, ".oc-right");
  assert.equal(c2[0] + c2[2], card[0] + card[2], "the top-right card keeps its right edge");
  assert.deepEqual([c2[1], c2[3]], [card[1], 36], "and its top and height");
  const name = () => page.locator(".oc-proto-board .oc-page-name").textContent().then((s) => s.trim());
  assert.equal(await name(), t("scr-02.html"));
  // → and ←, keys and buttons
  await page.keyboard.press("ArrowRight");
  assert.equal(await name(), t("scr-15.html"));
  await page.getByRole("button", { name: /Next board/ }).click();
  assert.equal(await name(), t("scr-32.html"));
  await page.getByRole("button", { name: /Previous board/ }).click();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await name(), t("scr-02.html"));
  assert.equal(await page.getByRole("button", { name: /Previous board/ }).isDisabled(), true, "the first board");
  // the switcher lists every board
  await page.locator(".oc-proto-board").click();
  const menu = page.getByRole("menu", { name: "Boards" });
  await menu.getByRole("menuitemcheckbox", { name: t("f-3.html") }).click();
  assert.equal(await name(), t("f-3.html"));
  // Fit, then Fill
  assert.equal(await page.getByRole("radio", { name: "Fit" }).getAttribute("aria-checked"), "true");
  await view.locator(".oc-full-frame").waitFor();
  await page.getByRole("radio", { name: "Fill" }).click();
  await view.locator("iframe.oc-full-fill").waitFor();
  const fill = await view.locator("iframe.oc-full-fill").boundingBox();
  assert.ok(fill.y >= 60 - 0.5, "the board starts under the cards");
  // Esc: the canvas where it was, the board selected
  await page.keyboard.press("Escape");
  await view.waitFor({ state: "detached" });
  assert.equal(await page.locator(".world").getAttribute("style"), world);
  assert.equal(await page.locator('.board.selected[data-file="f-3.html"]').count(), 1);
  // F opens it again on the selected board; Canvas in the toggle goes back
  await page.keyboard.press("f");
  await view.waitFor();
  assert.equal(await name(), t("f-3.html"));
  await page.getByRole("radio", { name: "Canvas" }).click();
  await view.waitFor({ state: "detached" });
  assert.deepEqual(env.errors, []);
});

test("the prototype view's own controls: Share opens over it, the board refits beside an open column, restart / export / link, no dead left-panel button, keys from inside the board", async () => {
  const { page, url } = env;
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: url });
  await page.setViewportSize({ width: 835, height: 829 });
  await page.goto("about:blank");
  await page.goto(`${url}/#play-scr-02.html`);
  const view = page.locator(".oc-full.is-proto");
  await view.waitFor();
  await wait(800);
  // no left panel here: its button leaves, the view toggle (first) stays at the card's start and no empty slot remains; ▷ gives way to restart, export, link
  assert.equal(await page.locator(".oc-head .oc-lp").count(), 0);
  const gap = await page.evaluate(() => { const h = document.querySelector(".oc-head").getBoundingClientRect(); const v = document.querySelector(".oc-views").getBoundingClientRect(); const s = document.querySelector(".oc-hsep").getBoundingClientRect(); return [Math.round(v.left - h.left), Math.round(s.left - v.right)]; });
  assert.ok(gap[0] <= 6 && gap[1] <= 8, `the toggle opens the card and the divider follows it: ${gap}`);
  assert.equal(await page.locator(".oc-rhead .oc-play").count(), 0, "no second board list");
  for (const name of ["Restart", "Export this board (PNG)", "Copy link"]) await page.locator(".oc-rhead").getByRole("button", { name }).waitFor();
  await page.locator(".oc-rhead").getByRole("button", { name: "Copy link" }).click();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /#play-scr-02\.html$/);
  // restart loads the page again
  const before = await view.locator("iframe").evaluate((f) => f.contentWindow.performance.timeOrigin);
  await page.locator(".oc-rhead").getByRole("button", { name: "Restart" }).click();
  await wait(800);
  assert.notEqual(await view.locator("iframe").evaluate((f) => f.contentWindow.performance.timeOrigin), before, "a fresh page");
  // Share opens over the view
  await page.locator(".oc-rhead .share-btn").click();
  const pop = page.locator(".share-pop.oc-share");
  await pop.waitFor();
  const r = await pop.boundingBox();
  assert.equal(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".share-pop"), [r.x + 20, r.y + 20]), true, "on top");
  await page.keyboard.press("Escape");
  await pop.waitFor({ state: "detached" });
  // all comments: the column opens and the board refits in the width left of it
  await page.getByRole("button", { name: "All comments" }).click();
  await page.locator(".oc-right.is-col").waitFor();
  await wait(400);
  const area = await view.boundingBox();
  assert.ok(area.x + area.width <= 835 - 335 + 0.5, `the view ends at the column (${area.x + area.width})`);
  const board = await view.locator("iframe").boundingBox();
  assert.ok(board.x + board.width <= 835 - 335 + 0.5, `the board fits left of it (${board.x + board.width})`);
  await page.getByRole("button", { name: "All comments" }).click();
  await page.locator(".oc-right.is-rest").waitFor();
  // → and Esc from inside the board's page
  const name = () => page.locator(".oc-proto-board .oc-page-name").textContent().then((s) => s.trim());
  const first = await name();
  await view.locator("iframe").click({ position: { x: 5, y: 5 } });
  await page.frameLocator(".oc-full iframe").locator("body").press("ArrowRight");
  await page.waitForFunction((n) => document.querySelector(".oc-proto-board .oc-page-name")?.textContent.trim() !== n, first);
  await page.frameLocator(".oc-full iframe").locator("body").press("Escape");
  await view.waitFor({ state: "detached" });
  assert.equal(await page.locator(".board.selected").count(), 1, "back on the canvas with the board picked");
  assert.deepEqual(env.errors, []);
});
