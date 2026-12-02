// AI-generated with Claude Code, 2026-11-29, reviewed by Hyun Park (2026-11-30: the compact strip at pane width)
// The minimap never covers another card. At pane width (1200 or less) it is a compact strip at the bottom left (the map over the zoom
// row), on by default (an explicit "off" is kept), left of the dock where it fits, else right above the dock row (2026-12-02); the dock
// stays centred on the window. It steps away while the left card is open over it, and yields while the context line reaches over it. Wider windows (2026-11-30) have the same card, 192 × 128, under the open left card.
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
    const others = [...document.querySelectorAll(".oc-left, .oc-right, .oc-dock, .canvas-hint, .etb, .oc-ask, .oc-result, .calm-handle")].filter(shown).map((e) => ({ cls: String(e.className), ...box(e) }));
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
    const inset = 12;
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
  await page.locator(".oc-ptoggle").click();
  await page.locator(".oc-right:not(.is-rest)").waitFor();
  await settled(page);
  assertClear(await boxes(page), "990 element picked");
  assert.deepEqual(env.errors, []);
});

test("on by default at 751 and 835: beside the dock where it fits, else right above the dock row; the dock never moves", async () => {
  for (const [w, h, beside] of [[835, 829, true], [751, 829, false], [600, 829, false]]) {
    const page = await open(w, h, { left: false });
    const b = await boxes(page);
    assertClear(b, `${w}×${h}`);
    const dock = b.others.find((o) => o.cls.includes("oc-dock"));
    assert.ok(Math.abs(dock.x + dock.w / 2 - w / 2) <= 1, `${w}: the dock stays centred`);
    const foot = Math.round(h - b.nav.y - b.nav.h);
    if (beside) assert.equal(foot, 12, `${w}: beside the dock, 12 from the foot`);
    else assert.equal(Math.round(dock.y - (b.nav.y + b.nav.h)), 8, `${w}: 8 above the dock's top`);
    assert.equal(b.nav.x, 12, `${w}: at the left`);
  }
  assert.deepEqual(env.errors, []);
});

test("raised above the dock row, the map yields while the element toolbar reaches over it, and comes back with it gone", async () => {
  const page = await open(600, 829, { left: false });
  const at = await page.locator(".oc-nav").boundingBox();
  await page.evaluate(() => { const l = document.querySelector('.board[data-file="scr-02.html"] .board-label'); for (const t of ["pointerdown", "pointerup"]) l.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1 })); });
  await page.keyboard.press("Shift+Digit2");
  await page.waitForTimeout(600);
  // The board's left part (the open column covers its right at 600), clear of the cards at the top: a click picks the element under it
  const bb = await page.locator('.board[data-file="scr-02.html"] .board-frame').boundingBox();
  await page.mouse.click(bb.x + 24, bb.y + bb.height / 2);
  await page.locator(".etb").waitFor();
  await settled(page);
  const etb = await page.locator(".etb").boundingBox();
  const over = etb.x < at.x + at.width + 8 && etb.x + etb.width > at.x - 8 && etb.y < at.y + at.height + 8 && etb.y + etb.height > at.y - 8;
  if (over) assert.equal(await page.locator(".oc-nav").count(), 0, "yields to the toolbar over it");
  else assertClear(await boxes(page), "600 element picked");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator(".oc-nav .oc-map").waitFor();
  assert.deepEqual(await page.locator(".oc-nav").boundingBox(), at, "back in the same place");
  assert.deepEqual(env.errors, []);
});

test("pane width: M and the zoom menu's Minimap switch the strip, and an explicit off is kept", async () => {
  let page = await open(990, 940, { left: false });
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.keyboard.press("m");
  await page.locator(".oc-nav").waitFor({ state: "detached" });
  await page.waitForTimeout(500); // the view state is saved 300 ms after a change
  await page.reload();
  await page.locator(".board iframe").first().waitFor();
  await page.waitForTimeout(800);
  assert.equal(await page.locator(".oc-nav").count(), 0, "off is kept");
  await page.locator(".oc-zoom-btn").click();
  await page.getByRole("menuitemcheckbox", { name: /Minimap/ }).click();
  await page.locator(".oc-nav .oc-map").waitFor();
  assert.deepEqual(env.errors, []);
});

test("wide windows: the same card at the bottom left, 192 × 128, clear of the dock; the open left card ends above it", async () => {
  for (const [w, h] of [[1201, 700], [1280, 800], [1440, 900]]) {
    const page = await open(w, h);
    const b = await boxes(page);
    assertClear(b, `${w}×${h}`);
    assert.equal(b.map, true, `${w}×${h}: the map is shown`);
    assert.deepEqual([b.nav.x, Math.round(h - (b.nav.y + b.nav.h)), b.nav.w, b.nav.h], [12, 12, 192, 128], `${w}×${h}: bottom left`);
    // its percent opens the zoom menu (the same as the top-right card's)
    await page.locator(".oc-nav .zoom").click();
    await page.getByRole("menuitem", { name: /Zoom to selection/ }).waitFor();
    await page.keyboard.press("Escape");
  }
  assert.deepEqual(env.errors, []);
});
