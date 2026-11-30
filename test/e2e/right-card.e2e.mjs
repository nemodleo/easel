// AI-generated with Claude Code, 2026-11-30
// The right card at pane width (1200 or less), driven like a user. At rest it is a compact 40 px header; a pick opens Properties at
// once (no extra step), a press on what is already picked opens it again, AI opens the AI panel, a comment's text (and, after #37, a
// pin) its thread. Open, it is roomy: rows and padding as in a wide window, as tall as what it shows up to the window, no transition.
// One gesture puts it back: Esc, a press on the empty canvas, a pan or a wheel pan or zoom; a press on a board or an element keeps
// Properties (it follows the pick) but puts away the request list and a thread; a wheel never does while a field in it has focus.
// The AI panel lists the requests first, the line to say once while one waits, the setting as one line at the foot. A board's
// waiting tag keeps its count on a narrow label. Bars are a step more compact (40); wide windows are as before.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { openBoard, pointOf, startEnv, wait } from "./helpers.mjs";

let env;
before(async () => (env = await startEnv()));
after(async () => env?.close());

const F = "scr-02.html";
async function fresh(w, h) {
  const { page, url } = env;
  await page.setViewportSize({ width: w, height: h });
  await page.goto(url);
  await page.evaluate(() => (sessionStorage.clear(), localStorage.clear(), localStorage.setItem("design-canvas:hint", JSON.stringify({ picks: 2, edits: 2, sessions: 3 }))));
  await page.goto(url);
  await page.locator(".board iframe").first().waitFor();
  await wait(1700);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  return page;
}
const card = (page) => page.locator(".oc-right");
const isRest = async (page) => (await card(page).getAttribute("class")).includes("is-rest");
async function pickHeading(page) {
  await openBoard(page, env.url, F);
  const at = await pointOf(page, F, "h1");
  await page.mouse.click(at.x, at.y);
  await page.locator(".etb").waitFor();
}

const clickIn = async (page, sel) => {
  const at = await pointOf(page, F, sel);
  await page.mouse.click(at.x, at.y);
};

test("pane width: a pick opens Properties at once, roomy and as tall as it needs; it follows the next pick; Esc and the empty canvas put it back", async () => {
  for (const [w, h] of [[835, 829], [990, 940], [1200, 800]]) {
    const page = await fresh(w, h);
    assert.equal(await isRest(page), true, `${w}: at rest`);
    assert.equal(Math.round((await card(page).boundingBox()).height), 32, "a 32 px header");
    await pickHeading(page);
    assert.equal(await isRest(page), false, `${w}: the pick opened it, no extra step`);
    await page.locator(".oc-right .oc-tabs").waitFor();
    const r = await card(page).boundingBox();
    // As tall as it needs, down to 8px above the context line (the dock and the line above it keep their place)
    const ctx = (await page.locator(".etb").boundingBox()).y;
    assert.ok(r.height > 0.5 * h && r.y + r.height <= ctx - 8 + 0.5, `${w}: ${r.height} tall, ends ${r.y + r.height} above the context line at ${ctx}`);
    // Roomy inside: the wide window's padding and rows
    const pad = await page.locator(".oc-right .pp-scroll").evaluate((e) => getComputedStyle(e).paddingLeft);
    assert.equal(pad, "16px", "16 px padding");
    assert.equal(await page.locator(".oc-right .pp-actions").evaluate((e) => e.getBoundingClientRect().height), 48, "a 48 px footer");
    assert.equal(await card(page).evaluate((e) => getComputedStyle(e).transitionDuration), "0s", "opens at once");
    const name = await page.locator(".pp-name").innerText();
    await clickIn(page, "a");
    await wait(300);
    assert.equal(await isRest(page), false, `${w}: a pick on the board keeps it`);
    assert.notEqual(await page.locator(".pp-name").innerText(), name, "and it shows the new pick");
    // Esc: back to its header, the element still picked; a press on it opens it again
    await page.locator(".canvas").focus();
    await page.keyboard.press("Escape");
    assert.equal(await isRest(page), true, "Esc");
    await page.locator(".etb").waitFor();
    await clickIn(page, "a");
    await wait(200);
    assert.equal(await isRest(page), false, "a press on what is picked opens it again");
    // The empty canvas: back to the resting header
    await page.mouse.click(w / 2 - 200, h - 120);
    await wait(200);
    assert.equal(await isRest(page), true, "a press on the empty canvas");
    assert.equal(Math.round((await card(page).boundingBox()).height), 32);
  }
  assert.deepEqual(env.errors, []);
});

