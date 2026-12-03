// AI-generated with Claude Code, 2026-11-30
// Resting bars keep their place; opened panels fit around them. At pane width the dock, the app bar's controls and both canvas cards'
// controls do not move by a pixel when the AI panel, the panel toggle or the comments list
// opens, when a pick opens Properties, when a thread opens, when the left card opens and closes, when the minimap is switched, or
// when clean view comes back.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { openBoard, pointOf, startEnv, wait } from "./helpers.mjs";

let env;
before(async () => (env = await startEnv()));
after(async () => env?.close());

const F = "scr-02.html";

test("pane width: the dock, the app bar and the two cards stay put through AI, Properties, a thread (list and pin), the left card, the minimap and clean view", async () => {
  await env.api("POST", "/api/comments", { file: F, path: "", text: "A thread", author: "Mara" });
  for (const [w, h] of [[835, 829], [990, 940]]) {
    const { page, url } = env;
    await page.setViewportSize({ width: w, height: h });
    await page.goto(url);
    await page.evaluate(() => (sessionStorage.clear(), localStorage.clear(), localStorage.setItem("design-canvas:hint", JSON.stringify({ picks: 2, edits: 2, sessions: 3 }))));
    await page.goto(url);
    await page.locator(".board iframe").first().waitFor();
    await wait(1700);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await wait(300);
    // The dock, the app bar's controls and both canvas cards' controls, each as drawn
    const dock = () =>
      page.evaluate(() =>
        [".oc-dock", ".oc-head .oc-project", ".oc-cmts", ".oc-rhead .ask-ai", ".oc-rhead .share-btn", ".oc-head .oc-ib", ".oc-page", ".oc-views", ".oc-play", ".oc-ptoggle", ".oc-zoom-btn"].map((q) => {
          const r = document.querySelector(q)?.getBoundingClientRect();
          return r ? `${q} ${r.x},${r.y},${r.width},${r.height}` : `${q} missing`;
        }),
      );
    const home = await dock();
    const seen = [];
    const check = async (label) => seen.push([label, await dock()]);
    await page.locator(".oc-rhead .ask-ai").click();
    await page.locator(".oc-ask").waitFor();
    await check("AI composer open");
    await page.locator(".oc-ask textarea").press("Escape");
    await page.locator(".oc-ask").waitFor({ state: "detached" });
    await check("AI composer closed");
    await page.locator(".oc-rhead .ask-ai").click();
    await page.locator(".oc-ask .oc-ask-history").click();
    await page.locator(".oc-right:not(.is-rest)").waitFor();
    await check("AI conversation open");
    await page.locator(".oc-rhead .ask-ai").click();
    await check("AI closed");
    await page.locator(".oc-ptoggle").click();
    await page.locator(".oc-right:not(.is-rest)").waitFor();
    await check("panel toggle on");
    await page.locator(".oc-ptoggle").click();
    await check("panel toggle off");
    await page.locator(".oc-cmts").click();
    await check("comment mode on");
    await page.locator(".oc-cmts").click();
    await page.locator(".oc-cmts-all").click();
    await page.locator(".inspector.is-comments").waitFor();
    await check("comments list");
    await page.locator(".oc-cmts-all").click();
    await page.locator(".oc-right.is-rest").waitFor();
    await openBoard(page, url, F);
    const at = await pointOf(page, F, "h1");
    await page.mouse.click(at.x, at.y);
    await page.locator(".etb").waitFor();
    await check("an element picked (the toolbar at it)");
    await page.locator(".oc-ptoggle").click();
    await page.locator(".pp-name").waitFor();
    await check("Properties by the toggle");
    // the comments are their own view in the column (the app bar's Comments)
    await page.locator(".oc-cmts-all").click();
    await check("the comments view");
    const text = page.locator(".c-open", { hasText: "A thread" });
    await text.scrollIntoViewIfNeeded();
    await text.click();
    await page.locator(".inspector.is-thread").waitFor();
    await check("a thread");
    await page.locator(".canvas").focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await check("Esc");
    // the same thread, opened from its pin on the board
    await page.locator(`.board[data-file="${F}"] .pin-layer .pin`).first().click();
    await page.locator(".inspector.is-thread").waitFor();
    await check("a thread by its pin");
    await page.locator(".canvas").focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await check("Esc after the pin");
    // the board label's play menu, and a trip to the full window and back
    await page.locator(`.board[data-file="${F}"] .board-play`).click({ force: true });
    await page.getByRole("menuitem", { name: /Play in place/ }).waitFor();
    await check("the label's play menu");
    await page.keyboard.press("Escape");
    await page.locator(`.board[data-file="${F}"] .board-tool`).first().click({ force: true });
    await page.locator(".oc-full").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".oc-full").waitFor({ state: "detached" });
    await check("back from the full window");
    await page.locator(".canvas").focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.locator(".oc-head .oc-ib").click();
    await page.locator(".oc-left:not(.is-collapsed)").waitFor();
    await check("left card open");
    await page.keyboard.press("Escape");
    await check("left card closed");
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await page.keyboard.press("m");
    await wait(200);
    await check("minimap switched");
    await page.keyboard.press("m");
    await wait(200);
    await check("minimap back");
    await page.keyboard.press("Meta+Shift+Backslash");
    await page.keyboard.press("Escape");
    await wait(200);
    await check("clean view back");
    for (const [label, box] of seen) assert.deepEqual(box, home, `${w}: ${label}`);
  }
  assert.deepEqual(env.errors, []);
});
