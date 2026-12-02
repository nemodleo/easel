// AI-generated with Claude Code, 2026-12-02
// Actions on the element: the element toolbar sits 8px above the picked element (below when there is no room above), kept inside the
// canvas area, and moves with the view. Its AI opens a composer at the element and sends without opening the column; the run's result
// comes back at the element with Undo. Its Comment opens the comment composer beside the element, the column stays closed. The
// top-right AI with nothing picked opens the same composer under its button. A pick never opens the column.
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";

import { startEnv, TOOL, wait } from "./helpers.mjs";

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
async function fresh(w = 1440, h = 900) {
  const { page, url } = env;
  await page.setViewportSize({ width: w, height: h });
  await page.goto("about:blank");
  await page.goto(url);
  await page.evaluate(() => {
    sessionStorage.clear();
    localStorage.clear();
    localStorage.setItem("design-canvas:hint", JSON.stringify({ picks: 2, edits: 2, sessions: 3 }));
    localStorage.setItem("design-canvas:agent", "claude");
  });
  await page.goto("about:blank");
  await page.goto(url);
  await page.locator(".board iframe").first().waitFor();
  await wait(1600);
  return page;
}
/** Picks the board, brings it into view, then picks the element at (fx, fy) of its frame */
async function pickIn(page, fx = 0.5, fy = 0.1) {
  await page.evaluate((f) => { const l = document.querySelector(`.board[data-file="${f}"] .board-label`); for (const t of ["pointerdown", "pointerup"]) l.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1 })); }, F);
  await page.keyboard.press("Shift+Digit2");
  await wait(600);
  const bb = await box(page, `.board[data-file="${F}"] .board-frame`);
  await page.mouse.click(bb.x + bb.width * fx, bb.y + bb.height * fy);
  await page.locator(".etb.oc-anchored").waitFor();
  await wait(300);
}
/** The picked element's box on screen: its selection outline */
const picked = async (page) => {
  const b = await page.locator(`.board[data-file="${F}"] .overlay .sel`).first().boundingBox();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};
const ABOVE = 28; // 8 over the element's move tab (20)
const BELOW = 12;

test("the toolbar sits 8 above the element, moves with zoom, flips below near the top, stays inside the canvas; the column stays closed", async () => {
  for (const w of [1440, 835]) {
    const page = await fresh(w, 900);
    await page.locator(".board iframe").first().waitFor();
    await pickIn(page, 0.3, 0.06); // the title
    assert.equal(await page.locator(".oc-right.is-rest").count(), 1, `${w}: a pick does not open the column`);
    const el = await picked(page);
    const bar = await box(page, ".etb.oc-anchored");
    if (el.y - ABOVE - bar.height >= 56) assert.ok(Math.abs(bar.y + bar.height - (el.y - ABOVE)) <= 1.5, `${w}: 8 over the move tab (${bar.y + bar.height} vs ${el.y})`);
    else assert.ok(bar.y >= el.y + el.h + BELOW - 1.5, `${w}: below when there is no room above`);
    assert.ok(bar.x >= 12 - 0.5 && bar.x + bar.width <= w - 12 + 0.5, `${w}: inside the canvas area`);
    assert.ok(bar.y >= 56 - 0.5, `${w}: under the top cards`);
    // Zoom in: it moves with the element in the same frame
    await page.keyboard.press("Meta+Equal");
    await wait(500);
    const el2 = await picked(page);
    const bar2 = await box(page, ".etb.oc-anchored");
    const above = Math.abs(bar2.y + bar2.height - (el2.y - ABOVE)) <= 1.5;
    const below = Math.abs(bar2.y - (el2.y + el2.h + BELOW)) <= 1.5;
    const pinned = Math.abs(bar2.y - 56) <= 1.5 || Math.abs(bar2.y + bar2.height - (900 - (12 + 40 + 8))) <= 1.5;
    assert.ok(above || below || pinned, `${w}: follows the zoom (${JSON.stringify(bar2)} vs ${JSON.stringify(el2)})`);
    // Pan the element to the top: the toolbar goes below it
    await page.mouse.move(w / 2, 450);
    await page.mouse.wheel(0, el2.y - 70);
    await wait(500);
    const el3 = await picked(page);
    const bar3 = await box(page, ".etb.oc-anchored");
    if (el3.y - ABOVE - bar3.height < 56 && el3.y + el3.h + BELOW + bar3.height <= 900 - 60) assert.ok(Math.abs(bar3.y - (el3.y + el3.h + BELOW)) <= 1.5, `${w}: flipped below (${bar3.y} vs ${el3.y + el3.h})`);
    assert.ok(bar3.y >= 56 - 0.5, `${w}: never under the top cards`);
  }
  assert.deepEqual(env.errors, []);
});

