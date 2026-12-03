// AI-generated with Claude Code, 2026-11-30
// The right card at pane width (1200 or less), driven like a user. At rest it is the 36 px top-right card; since 2026-12-02 (actions on
// the element) a pick leaves it at rest and the panel toggle opens it, AI's Conversation opens the AI panel, a comment's text (and a
// pin) its thread. Open, it is the column (2026-12-01): flush right under the app bar, 335 wide, roomy, no transition.
// One gesture puts it back: Esc or a press on the empty canvas (a pan or a zoom no longer, 2026-12-02); a press on a board or an element keeps
// Properties (it follows the pick) but puts away the request list and a thread; a wheel never does while a field in it has focus.
// The AI panel lists the requests first, the line to say once while one waits, the setting as one line at the foot. A board's
// waiting tag keeps its count on a narrow label. Resting bars are the same at every width since 2026-11-30.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { openBoard, openConversation, pointOf, startEnv, wait } from "./helpers.mjs";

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

test("pane width: a pick leaves the column closed; the toggle opens Properties at once; it follows the next pick; Esc puts it back", async () => {
  for (const [w, h] of [[835, 829], [990, 940], [1200, 800]]) {
    const page = await fresh(w, h);
    assert.equal(await isRest(page), true, `${w}: at rest`);
    assert.equal(Math.round((await card(page).boundingBox()).height), 36, "the 36 px top-right card");
    await pickHeading(page);
    await wait(300);
    assert.equal(await isRest(page), true, `${w}: a pick leaves it closed`);
    await page.locator(".oc-ptoggle").click();
    assert.equal(await isRest(page), false, `${w}: the toggle opens it`);
    await page.locator(".oc-right .oc-tabs").waitFor();
    const r = await card(page).boundingBox();
    // As tall as it needs, down to 8px above the context line (the dock and the line above it keep their place)
    const ctx = (await page.locator(".etb").boundingBox()).y;
    // A column flush right from under the app bar: to the window's foot, or 8px above the context line where the dock reaches under it
    assert.deepEqual([r.x + r.width, r.y, r.width], [w, 0, 335], `${w}: flush right, from the window's top, 335 wide`);
    assert.equal(r.y + r.height, h, `${w}: to the window's foot (the dock and the context line float over it at ${ctx})`);
    // Roomy inside: the wide window's padding and rows
    const pad = await page.locator(".oc-right .pp-scroll").evaluate((e) => getComputedStyle(e).paddingLeft);
    assert.equal(pad, "16px", "16 px padding");
    assert.equal(await page.locator(".oc-right .pp-actions").evaluate((e) => e.getBoundingClientRect().height), 48, "a 48 px footer");
    assert.equal(await card(page).evaluate((e) => getComputedStyle(e).transitionDuration), "0s", "opens at once");
    const name = await page.locator(".pp-name").innerText();
    // The next pick, from the column's layers (the toolbar, flipped under the heading near the top, sits over the links)
    await page.locator(".oc-right .layer", { hasText: "효돈 하우스농원" }).first().click();
    await wait(300);
    assert.equal(await isRest(page), false, `${w}: a pick on the board keeps it`);
    assert.notEqual(await page.locator(".pp-name").innerText(), name, "and it shows the new pick");
    // Esc at pane width: back to its header, the element still picked; a press on it does not open it again
    await page.locator(".canvas").focus();
    await page.keyboard.press("Escape");
    assert.equal(await isRest(page), true, "Esc");
    await page.locator(".etb").waitFor();
    await clickIn(page, 'a[href="scr-32.html"]');
    await wait(200);
    assert.equal(await isRest(page), true, "a press on what is picked leaves it closed");
    assert.equal(Math.round((await card(page).boundingBox()).height), 36);
  }
  assert.deepEqual(env.errors, []);
});

test("pane width: a wheel pan, a zoom or a drag pan leaves the column open (it is opened by hand, and put away by hand)", async () => {
  const page = await fresh(990, 940);
  await pickHeading(page);
  await page.locator(".oc-ptoggle").click();
  await page.mouse.move(200, 500);
  await page.mouse.wheel(0, 120);
  await wait(200);
  assert.equal(await isRest(page), false, "wheel pan");
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, 40);
  await page.keyboard.up("Control");
  await wait(200);
  assert.equal(await isRest(page), false, "wheel zoom");
  // A drag pan (middle button, then the hand tool) leaves it too
  await page.mouse.move(200, 600);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(260, 640, { steps: 4 });
  await page.mouse.up({ button: "middle" });
  await wait(200);
  assert.equal(await isRest(page), false, "middle-button pan");
  await page.keyboard.press("h");
  await page.mouse.move(200, 600);
  await page.mouse.down();
  await page.mouse.move(240, 620, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.press("v");
  await wait(200);
  assert.equal(await isRest(page), false, "hand-tool pan");
  // Put away by hand: the toggle
  await page.locator(".oc-ptoggle").click();
  assert.equal(await isRest(page), true);
  assert.deepEqual(env.errors, []);
});

