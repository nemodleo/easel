// AI-generated with Claude Code, 2026-11-29, reviewed by Hyun Park
// The minimap never covers another card: in narrow windows (1000 or less) it floats 8px under the left card, whether the card is
// its header or the open list, and above the context line; in wide windows whose dock reaches the left column (1001 to about 1240)
// the navigation card rises above the context line instead of sitting beside the dock (or where the first-run hints, wider than
// the dock with its shapes folded at pane width, reach it). An open inspector that reaches its column
// takes the place of the narrow map.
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
    const others = [...document.querySelectorAll(".oc-left, .oc-right, .oc-dock, .canvas-hint, .etb.oc-context")].filter(shown).map((e) => ({ cls: String(e.className), ...box(e) }));
    return { nav: nav && box(nav), map: !!document.querySelector(".oc-nav .oc-map"), others };
  });
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function assertClear(b, label) {
  assert.ok(b.nav, `${label}: the navigation card is there`);
  const hit = b.others.filter((o) => meets(b.nav, o)).map((o) => o.cls);
  assert.deepEqual(hit, [], `${label}: the navigation card ${JSON.stringify(b.nav)} covers ${hit.join(", ")}`);
}

/** A fresh window at w × h with the left card open and, in narrow windows, the minimap switched on (M) */
async function open(w, h, { left = true } = {}) {
  const { page, url } = env;
  await page.setViewportSize({ width: w, height: h });
  await page.goto(url);
  await page.evaluate(() => (sessionStorage.clear(), localStorage.clear()));
  await page.goto(url);
  await page.locator(".board iframe").first().waitFor();
  const toggle = page.locator(".oc-head .oc-ib");
  if ((await toggle.getAttribute("aria-pressed")) !== String(left)) await toggle.click();
  await page.locator(`.oc-left${left ? ":not(.is-collapsed)" : ".is-collapsed"}`).waitFor();
  if (w <= 1000) {
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await page.keyboard.press("m");
  }
  await page.locator(".oc-nav .oc-map").waitFor();
  await settled(page);
  return page;
}

test("narrow windows, left card open: the map sits under the list, clear of every card (the 990 × 940 report)", async () => {
  for (const [w, h] of [[990, 940], [800, 600], [630, 830], [520, 800]]) {
    const page = await open(w, h);
    const b = await boxes(page);
    assertClear(b, `${w}×${h}`);
    const left = b.others.find((o) => o.cls.includes("oc-left"));
    assert.equal(b.nav.y, left.y + left.h + 8, `${w}×${h}: 8px under the left card`);
    assert.equal(b.nav.x, left.x, `${w}×${h}: in the left card's column`);
  }
  assert.deepEqual(env.errors, []);
});

test("narrow windows, left card collapsed: the map stays 8px under its header, as before", async () => {
  const page = await open(990, 940, { left: false });
  const b = await boxes(page);
  assertClear(b, "990×940 collapsed");
  // 8px under the resting header, which is 40 tall at pane width (the compact chrome)
  assert.deepEqual([b.nav.x, b.nav.y], [8, 56]);
  assert.deepEqual(env.errors, []);
});

test("narrow windows: an open inspector that reaches the map's column takes its place", async () => {
  const page = await open(520, 800, { left: false });
  await page.locator(".oc-rhead .ask-ai").click();
  await page.locator(".oc-right:not(.is-rest)").waitFor();
  await settled(page);
  const b = await boxes(page);
  if (b.nav) assertClear(b, "520×800 inspector open");
  assert.deepEqual(env.errors, []);
});

test("wide windows: beside the dock where it leaves room, above the context line where the dock reaches the left column", async () => {
  for (const [w, h] of [[1001, 700], [1100, 800], [1280, 800], [1440, 900]]) {
    const page = await open(w, h);
    const b = await boxes(page);
    assertClear(b, `${w}×${h}`);
    assert.equal(b.map, true, `${w}×${h}: the map is shown`);
    // The dock and the hint above it (the first-run hints can be wider than a folded dock) decide whether the column is clear
    const line = b.others.filter((o) => o.cls.includes("oc-dock") || o.cls.includes("canvas-hint"));
    const beside = line.every((o) => o.x >= 12 + 240 + 12);
    // Above the context line: its foot 60 up at pane width (12 + the 40 dock + 8) and 32 tall, 68 and 36 wider
    assert.equal(h - (b.nav.y + b.nav.h), beside ? 12 : w <= 1200 ? 60 + 32 + 8 : 68 + 36 + 8, `${w}×${h}: ${beside ? "on the bottom band" : "above the context line"}`);
  }
  assert.deepEqual(env.errors, []);
});