test("the toolbar's AI asks at the element: the composer there, Enter sends, the column stays closed, the result comes back with Undo", async () => {
  const page = await fresh(1440, 900);
  await pickIn(page, 0.3, 0.06);
  const bar = await box(page, ".etb.oc-anchored");
  await page.locator(".etb.oc-anchored").getByRole("button", { name: "Ask AI" }).click();
  const ask = page.getByRole("dialog", { name: "Ask AI" });
  await ask.waitFor();
  const a = await ask.boundingBox();
  const el = await picked(page);
  assert.ok(Math.abs(a.y + a.height - (el.y - ABOVE)) <= 1.5 || Math.abs(a.y - (el.y + el.h + BELOW)) <= 1.5 || Math.abs(a.y - 56) <= 1.5, `at the element (${a.y}, ${a.height} vs ${el.y}, ${bar.y})`);
  assert.equal(await ask.locator("select, .chat-suggest, .agent-btn").count(), 0, "no pickers, no suggestions");
  await ask.getByRole("textbox").fill("Make the title bigger");
  await ask.getByRole("textbox").press("Shift+Enter");
  assert.match(await ask.getByRole("textbox").inputValue(), /\n$/, "Shift+Enter is a new line");
  await ask.getByRole("textbox").press("Enter");
  await ask.waitFor({ state: "detached" });
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1, "the column stays closed");
  const result = page.getByRole("status", { name: "AI result" });
  await result.waitFor({ timeout: 20000 });
  assert.match(await result.textContent(), /Fixing the scr-02 title\./);
  assert.ok(await env.read(`screens/${F}`).then((t) => t.includes('data-ai="1"')), "the agent changed the board");
  await result.getByRole("button", { name: "Undo" }).click();
  await result.getByRole("button", { name: "Undone" }).waitFor();
  assert.ok(await env.read(`screens/${F}`).then((t) => !t.includes('data-ai="1"')), "Undo takes the change back");
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1);
  assert.deepEqual(env.errors, []);
});

test("Esc closes the composer; the toolbar's Comment opens the comment composer beside the element, not the column", async () => {
  const page = await fresh(835, 829);
  await pickIn(page, 0.3, 0.06);
  await page.locator(".etb.oc-anchored").getByRole("button", { name: "Ask AI" }).click();
  await page.getByRole("dialog", { name: "Ask AI" }).getByRole("textbox").press("Escape");
  await page.getByRole("dialog", { name: "Ask AI" }).waitFor({ state: "detached" });
  await page.locator(".etb.oc-anchored").waitFor();
  await page.locator(".etb.oc-anchored").getByRole("button", { name: "Comment" }).click();
  const c = page.locator(".cmt-composer");
  await c.waitFor();
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1, "the column stays closed");
  await c.locator("textarea").fill("Too loud");
  await c.getByRole("button", { name: "Comment" }).click();
  await c.waitFor({ state: "detached" });
  const list = (await env.api("GET", "/api/comments")).body;
  assert.ok(JSON.stringify(list).includes("Too loud"), "the comment is saved on the element");
  assert.deepEqual(env.errors, []);
});

test("the top-right AI with nothing picked: the composer under the button for the boards in view; Conversation opens the column's AI view", async () => {
  const page = await fresh(1440, 900);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  const btn = await box(page, ".oc-rhead .ask-ai");
  await page.locator(".oc-rhead .ask-ai").click();
  const ask = page.getByRole("dialog", { name: "Ask AI" });
  await ask.waitFor();
  const a = await ask.boundingBox();
  assert.ok(Math.abs(a.y - Math.max(btn.y + btn.height + 8, 56)) <= 1.5, `under the button and its card (${a.y} vs ${btn.y + btn.height})`);
  assert.ok(a.x + a.width <= 1440 - 12 + 0.5, "inside the window");
  assert.match(await ask.textContent(), /boards? in view/);
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1);
  await ask.getByRole("button", { name: "Conversation" }).click();
  await page.getByRole("textbox", { name: "Message to AI" }).waitFor();
  assert.equal(await page.locator(".oc-right.is-col").count(), 1, "the conversation is in the column");
  assert.equal(await page.locator(".oc-right .agent-btn").count(), 0, "agent and model are in the project menu");
  assert.deepEqual(env.errors, []);
});

test("the project menu picks the agent and the model", async () => {
  const page = await fresh(1440, 900);
  await page.locator(".oc-head .oc-project").click();
  await page.getByRole("menuitem", { name: /^AI agent: / }).click();
  await page.locator(".oc-agent-menu").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".oc-head .oc-project").click();
  await page.getByRole("menuitem", { name: /^Model: / }).click();
  const d = page.getByRole("dialog");
  await d.locator("input").fill("sonnet");
  await page.keyboard.press("Enter");
  await page.locator(".oc-head .oc-project").click();
  await page.getByRole("menuitem", { name: "Model: sonnet" }).waitFor();
  await page.keyboard.press("Escape");
  assert.deepEqual(env.errors, []);
});
