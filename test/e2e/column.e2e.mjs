// AI-generated with Claude Code, 2026-12-01
// The right column (Claude Design parity, batch 5a). Open, the right card becomes a column flush to the window's right edge, full height
// under the app bar and 335 wide (always to the window's foot; where the centred dock reaches over it, the dock floats above the column's foot and the contents end above it). Its first row is the
// card's: the card's buttons stay where they were, the tabs Properties / Code / Tweaks take its left. With nothing picked Properties is
// the page's outline; Comments and AI are views of their own from the app bar, one thing at a time. The panel toggle, ⌘\ and Esc close
// it. Token check and Accessibility stay quiet until they have findings.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { openConversation, startEnv, wait } from "./helpers.mjs";

let env;
before(async () => (env = await startEnv()));
after(async () => env?.close());

async function fresh(page, url, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(url);
  await page.evaluate(() => (sessionStorage.clear(), localStorage.clear(), localStorage.setItem("design-canvas:hint", JSON.stringify({ picks: 2, edits: 2, sessions: 3 }))));
  await page.goto(url);
  await page.locator(".board iframe").first().waitFor();
  await wait(1600);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await wait(300);
}
const box = async (page, q) => { const r = await page.locator(q).first().boundingBox(); return [r.x, r.y, r.width, r.height].map(Math.round); };

test("the toggle opens the column: flush right under the app bar, 335 wide; the card's buttons stay; the page outline with nothing picked", async () => {
  const { page, url } = env;
  for (const [w, h] of [[1440, 900], [835, 829]]) {
    await fresh(page, url, w, h);
    const buttons = await box(page, ".oc-ptoggle");
    await page.locator(".oc-ptoggle").click();
    await page.locator(".oc-right.is-col").waitFor();
    const [x, y, cw, ch] = await box(page, ".oc-right");
    assert.deepEqual([x + cw, y, cw], [w, 0, 335], `${w}: flush right, from the window's top`);
    assert.equal(y + ch, h, `${w}: to the window's foot, always`);
    const dock = await box(page, ".oc-dock");
    if (dock[0] + dock[2] > w - 335) {
      // the dock floats over the column's foot; the column's contents end above it
      const pad = await page.locator(".oc-right").evaluate((e) => parseFloat(getComputedStyle(e).paddingBottom));
      assert.ok(h - pad <= dock[1] - 8, `${w}: the contents end above the dock (${h - pad} vs ${dock[1]})`);
    }
    assert.deepEqual(await box(page, ".oc-ptoggle"), buttons, `${w}: the toggle stays where it was`);
    assert.deepEqual(await page.locator(".oc-right").getByRole("tab").allTextContents(), ["Properties", "Code", "Tweaks"]);
    // the outline: every board of the page, a row picks it
    const rows = page.locator(".page-outline .board-layer");
    assert.equal(await rows.count(), (await env.api("GET", "/api/board")).body.board.order.length);
    await rows.first().click();
    await page.locator(".board.selected").waitFor();
    await page.getByRole("heading", { name: "Position and size" }).waitFor();
    // the toggle closes it
    await page.locator(".oc-ptoggle").click();
    await page.locator(".oc-right.is-rest").waitFor();
  }
  assert.deepEqual(env.errors, []);
});

test("one thing at a time: Comments and AI are views of their own; Code and Tweaks show their empty states; Esc and ⌘\\ close", async () => {
  const { page, url } = env;
  await fresh(page, url, 1440, 900);
  await page.locator(".oc-cmts-all").click();
  await page.locator(".oc-col-title", { hasText: "Comments" }).waitFor();
  assert.equal(await page.locator(".oc-right").getByRole("tab").count(), 0, "no tabs in the comments view");
  await page.keyboard.press("Escape");
  await page.locator(".oc-right.is-rest").waitFor();
  await openConversation(page);
  await page.locator(".oc-col-title", { hasText: "AI" }).waitFor();
  await page.keyboard.press("Meta+Backslash");
  await page.locator(".oc-right.is-rest").waitFor();
  // a board: Code is for elements, Tweaks has none declared
  await page.locator(".oc-ptoggle").click();
  await page.locator(".page-outline .board-layer").first().click();
  await page.getByRole("tab", { name: "Code" }).click();
  await page.locator(".oc-col-empty", { hasText: "Pick an element" }).waitFor();
  await page.getByRole("tab", { name: "Tweaks" }).click();
  await page.locator(".oc-col-empty", { hasText: "No adjustable values" }).waitFor();
  // checks stay quiet without findings
  await page.getByRole("tab", { name: "Properties" }).click();
  assert.equal(await page.locator(".oc-right .pp-group-h", { hasText: "Checks" }).count(), 0);
  assert.deepEqual(env.errors, []);
});
