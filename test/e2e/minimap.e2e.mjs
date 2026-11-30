// AI-generated with Claude Code, 2026-11-29, reviewed by Hyun Park (2026-11-30: the compact strip at pane width)
// The minimap never covers another card. At pane width (1200 or less) it is a compact strip at the bottom left (the map over the zoom
// row), on by default (an explicit "off" is kept), shown only where it fits left of the dock, which stays centred on the window; it
// steps away while the left card is open over it. In wide windows whose dock reaches the left column the navigation card rises above
// the context line instead of sitting beside the dock.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startEnv } from "./helpers.mjs";

let env;
before(async () => (env = await startEnv()));
after(async () => env?.close());

/** Two frames: the ResizeObserver that follows the left card has run and the layout it set is drawn */
const settled = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
/** The navigation card's box and every other floating card's, as drawn */
const boxes = (page) =>
  page.evaluate(() => {
    const box = (e) => {
      const b = e.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    };
    const shown = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden";
    const nav = document.querySelector(".oc-nav");
    const others = [...document.querySelectorAll(".oc-left, .oc-right, .oc-dock, .canvas-hint, .etb.oc-context, .req-composer, .calm-handle")].filter(shown).map((e) => ({ cls: String(e.className), ...box(e) }));
    return { nav: nav && box(nav), map: !!document.querySelector(".oc-nav .oc-map"), others };
  });
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function assertClear(b, label) {
  assert.ok(b.nav, `${label}: the navigation card is there`);
  const hit = b.others.filter((o) => meets(b.nav, o)).map((o) => o.cls);
  assert.deepEqual(hit, [], `${label}: the navigation card ${JSON.stringify(b.nav)} covers ${hit.join(", ")}`);
}

/** A fresh window at w × h with the left card open or at rest; the map is on by default */
async function open(w, h, { left = true, map = true } = {}) {
  const { page, url } = env;
  await page.setViewportSize({ width: w, height: h });
  await page.goto(url);
  await page.evaluate(() => (sessionStorage.clear(), localStorage.clear()));
  await page.goto(url);
  await page.locator(".board iframe").first().waitFor();
  await page.waitForTimeout(1600); // past the first moments, when a restored pick does not open the inspector
  const toggle = page.locator(".oc-head .oc-ib");
  if ((await toggle.getAttribute("aria-pressed")) !== String(left)) await toggle.click();
  await page.locator(`.oc-left${left ? ":not(.is-collapsed)" : ".is-collapsed"}`).waitFor();
  if (map) await page.locator(".oc-nav .oc-map").waitFor();
  await settled(page);
  return page;
}

test("pane width: a compact strip at the bottom left, on by default, clear of the dock, the hint and the cards; the left card covers it while open", async () => {
  for (const [w, h] of [[835, 829], [990, 940], [1200, 800]]) {
    const page = await open(w, h, { left: false });
    const b = await boxes(page);
    assertClear(b, `${w}×${h}`);
    const inset = w <= 1000 ? 8 : 12;
    assert.deepEqual([b.nav.x, Math.round(h - b.nav.y - b.nav.h), b.nav.w], [inset, inset, 144], `${w}: bottom left, 144 wide`);
    assert.ok(b.nav.h <= 112.5, `${w}: compact (${b.nav.h} tall)`);
    const dock = b.others.find((o) => o.cls.includes("oc-dock"));
    assert.ok(dock.x >= b.nav.x + b.nav.w + 8, `${w}: 8px or more between it and the dock`);
    // The left card open: the strip steps away (it does not peek through or take clicks)
    await page.locator(".oc-head .oc-ib").click();
    await page.locator(".oc-left:not(.is-collapsed)").waitFor();
    assert.equal(await page.locator(".oc-nav").count(), 0, `${w}: under the open left card`);
    await page.keyboard.press("Escape");
    await page.locator(".oc-nav .oc-map").waitFor();
  }
  assert.deepEqual(env.errors, []);
});

test("pane width: with an element picked, its toolbar and the open inspector stay clear of the strip; the request composer too", async () => {
  const page = await open(990, 940, { left: false });
  await page.evaluate(() => { const l = document.querySelector('.board[data-file="scr-02.html"] .board-label'); for (const t of ["pointerdown", "pointerup"]) l.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1 })); });
  await page.keyboard.press("Shift+Digit2");
  await page.waitForTimeout(600);
  const fr = page.frameLocator('.board[data-file="scr-02.html"] iframe').locator("h1").first();
  const bb = await fr.boundingBox();
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.locator(".etb").waitFor();
  await page.locator(".oc-right:not(.is-rest)").waitFor();
  await settled(page);
  assertClear(await boxes(page), "990 element picked");
  assert.deepEqual(env.errors, []);
});

test("pane width: where the strip cannot sit left of the dock it is not shown; M and View › Minimap switch it, and an explicit off is kept", async () => {
  let page = await open(700, 800, { left: false, map: false });
  await page.waitForTimeout(400);
  assert.equal(await page.locator(".oc-nav").count(), 0, "700: no room beside the dock");
  page = await open(990, 940, { left: false });
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.keyboard.press("m");
  await page.locator(".oc-nav").waitFor({ state: "detached" });
  await page.waitForTimeout(500); // the view state is saved 300 ms after a change
  await page.reload();
  await page.locator(".board iframe").first().waitFor();
  await page.waitForTimeout(800);
  assert.equal(await page.locator(".oc-nav").count(), 0, "off is kept");
  await page.getByRole("button", { name: "View" }).click();
  await page.getByRole("menuitemcheckbox", { name: /Minimap/ }).click();
  await page.locator(".oc-nav .oc-map").waitFor();
  assert.deepEqual(env.errors, []);
});

test("wide windows: beside the dock where it leaves room, above the context line where the dock reaches the left column", async () => {
  for (const [w, h] of [[1201, 700], [1280, 800], [1440, 900]]) {
    const page = await open(w, h);
    const b = await boxes(page);
    assertClear(b, `${w}×${h}`);
    assert.equal(b.map, true, `${w}×${h}: the map is shown`);
    // The dock and the hint above it (the first-run hints can be wider than a folded dock) decide whether the column is clear
    const line = b.others.filter((o) => o.cls.includes("oc-dock") || o.cls.includes("canvas-hint"));
    const beside = line.every((o) => o.x >= 12 + 240 + 12);
    assert.equal(h - (b.nav.y + b.nav.h), beside ? 12 : 68 + 36 + 8, `${w}×${h}: ${beside ? "on the bottom band" : "above the context line"}`);
  }
  assert.deepEqual(env.errors, []);
});
