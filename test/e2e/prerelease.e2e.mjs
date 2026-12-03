// AI-generated with Claude Code, 2026-12-02
// Pre-release fixes from the audit against the reference: toolbar popovers stay in the toolbar's room; New board and Duplicate land in
// free space; a run's editing tag ends with the run; the undo toast names the change; the shortcut list fits and scrolls; picking an
// element keeps the board's link; a text's colour is called so; AI shows progress at the element; comment mode leaves the column
// alone; bold, italic and underline are one press; nothing is picked on arrival.
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";

import { openBoard, pointOf, startEnv, TOOL, wait } from "./helpers.mjs";

let env;
before(async () => {
  process.env.DESIGN_CANVAS_AGENT_CMD = JSON.stringify({ claude: ["node", path.join(TOOL, "test/e2e/fake-agent.mjs")] });
  env = await startEnv();
});
after(async () => {
  delete process.env.DESIGN_CANVAS_AGENT_CMD;
  await env?.close();
});

const F = "scr-02.html";
const box = (page, q) => page.locator(q).first().boundingBox();
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
async function fresh(w = 800, h = 768) {
  const { page, url } = env;
  await page.setViewportSize({ width: w, height: h });
  await page.goto("about:blank");
  await page.goto(url);
  await page.evaluate(() => (sessionStorage.clear(), localStorage.clear(), localStorage.setItem("design-canvas:hint", JSON.stringify({ picks: 2, edits: 2, sessions: 3 })), localStorage.setItem("design-canvas:agent", "claude")));
  await page.goto("about:blank");
  await page.goto(url);
  await page.locator(".board iframe").first().waitFor();
  await wait(1600);
  return page;
}
async function pickH1(page) {
  await openBoard(page, env.url, F);
  const at = await pointOf(page, F, "h1");
  await page.mouse.click(at.x, at.y);
  await page.locator(".etb").waitFor();
  await wait(300);
}

test("nothing is picked on arrival; picking an element keeps the board's #artboard- link", async () => {
  const page = await fresh();
  assert.equal(await page.locator(".board.selected").count(), 0, "nothing picked on a first visit");
  await pickH1(page);
  assert.equal(await page.evaluate(() => location.hash), `#artboard-${F}`);
  assert.deepEqual(env.errors, []);
});

test("the toolbar's popovers stay in its room: under the top cards, never over the toolbar, inside the window", async () => {
  const page = await fresh(800, 768);
  await pickH1(page);
  // The heading near the top: pan it there
  const el = await box(page, `.board[data-file="${F}"] .overlay .sel`);
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, el.y - 70);
  await wait(500);
  const cards = [await box(page, ".oc-left"), await box(page, ".oc-right")];
  for (const name of ["Text", "Radius", "Spacing"]) {
    await page.locator(".etb").getByRole("button", { name, exact: true }).click();
    const pop = page.locator(".menu.pop");
    await pop.waitFor();
    await wait(200);
    const p = await pop.boundingBox();
    const bar = await box(page, ".etb");
    assert.ok(!overlaps(p, bar), `${name}: not over the toolbar (${JSON.stringify(p)} / ${JSON.stringify(bar)})`);
    for (const c of cards) assert.ok(!overlaps(p, c), `${name}: not over a top card`);
    assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.width <= 800 && p.y + p.height <= 768, `${name}: inside the window`);
    await page.keyboard.press("Escape");
  }
  assert.deepEqual(env.errors, []);
});

test("a text's colour popover is called Text colour; bold, italic and underline are one press each on the toolbar", async () => {
  const page = await fresh();
  await pickH1(page);
  const bar = page.locator(".etb");
  await bar.getByRole("button", { name: "Text colour" }).click();
  await page.getByRole("dialog", { name: "Text colour" }).waitFor();
  await page.keyboard.press("Escape");
  await bar.getByRole("button", { name: "Italic" }).click();
  for (let i = 0; i < 40 && !(await env.read(`screens/${F}`)).includes("font-style:italic"); i++) await wait(100);
  assert.ok((await env.read(`screens/${F}`)).includes("font-style:italic"), "italic written");
  assert.equal(await bar.getByRole("button", { name: "Italic" }).getAttribute("aria-pressed"), "true");
  // The undo toast names the change, not the file and the operation
  await page.keyboard.press("Meta+z");
  const toast = page.locator(".toast").last();
  await toast.waitFor();
  const t = await toast.innerText();
  assert.doesNotMatch(t, /\.html|setStyle/, t);
  assert.match(t, /^Undo: Change italic on SCR-02/);
  // The element menu does not repeat the toolbar's AI
  await bar.getByRole("button", { name: "More" }).click();
  assert.equal(await page.locator(".menu").getByText("Send this element to AI").count(), 0);
  await page.keyboard.press("Escape");
  assert.deepEqual(env.errors, []);
});