test("pane width: a wheel pan or zoom puts the card away, except while a field in it has focus", async () => {
  const page = await fresh(990, 940);
  await pickHeading(page);
  await page.mouse.move(200, 500);
  await page.mouse.wheel(0, 120);
  await wait(200);
  assert.equal(await isRest(page), true, "wheel pan");
  await clickIn(page, "h1");
  await wait(200);
  assert.equal(await isRest(page), false);
  await page.mouse.move(200, 500);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, 40); // zoom out a little, the heading stays in view
  await page.keyboard.up("Control");
  await wait(200);
  assert.equal(await isRest(page), true, "wheel zoom");
  await clickIn(page, "h1");
  await wait(200);
  await page.locator(".oc-right .pp-row input").first().focus();
  await page.mouse.move(200, 500);
  await page.mouse.wheel(0, 120);
  await wait(200);
  assert.equal(await isRest(page), false, "a field in the card has focus: it stays");
  assert.deepEqual(env.errors, []);
});

test("pane width: the AI panel lists the requests first, the line to say once, the setting as one line; a press on a board shows that board's Properties", async () => {
  await env.api("POST", "/api/requests/settings", { mode: "host", intro: true });
  await env.api("POST", "/api/requests", { action: "create", file: F, path: "", text: "Tighter header", author: "Hyun" });
  const page = await fresh(835, 829);
  await page.locator(".ask-ai").click();
  await page.locator(".req-panel.is-compact").waitFor();
  const r = await card(page).boundingBox();
  assert.ok(r.height < 360, `short: ${r.height}`);
  assert.equal(await card(page).getByRole("radio").count(), 0, "no radios at rest");
  assert.equal(await page.locator(".req-say1").count(), 1, "the line to say, once");
  const line = page.locator(".req-line");
  assert.equal(await line.getAttribute("aria-expanded"), "false");
  assert.match(await line.innerText(), /Requests go to\s*your agent/);
  // The list comes before the setting line
  const listY = (await page.locator(".req-list").boundingBox()).y;
  assert.ok(listY < (await line.boundingBox()).y);
  await line.click();
  assert.equal(await card(page).getByRole("radio").count(), 2, "the setting card opens from the line");
  await line.click();
  // A press on a board: the list goes, that board's Properties shows (one action, one result)
  const f = await page.locator(`.board[data-file="${F}"] .board-frame`).boundingBox();
  await page.mouse.click(Math.min(f.x + 20, 500), Math.min(f.y + 20, 600));
  await wait(300);
  assert.equal(await page.locator(".req-panel").count(), 0);
  assert.equal(await isRest(page), false);
  await page.keyboard.press("Escape");
  assert.equal(await isRest(page), true);
  // AI again, then the AI button puts it away
  await page.locator(".ask-ai").click();
  await page.locator(".req-panel").waitFor();
  await page.locator(".ask-ai").click();
  assert.equal(await isRest(page), true);
  assert.deepEqual(env.errors, []);
});

test("pane width: a comment's text opens its thread alone; a press on the canvas puts it away", async () => {
  const c = await env.api("POST", "/api/comments", { file: F, path: "", text: "Thread to read", author: "Mara" });
  assert.equal(c.status, 200);
  const page = await fresh(835, 829);
  await openBoard(page, env.url, F);
  assert.equal(await isRest(page), false, "the board's pick opened Properties");
  const text = page.locator(".c-open", { hasText: "Thread to read" });
  await text.scrollIntoViewIfNeeded();
  await text.click();
  await page.locator(".inspector.is-thread").waitFor();
  assert.equal(await page.locator(".pp-head, .board-opts").count(), 0, "the thread alone");
  const r = await card(page).boundingBox();
  assert.ok(r.height < 400, `as tall as the thread: ${r.height}`);
  await page.locator(".canvas").focus();
  await page.keyboard.press("Escape");
  assert.equal(await isRest(page), true);
  assert.deepEqual(env.errors, []);
});

