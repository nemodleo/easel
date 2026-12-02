// AI-generated with Claude Code, 2026-11-29
// A calmer canvas, driven like a user. At pane width (1200 or less, the browser pane beside an agent's chat) the left card rests as
// its header and, opened, lies over the canvas until a board is picked from its list, Esc, or a press on the canvas; a wide window
// keeps its own remembered choice. The shapes fold into one button (at every width since 2026-11-30) and show the tool in use. Clean
// view (⇧⌘\ or the zoom menu) hides the app bar, every card and the dock; Esc, the same key or the handle bring them back. Past-tense tags rest as a dot after the title and open
// in full on hover or selection (their words stay readable to assistive tech); live tags stay as they are. No hint at rest: the first
// run's hints show once for 8 seconds. The page switcher in the top-left card shows and changes the
// page with the card at rest, with each page's menu and New page; the element toolbar keeps clear of an open inspector.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { pointOf, startEnv, wait } from "./helpers.mjs";

let env;
before(async () => (env = await startEnv()));
after(async () => env?.close());

/** A fresh window at w × h: storage cleared (a first visit), the first-run selection and hint let go */
async function fresh(w, h, { keep = false, esc = true } = {}) {
  const { page, url } = env;
  await page.setViewportSize({ width: w, height: h });
  await page.goto(url);
  if (!keep) await page.evaluate(() => (sessionStorage.clear(), localStorage.clear()));
  await page.goto(url);
  await page.locator(".board iframe").first().waitFor();
  await wait(1700);
  // Esc lets go of the first-run selection (and, at pane width, would put an open left card away)
  if (esc) {
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  }
  return page;
}
const leftOpen = async (page) => (await page.locator(".oc-head .oc-ib").getAttribute("aria-pressed")) === "true";
const shown = (page, sel) => page.locator(sel).evaluateAll((els) => els.filter((e) => e.getClientRects().length && getComputedStyle(e).display !== "none").length);
const pressLabel = (page, file) =>
  page.evaluate((f) => {
    const label = document.querySelector(`.board[data-file="${f}"] .board-label`);
    for (const type of ["pointerdown", "pointerup"]) label.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1 }));
  }, file);

test("pane width: the left card rests as its header; opened it lies over the canvas and goes on a pick, on Esc, on a canvas press", async () => {
  for (const [w, h] of [[990, 940], [1200, 800]]) {
    const page = await fresh(w, h);
    assert.equal(await leftOpen(page), false, `${w}: at rest on a first visit`);
    const clearBefore = await page.evaluate(() => document.querySelector(".board .board-frame").getBoundingClientRect().x);
    await page.locator(".oc-head .oc-ib").click();
    await page.locator(".oc-left:not(.is-collapsed)").waitFor();
    assert.equal(await page.evaluate(() => document.querySelector(".board .board-frame").getBoundingClientRect().x), clearBefore, `${w}: the boards do not move under it`);
    // A board picked from the list: the canvas goes there and the card steps away
    await page.locator('.oc-left .row[title="scr-15.html"]').click();
    await page.locator(".oc-left.is-collapsed").waitFor();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    // Esc
    await page.locator(".oc-head .oc-ib").click();
    await page.locator(".oc-left:not(.is-collapsed)").waitFor();
    await page.locator(".canvas").focus();
    await page.keyboard.press("Escape");
    await page.locator(".oc-left.is-collapsed").waitFor();
    // A press on the canvas
    await page.locator(".oc-head .oc-ib").click();
    await page.locator(".oc-left:not(.is-collapsed)").waitFor();
    await page.mouse.click(w - 40, h / 2);
    await page.locator(".oc-left.is-collapsed").waitFor();
  }
  assert.deepEqual(env.errors, []);
});

test("a wide window keeps its remembered choice; a choice at pane width lasts for the tab and leaves the wide one alone", async () => {
  let page = await fresh(1440, 900);
  assert.equal(await leftOpen(page), true, "wide, first visit: open as before");
  await page.locator(".oc-head .oc-ib").click(); // a deliberate close at a wide window
  await wait(500);
  page = await fresh(1440, 900, { keep: true });
  assert.equal(await leftOpen(page), false, "the wide choice is remembered");
  await page.locator(".oc-head .oc-ib").click(); // open again at wide
  await wait(500);
  // The pane narrows: the card rests; widening brings back the wide choice
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.locator(".oc-left.is-collapsed").waitFor();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator(".oc-left:not(.is-collapsed)").waitFor();
  // A reload at pane width starts at rest; opening it there is kept for this tab only
  page = await fresh(1100, 800, { keep: true });
  assert.equal(await leftOpen(page), false);
  await page.locator(".oc-head .oc-ib").click();
  await wait(500);
  page = await fresh(1100, 800, { keep: true, esc: false });
  assert.equal(await leftOpen(page), true, "this tab's pane choice");
  // The view state saved per canvas (the entry with a view in it)
  const saved = await page.evaluate(() => Object.values(localStorage).flatMap((v) => { try { const o = JSON.parse(v); return o && typeof o === "object" && "view" in o ? [o] : []; } catch { return []; } }));
  assert.ok(saved.length && saved.every((s) => s.left === true && s.leftPane === undefined), `localStorage keeps only the wide choice ${JSON.stringify(saved)}`);
  assert.deepEqual(env.errors, []);
});