test("pane width: the AI panel lists the requests first, the line to say once, the setting as one line; Esc and the AI button put it away", async () => {
  await env.api("POST", "/api/requests/settings", { mode: "host", intro: true });
  await env.api("POST", "/api/requests", { action: "create", file: F, path: "", text: "Tighter header", author: "Hyun" });
  const page = await fresh(835, 829);
  await openConversation(page);
  await page.locator(".req-panel.is-compact").waitFor();
  const r = await card(page).boundingBox();
  assert.equal(r.width, 335, "the same column");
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
  await page.locator(".canvas").focus();
  await page.keyboard.press("Escape");
  assert.equal(await isRest(page), true);
  // The conversation again, then the AI button puts it away
  await openConversation(page);
  await page.locator(".req-panel").waitFor();
  await page.locator(".oc-rhead .ask-ai").click();
  assert.equal(await isRest(page), true);
  assert.deepEqual(env.errors, []);
});

test("pane width: a comment's text opens its thread alone; a press on the canvas puts it away", async () => {
  const c = await env.api("POST", "/api/comments", { file: F, path: "", text: "Thread to read", author: "Mara" });
  assert.equal(c.status, 200);
  const page = await fresh(835, 829);
  await openBoard(page, env.url, F);
  assert.equal(await isRest(page), true, "the board's pick leaves the column closed");
  await page.locator(".oc-cmts-all").click(); // the comments: their own view in the column
  const text = page.locator(".c-open", { hasText: "Thread to read" });
  await text.scrollIntoViewIfNeeded();
  await text.click();
  await page.locator(".inspector.is-thread").waitFor();
  assert.equal(await page.locator(".pp-head, .board-opts").count(), 0, "the thread alone");
  assert.equal(await page.locator(".inspector.is-thread .oc-cmt-item").count(), 1, "one thread");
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

test("resting chrome at every width (headerless): no bar above the canvas, the two cards 36 at 12 from its edges, 8 apart at least, the dock 40 with 32 px buttons", async () => {
  for (const [w, hh] of [[835, 829], [990, 940], [1440, 900]]) {
    const page = await fresh(w, hh);
    await wait(400);
    const r = (sel) => page.locator(sel).first().evaluate((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; });
    assert.equal(await page.locator(".oc-appbar").count(), 0, `${w}: no bar above the canvas`);
    const [lx, ly, lw, lh] = await r(".oc-left .oc-head");
    assert.deepEqual([lx, ly, lh], [12, 12, 36], `${w}: the top-left card`);
    const [rx, ry, rw, rh] = await r(".oc-right");
    assert.deepEqual([w - (rx + rw), ry, rh], [12, 12, 36], `${w}: the top-right card`);
    assert.ok(lx + lw + 8 <= rx, `${w}: the two cards keep 8 apart (${lx + lw}, ${rx})`);
    const [, dy, , dh] = await r(".oc-dock");
    assert.deepEqual([dh, hh - (dy + dh)], [40, 12], `${w}: the dock`);
    assert.equal(await page.locator(".oc-rhead .share-btn").getAttribute("aria-label"), "Share");
    const btns = await page.locator(".oc-dock .icon-btn:not(.caret-btn)").evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect()).map((b) => [b.x, b.width, b.height]));
    assert.ok(btns.every(([, bw, bh]) => bh === 32 && bw >= 32), JSON.stringify(btns));
    const gaps = btns.slice(1).map(([x], i) => x - (btns[i][0] + btns[i][1]));
    assert.ok(gaps.every((g) => g >= 2), `gaps ${gaps}`);
  }
  // Wide: the toggle opens the full-height column with its tabs, the top-right card's controls where they were
  const page = await fresh(1440, 900);
  await wait(400);
  const zoomAt = await page.locator(".oc-zoom-btn").boundingBox();
  await pickHeading(page);
  await page.locator(".oc-ptoggle").click();
  await page.locator(".oc-right .oc-tabs").waitFor();
  assert.equal(Math.round((await card(page).boundingBox()).height), 900, "the column, full height");
  assert.deepEqual(await page.locator(".oc-zoom-btn").boundingBox(), zoomAt, "the zoom percent stays put");
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 120);
  await wait(200);
  assert.equal(await isRest(page), false, "wide: a pan leaves it open");
  assert.deepEqual(env.errors, []);
});