test("a waiting tag on a narrow board label keeps its icon and count; hover brings the words back", async () => {
  const { page, url } = env;
  await page.setViewportSize({ width: 835, height: 829 });
  // A saved view at 20%: the board's label is 78 px wide
  await page.evaluate(() => (sessionStorage.clear(), localStorage.clear(), localStorage.setItem("design-canvas:fixture", JSON.stringify({ view: { x: 100, y: 160, zoom: 0.2 } }))));
  await page.goto(url);
  await page.locator(`.board[data-file="${F}"] .req-tag`).waitFor();
  const z = async () => (await page.locator(`.board[data-file="${F}"] .board-label`).boundingBox()).width;
  await page.mouse.move(400, 4);
  await wait(300);
  const tag = page.locator(`.board[data-file="${F}"] .req-tag`);
  assert.ok((await tag.locator(".req-tag-n").isVisible()), `the count shows at ${await z()} px`);
  assert.ok((await tag.locator(".act-tag-text").boundingBox()).width <= 1, "the words are clipped (still read by assistive tech)");
  assert.equal(await tag.locator(".act-tag-text").textContent(), "1 waiting");
  const f = await page.locator(`.board[data-file="${F}"] .board-frame`).boundingBox();
  await page.mouse.move(f.x + f.width / 2, f.y + f.height / 2);
  await wait(200);
  assert.ok((await tag.locator(".act-tag-text").boundingBox()).width > 20, "hover: the words");
  assert.equal(await tag.locator(".req-tag-n").isVisible(), false);
  await env.api("POST", "/api/requests/settings", { mode: "chat" });
  assert.deepEqual(env.errors, []);
});

test("compact resting bars at pane width: the top cards 32 and hugging their content, the dock 36 with 28 px buttons 4 apart; wide windows as before", async () => {
  let page = await fresh(835, 829);
  const h = (sel) => page.locator(sel).first().evaluate((e) => e.getBoundingClientRect().height);
  assert.equal(await h(".oc-left .oc-head"), 32);
  assert.equal(await h(".oc-right"), 32);
  assert.equal(await h(".oc-dock"), 36);
  assert.ok((await page.locator(".oc-left").boundingBox()).width < 240, "the left header hugs its content");
  assert.ok((await page.locator(".oc-right").boundingBox()).width < 200, "so does the right one, Share as its icon");
  assert.equal(await page.locator(".oc-rhead .share-btn").getAttribute("aria-label"), "Share");
  const btns = await page.locator(".oc-dock .icon-btn:not(.caret-btn)").evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect()).map((r) => [r.x, r.width, r.height]));
  assert.ok(btns.every(([, w, hh]) => hh >= 28 && w >= 28), JSON.stringify(btns));
  const gaps = btns.slice(1).map(([x], i) => x - (btns[i][0] + btns[i][1]));
  assert.ok(gaps.every((g) => g >= 4), `gaps ${gaps}`);
  // Wide: as before, and a pick opens the full-height card with its tabs
  page = await fresh(1440, 900);
  await wait(400); // the card's height settles (180ms) after Esc lets go of the first-run pick
  assert.equal(await h(".oc-dock"), 48);
  assert.equal(await h(".oc-right"), 48);
  await pickHeading(page);
  await page.locator(".oc-right .oc-tabs").waitFor();
  assert.equal(Math.round((await card(page).boundingBox()).height), 900 - 24);
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 120);
  await wait(200);
  assert.equal(await isRest(page), false, "wide: a pan leaves it open");
  assert.deepEqual(env.errors, []);
});