test("the shapes and Insert image fold into one button that shows the tool in use; shortcuts still pick them", async () => {
  let page = await fresh(1200, 800);
  const fold = page.getByRole("button", { name: "Shapes" });
  assert.equal(await fold.count(), 1, "one Shapes button");
  assert.equal(await page.getByRole("radio", { name: /^Rectangle/ }).count(), 0, "no shape radios in the dock");
  assert.equal(await page.getByRole("button", { name: "Insert image" }).count(), 0);
  const icon = () => page.locator(".oc-dock .oc-fold svg").first().innerHTML();
  const rest = await icon();
  await page.locator(".canvas").focus();
  await page.keyboard.press("o");
  await page.locator(".oc-fold.on").waitFor();
  const oval = await icon();
  assert.notEqual(oval, rest, "the oval shows on the fold");
  await page.keyboard.press("r");
  assert.equal(await icon(), rest, "R: the rectangle");
  await fold.click();
  const menu = page.getByRole("menu");
  await menu.getByRole("menuitem", { name: /Insert image/ }).waitFor();
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  page = await fresh(1201, 800);
  assert.equal(await page.getByRole("radio", { name: /^Rectangle/ }).count(), 0, "wider too: one Shapes button (Claude Design's arrangement)");
  assert.deepEqual(env.errors, []);
});

test("clean view: ⇧⌘\\ or the zoom menu hides the app bar, the cards and the dock; Esc, the key again or the handle bring them back", async () => {
  const page = await fresh(1440, 900);
  const chrome = ".oc-left, .oc-right, .oc-nav, .oc-dock";
  assert.equal(await shown(page, chrome), 4);
  await page.keyboard.press("Meta+Shift+Backslash");
  assert.equal(await shown(page, chrome), 0, "only the canvas");
  assert.equal(await shown(page, ".canvas-hint"), 0);
  const handle = page.getByRole("button", { name: "Show tools" });
  await handle.waitFor();
  assert.equal(await page.locator('[role="status"]').filter({ hasText: "Clean view" }).count(), 1, "said to screen readers");
  await page.keyboard.press("Escape");
  assert.equal(await shown(page, chrome), 4, "Esc brings them back");
  await page.keyboard.press("Meta+Shift+Backslash");
  await page.keyboard.press("Meta+Shift+Backslash");
  assert.equal(await shown(page, chrome), 4, "the key toggles");
  await page.keyboard.press("Meta+Shift+Backslash");
  await handle.click();
  assert.equal(await shown(page, chrome), 4, "the handle");
  // Zoom menu › Clean view; the app bar goes with the rest
  await page.locator(".oc-zoom-btn").click();
  await page.getByRole("menuitemcheckbox", { name: /Clean view/ }).click();
  assert.equal(await shown(page, chrome), 0);
  assert.equal(await page.locator(".oc-appbar").count(), 0, "the app bar too");
  assert.deepEqual(await page.locator(".canvas").boundingBox(), { x: 0, y: 0, width: 1440, height: 900 }, "the canvas takes the window");
  // ⌘\ is the right panel's toggle now: open, then back to its card; the dock stays
  await page.keyboard.press("Escape");
  await page.keyboard.press("Meta+Backslash");
  await page.locator(".oc-right:not(.is-rest)").waitFor();
  assert.equal(await shown(page, ".oc-dock"), 1);
  await page.keyboard.press("Meta+Backslash");
  await page.locator(".oc-right.is-rest").waitFor();
  // Not kept across a reload
  await page.keyboard.press("Meta+Shift+Backslash");
  await page.reload();
  await page.locator(".oc-dock").waitFor();
  assert.deepEqual(env.errors, []);
});