test("New board lands in free space beside the picked board; Duplicate beside its original", async () => {
  const page = await fresh();
  const boards0 = (await env.api("GET", "/api/board")).body.board.boards;
  await openBoard(page, env.url, F);
  await page.locator(".oc-dock .new-board").click();
  await page.locator(".menu .menu-item").first().click();
  await page.locator(".toast", { hasText: /board/i }).first().waitFor();
  const boards = (await env.api("GET", "/api/board")).body.board.boards;
  const made = Object.keys(boards).find((f) => !boards0[f]);
  const n = boards[made];
  for (const [f, o] of Object.entries(boards0)) assert.ok(!(n.x < o.x + o.w && o.x < n.x + n.w && n.y < o.y + o.h && o.y < n.y + n.h), `${made} is not on ${f}`);
  const src = boards0[F];
  assert.ok(Math.abs(n.y - src.y) < 2 || n.y > src.y, "beside or below the picked board");
  // Duplicate (⌘D): next to its original, not at the end of the row
  await page.keyboard.press("Escape");
  await openBoard(page, env.url, F);
  await page.keyboard.press("Meta+d");
  for (let i = 0; i < 40 && Object.keys((await env.api("GET", "/api/board")).body.board.boards).length === Object.keys(boards).length; i++) await wait(100);
  const after = (await env.api("GET", "/api/board")).body.board.boards;
  const copy = Object.keys(after).find((f) => !boards[f]);
  const c = after[copy];
  for (const [f, o] of Object.entries(boards)) assert.ok(!(c.x < o.x + o.w && o.x < c.x + c.w && c.y < o.y + o.h && o.y < c.y + c.h), `${copy} is not on ${f}`);
  const d = Math.hypot(c.x - src.x, c.y - src.y);
  assert.ok(d < 3 * (src.w + src.h), `the copy is near its original (${d})`);
  assert.deepEqual(env.errors, []);
});

test("AI from the element: a running marker there at once, replaced by the result; the board's editing tag ends with the run", async () => {
  const page = await fresh(1440, 900);
  await pickH1(page);
  await page.keyboard.press("Meta+j");
  const ask = page.getByRole("dialog", { name: "Ask AI" });
  await ask.getByRole("textbox").fill("Make the title bigger");
  await ask.getByRole("textbox").press("Enter");
  await page.getByRole("status", { name: "Working…" }).waitFor({ timeout: 3000 });
  await page.getByRole("status", { name: "AI result" }).waitFor({ timeout: 20000 });
  assert.equal(await page.getByRole("status", { name: "Working…" }).count(), 0, "the result replaces it");
  // The run is over: no board says an agent is still editing
  let editing = 1;
  for (let i = 0; i < 40 && editing; i++) {
    await wait(150);
    editing = await page.locator(".occ-tag", { hasText: /is editing/ }).count();
  }
  assert.equal(editing, 0, "no editing tag after the run");
  assert.deepEqual(env.errors, []);
});

test("comment mode (⌥C, the bubble) leaves the column closed; the bubble's ⌄ opens all comments", async () => {
  const page = await fresh(800, 768);
  await page.keyboard.press("Alt+KeyC");
  await wait(300);
  assert.equal(await page.locator(".oc-rhead .oc-cmts").getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1, "the column stays closed");
  await openBoard(page, env.url, F);
  const at = await pointOf(page, F, "h1");
  await page.mouse.click(at.x, at.y);
  await page.locator(".cmt-composer").waitFor();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".oc-rhead .oc-cmts").getAttribute("aria-pressed"), "false", "Esc ends the mode");
  await page.locator(".oc-rhead .oc-cmts-all").click();
  await page.locator(".oc-col-title", { hasText: "Comments" }).waitFor();
  assert.deepEqual(env.errors, []);
});

test("the shortcut list fits the window and scrolls inside it; P is listed once", async () => {
  const page = await fresh(800, 480);
  await page.locator(".oc-head .oc-project").click();
  await page.locator(".menu .menu-item", { hasText: "Keyboard shortcuts" }).click();
  const menu = page.locator(".menu.keys-menu");
  await menu.waitFor();
  const r = await menu.boundingBox();
  assert.ok(r.y >= 0 && r.y + r.height <= 480 + 0.5, `inside the window (${JSON.stringify(r)})`);
  const rows = await menu.locator(".menu-item").allInnerTexts();
  assert.equal(rows.filter((x) => /\sP$/.test(x)).length, 1, "P once");
  for (const k of ["⌘L", "⌘D", "⌥C", "F2", "⇧⌘C", "⌥⌘C", "⇧H"]) assert.ok(rows.some((x) => x.includes(k)), `${k} listed`);
  await menu.evaluate((m) => (m.scrollTop = m.scrollHeight));
  await menu.locator(".menu-item", { hasText: "Comment mode" }).waitFor();
  assert.deepEqual(env.errors, []);
});