test("a past-tense tag rests as a dot after the title and opens in full on hover and selection; a live tag stays in full", async () => {
  const page = await fresh(1440, 900);
  await page.keyboard.press("Shift+Digit1");
  const orig = await env.read("screens/scr-15.html");
  await env.write("screens/scr-15.html", orig.replace(">채팅<", ">Chats<"));
  const tag = page.locator('.board[data-file="scr-15.html"] .act-tag');
  await tag.waitFor({ state: "attached", timeout: 8000 });
  await page.mouse.move(720, 2);
  await wait(300);
  const words = tag.locator(".act-tag-text");
  assert.equal(await tag.textContent(), "Outside Easel · now · 1 change", "the words stay in the tag (and the accessibility tree)");
  assert.ok((await words.boundingBox()).width <= 1, "at rest the words are clipped");
  const label = page.locator('.board[data-file="scr-15.html"] .board-label');
  assert.equal(Math.round((await label.boundingBox()).height), 28, "one row: the title and the dot");
  const t = await label.locator(".board-title").boundingBox();
  const d = await tag.boundingBox();
  assert.ok(d.x >= t.x + t.width, "the dot after the title");
  assert.deepEqual(await page.locator(".board:not(.selected) .board-file").evaluateAll((els) => els.filter((e) => getComputedStyle(e).display !== "none" && getComputedStyle(e).opacity !== "0").length), 0, "no file name at rest");
  // Hover the board: the tag and the file name in full, the title where it was
  const frame = await page.locator('.board[data-file="scr-15.html"] .board-frame').boundingBox();
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2);
  await wait(200);
  assert.ok((await words.boundingBox()).width > 40, "hover: the words");
  const t2 = await label.locator(".board-title").boundingBox();
  assert.deepEqual([t2.x, t2.y], [t.x, t.y], "the title does not move");
  // Selected: in full too
  await page.mouse.move(720, 2);
  await pressLabel(page, "scr-15.html");
  await wait(200);
  await page.mouse.move(720, 2);
  assert.ok((await words.boundingBox()).width > 40, "selected: the words");
  await page.keyboard.press("Escape");
  // A live tag (an agent writing) stays in full at rest
  const el = await (await fetch(`${env.url}/api/element?f=scr-02.html&path=0`)).json();
  await fetch(`${env.url}/api/edit`, { method: "POST", headers: { "Content-Type": "application/json", "X-Easel-Agent": "Claude Code" }, body: JSON.stringify({ file: "scr-02.html", op: "setAttr", path: "0", hash: el.hash, name: "data-x", value: "1" }) });
  const live = page.locator('.board[data-file="scr-02.html"] .occ-tag');
  await live.waitFor();
  await page.mouse.move(720, 2);
  await wait(300);
  assert.ok((await live.locator(".act-tag-text").boundingBox()).width > 40, "the live tag keeps its words");
  await env.write("screens/scr-15.html", orig);
  assert.deepEqual(env.errors, []);
});

test("no hint at rest: the first run's hints show once and go after 8 seconds; a later visit has none", async () => {
  const page = await fresh(1440, 900, { esc: false });
  await page.locator(".canvas-hint.oc-first").waitFor();
  await page.locator(".canvas-hint").waitFor({ state: "detached", timeout: 12000 });
  await page.reload();
  await page.locator(".oc-dock").waitFor();
  await wait(1500);
  assert.equal(await page.locator(".canvas-hint").count(), 0, "a later visit");
  assert.equal(await page.getByRole("menuitemcheckbox", { name: /Canvas hints/ }).count(), 0);
  assert.deepEqual(env.errors, []);
});

test("the page switcher: the current page beside the project, also at rest; switch, New page, rename from ⋯, keys; the list stays in step", async () => {
  // One page: the switcher shows it (Main, no count) and New page
  let page = await fresh(1000, 900);
  assert.equal((await page.locator(".oc-page").textContent()).trim(), "Main", "a one-page canvas shows its one page");
  assert.equal(await page.locator(".oc-pcount").count(), 0, "no count for one page");
  await page.locator(".oc-page").click();
  await page.getByRole("menuitem", { name: "New page" }).waitFor();
  await page.keyboard.press("Escape");
  for (const name of ["Flows", "Proposals"]) assert.equal((await env.api("POST", "/api/pages", { action: "add", name })).status, 200);
  page = await fresh(1000, 900);
  assert.equal(await leftOpen(page), false, "the card at rest");
  const sw = page.locator(".oc-page");
  assert.equal((await page.locator(".oc-pcount").textContent()).trim(), "3", "the page count before the name");
  const first = (await env.api("GET", "/api/board")).body.board.pages[0].name;
  assert.equal((await sw.locator(".oc-page-name").textContent()).trim(), first);
  // Switch from the menu
  await sw.click();
  const menu = page.getByRole("menu", { name: "Pages" });
  await menu.waitFor();
  assert.deepEqual(await menu.getByRole("menuitemcheckbox").evaluateAll((els) => els.map((e) => [e.textContent.trim(), e.getAttribute("aria-checked")])), [[first, "true"], ["Flows", "false"], ["Proposals", "false"]]);
  await menu.getByRole("menuitemcheckbox", { name: "Proposals" }).click();
  await page.waitForFunction(() => document.querySelector(".oc-page .oc-page-name")?.textContent.trim() === "Proposals");
  // The open card's list shows the same page
  await page.locator(".oc-head .oc-ib").click();
  assert.equal((await page.locator('.left-pages [role="tab"][aria-selected="true"]').textContent()).includes("Proposals"), true);
  await page.locator('.left-pages [role="tab"]', { hasText: "Flows" }).click();
  await page.waitForFunction(() => document.querySelector(".oc-page .oc-page-name")?.textContent.trim() === "Flows");
  await page.keyboard.press("Escape");
  // Keys: ↓ to the first page, Enter
  await sw.click();
  await menu.waitFor();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.waitForFunction((n) => document.querySelector(".oc-page .oc-page-name")?.textContent.trim() === n, first);
  // Rename from the row's ⋯ (→ opens it from the keyboard)
  await sw.click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await page.getByRole("menu", { name: "Flows" }).getByRole("menuitem", { name: "Rename" }).click();
  await page.getByRole("dialog").locator("input").fill("User flows");
  await page.keyboard.press("Enter");
  for (let i = 0; i < 50 && !(await env.api("GET", "/api/board")).body.board.pages.some((p) => p.name === "User flows"); i++) await wait(100);
  await sw.click();
  await menu.getByRole("menuitemcheckbox", { name: "User flows" }).waitFor();
  await page.keyboard.press("Escape");
  // New page from the menu: it becomes the current page
  await sw.click();
  await page.getByRole("menuitem", { name: "New page" }).click();
  await page.getByRole("dialog").locator("input").fill("Archive");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector(".oc-page .oc-page-name")?.textContent.trim() === "Archive");
  assert.deepEqual((await env.api("GET", "/api/board")).body.board.pages.map((p) => p.name), [first, "User flows", "Proposals", "Archive"]);
  // Narrow and phone widths: the resting header keeps 8px from the resting inspector (beside it, or under it at the last fold)
  for (const w of [400, 440, 600]) {
    page = await fresh(w, 760);
    const l = await page.locator(".oc-left").boundingBox();
    const r = await page.locator(".oc-right").boundingBox();
    assert.ok(l.x + l.width + 8 <= r.x + 0.5 || l.y + l.height + 8 <= r.y + 0.5, `${w}: ${l.x + l.width}×${l.y + l.height} vs ${r.x}×${r.y}`);
    assert.ok(await sw.isVisible(), `${w}: the page shows`);
  }
  assert.deepEqual(env.errors, []);
});

test("1000 wide: the open column's contents end 8px above the context line; the dock and the element toolbar keep their place", async () => {
  const page = await fresh(1000, 900);
  await pressLabel(page, "scr-32.html");
  await page.keyboard.press("Shift+Digit2");
  await wait(600);
  const at = await pointOf(page, "scr-32.html", "a.btn");
  await page.mouse.click(at.x, at.y);
  const bar = page.getByRole("toolbar", { name: "Element" });
  await bar.waitFor();
  await page.locator(".oc-right:not(.is-rest)").waitFor();
  await wait(300);
  const b = await bar.boundingBox();
  const r = await page.locator(".oc-right").boundingBox();
  // the column runs to the window's foot; its contents end 8px above the toolbar, which floats over its foot
  const pad = await page.locator(".oc-right").evaluate((e) => parseFloat(getComputedStyle(e).paddingBottom));
  assert.equal(r.y + r.height, 900, "to the window's foot");
  assert.ok(900 - pad <= b.y - 8 + 0.5, `the column's contents end ${900 - pad}, the toolbar starts ${b.y}`);
  const d = await page.locator(".oc-dock").boundingBox();
  assert.ok(Math.abs(d.x + d.width / 2 - 500) <= 1, "the dock stays centred on the window");
  assert.ok(Math.abs(b.x + b.width / 2 - 500) <= 1, "so does the toolbar");
  assert.deepEqual(env.errors, []);
});
