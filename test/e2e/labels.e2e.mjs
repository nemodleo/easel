// AI-generated with Claude Code, 2026-12-01
// The board label's own controls (Claude Design parity, batch 2). At rest the label is its title; on hover, selection or keyboard focus
// it offers ↓ export (a PNG download), ⤢ full window, the adjustable values when the board declares them, and ▷ Play, which opens the
// play menu (in place, full screen). Playing in place, ▷ reads Edit and stops it, and the dock steps away. The full window fills the
// area under the app bar with ← back, the board's name, ↓ and Fill / Fit; Esc goes back with the board selected.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startEnv, wait } from "./helpers.mjs";

let env;
before(async () => (env = await startEnv()));
after(async () => env?.close());

const F = "scr-02.html";
const T = "scr-15.html";
const label = (page, f) => page.locator(`.board[data-file="${f}"] .board-label`);
const btn = (page, f, name) => label(page, f).getByRole("button", { name });

async function fresh(page, url, w = 1440, h = 900) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(url);
  await page.evaluate(() => (sessionStorage.clear(), localStorage.clear(), localStorage.setItem("design-canvas:hint", JSON.stringify({ picks: 2, edits: 2, sessions: 3 }))));
  await page.goto(url);
  await page.locator(".board iframe").first().waitFor();
  await wait(1600);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  // a zoom where the labels have room for every control
  await page.evaluate((f) => { const l = document.querySelector(`.board[data-file="${f}"] .board-label`); for (const t of ["pointerdown", "pointerup"]) l.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1 })); }, F);
  await page.keyboard.press("Shift+Digit2");
  await page.keyboard.press("Escape");
  await wait(500);
}
const hover = async (page, f) => {
  const r = await page.locator(`.board[data-file="${f}"] .board-frame`).boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + 40);
  await wait(200);
};

test("at rest the label is its title; hover brings export, full window and Play; Play opens in place / full screen; playing, it reads Edit and the dock steps away", async () => {
  const { page, url } = env;
  await fresh(page, url);
  await page.mouse.move(700, 4);
  await wait(200);
  assert.equal(await label(page, F).locator(".board-btns").evaluate((e) => getComputedStyle(e).opacity), "0", "nothing but the title at rest");
  await hover(page, F);
  for (const name of ["Export this board (PNG)", "Open in full window", "Play"]) assert.ok(await btn(page, F, name).isVisible(), name);
  assert.equal(await btn(page, F, "This board's adjustable values").count(), 0, "no adjustable values on a board without them");
  // Play: the menu, then in place
  await btn(page, F, "Play").click();
  const menu = page.getByRole("menu");
  assert.deepEqual(await menu.getByRole("menuitem").evaluateAll((els) => els.map((e) => e.querySelector(".menu-label")?.textContent.trim())), ["Play in place", "Play full screen"]);
  await menu.getByRole("menuitem", { name: /Play in place/ }).click();
  await page.locator(`.board.playing[data-file="${F}"]`).waitFor();
  const edit = btn(page, F, "Edit");
  assert.equal((await edit.textContent()).trim(), "Edit");
  assert.equal(await page.locator(".oc-dock").evaluate((e) => getComputedStyle(e).visibility), "hidden", "the dock steps away");
  assert.equal(await page.locator(".playing-badge").count(), 0, "the label says it; no badge on the board");
  await edit.click();
  await page.locator(".board.playing").waitFor({ state: "detached" });
  assert.equal(await page.locator(".oc-dock").evaluate((e) => getComputedStyle(e).visibility), "visible");
  // Full screen from the same menu
  await hover(page, F);
  await btn(page, F, "Play").click();
  await page.getByRole("menuitem", { name: /Play full screen/ }).click();
  await page.locator(".play").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".play").waitFor({ state: "detached" });
  assert.deepEqual(env.errors, []);
});

test("keyboard focus on the label's controls shows them too", async () => {
  const { page, url } = env;
  await fresh(page, url);
  await page.mouse.move(700, 4);
  await wait(200);
  await btn(page, F, "Open in full window").focus();
  await wait(200); // the row fades in over 80ms
  assert.equal(await label(page, F).locator(".board-btns").evaluate((e) => getComputedStyle(e).opacity), "1");
});

test("⤢ opens the board in a full window under the app bar: ← name ↓ Fill / Fit; Esc goes back with the board selected and the canvas where it was", async () => {
  const { page, url } = env;
  await fresh(page, url);
  const view = await page.locator(".world").getAttribute("style");
  await hover(page, F);
  await btn(page, F, "Open in full window").click();
  const full = page.getByRole("dialog", { name: /full window/ });
  await full.waitFor();
  const box = await full.boundingBox();
  assert.deepEqual([box.x, box.y, box.width, box.height], [0, 0, 1440, 900], "the canvas area: the whole window");
  const title = (await env.api("GET", "/api/board")).body.board.boards[F].title ?? F;
  assert.equal((await full.locator(".oc-full-name").textContent()).trim(), title);
  assert.equal(await full.getByRole("radio", { name: "Fit" }).getAttribute("aria-checked"), "true", "Fit first");
  const frame = await full.locator(".oc-full-frame").boundingBox();
  assert.ok(frame.height <= 900 - 44 && frame.width <= 1440, "fitted");
  await full.getByRole("radio", { name: "Fill" }).click();
  await full.locator("iframe.oc-full-fill").waitFor();
  const fill = await full.locator("iframe.oc-full-fill").boundingBox();
  assert.deepEqual([fill.width, fill.height], [1440, 900 - 44], "fills the area under its bar");
  await page.keyboard.press("Escape");
  await full.waitFor({ state: "detached" });
  assert.equal(await page.locator(`.board.selected[data-file="${F}"]`).count(), 1, "the board selected");
  assert.equal(await page.locator(".world").getAttribute("style"), view, "the canvas where it was");
  // ← does the same
  await hover(page, F);
  await btn(page, F, "Open in full window").click();
  await full.getByRole("button", { name: /Back to the canvas/ }).click();
  await full.waitFor({ state: "detached" });
  assert.deepEqual(env.errors, []);
});

test("↓ downloads the board as a PNG", async () => {
  const { page, url } = env;
  await fresh(page, url);
  await hover(page, F);
  const download = page.waitForEvent("download", { timeout: 60000 });
  await btn(page, F, "Export this board (PNG)").click();
  assert.equal((await download).suggestedFilename(), "scr-02.png");
});

test("a board that declares adjustable values offers them on its label; they open in the column's Tweaks tab", async () => {
  const { page, url } = env;
  const orig = await env.read(`screens/${T}`);
  await env.write(`screens/${T}`, orig.replace("</head>", `<script id="board-tweaks" type="application/json">{"accent":{"type":"color","value":"#ff5500","var":"--accent","label":"Accent"}}</script></head>`));
  await fresh(page, url);
  await page.evaluate((f) => { const l = document.querySelector(`.board[data-file="${f}"] .board-label`); for (const t of ["pointerdown", "pointerup"]) l.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1 })); }, T);
  await page.keyboard.press("Shift+Digit2");
  await page.keyboard.press("Escape");
  await wait(1200);
  await hover(page, T);
  const tw = btn(page, T, "This board's adjustable values");
  await tw.waitFor();
  await tw.click();
  await page.locator(".oc-right .oc-tweaks .tweaks, .oc-right .oc-tweaks .pp-scroll").first().waitFor();
  assert.equal(await page.getByRole("tab", { name: "Tweaks" }).getAttribute("aria-selected"), "true", "the column's Tweaks tab");
  assert.equal(await page.locator(`.board.selected[data-file="${T}"]`).count(), 1);
  await env.write(`screens/${T}`, orig);
  assert.deepEqual(env.errors, []);
});

// A title note never drops below ~12px on screen, so zoomed far out it grows past its place and lands on the names of the boards under
// it. The title wins: a name it covers gives way (hidden, its place kept); names it does not reach, and every name at 100%, stay
test("zoomed far out, a board name under a title note held at 12px gives way; at 100% every name is back", async () => {
  const { page, url } = env;
  const orig = await env.read("board.json");
  const b = JSON.parse(orig);
  b.notes = { ...b.notes, t1: { kind: "title", x: 0, y: -260, maxW: 3000, text: "Farms" } };
  await env.write("board.json", JSON.stringify(b, null, 2));
  try {
    await fresh(page, url, 480, 800);
    await page.mouse.move(470, 700);
    await page.keyboard.press("Shift+Digit1");
    // 14%: the title (72px) is held at 12px, and a 390px board is still wide enough (48px) to show its name
    const zoom = () => page.evaluate(() => Number(/scale\(([\d.]+)\)/.exec(document.querySelector(".world").style.transform)[1]));
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, Math.log((await zoom()) / 0.14) / 0.01);
    await page.keyboard.up("Control");
    await wait(600);
    const seen = () =>
      page.evaluate(() => {
        const note = document.querySelector('[data-note="t1"]');
        const n = note.querySelector(".note-text").getBoundingClientRect();
        const names = [...document.querySelectorAll(".board")].map((el) => {
          const t = el.querySelector(".board-title");
          const r = t.getBoundingClientRect();
          return { file: el.dataset.file, shown: getComputedStyle(t).visibility === "visible" && getComputedStyle(t).display !== "none", hit: r.left < n.right && n.left < r.right && r.top < n.bottom && n.top < r.bottom };
        });
        return { scaled: /scale/.test(note.style.transform), names };
      });
    const far = await seen();
    assert.ok(far.scaled, "the title is held at its minimum");
    assert.ok(far.names.some((x) => x.hit), "the title reaches a board name");
    assert.deepEqual(far.names.filter((x) => x.hit && x.shown), [], "no name drawn under the title");
    assert.ok(far.names.some((x) => !x.hit && x.shown), "names the title does not reach stay");
    await page.keyboard.press("ControlOrMeta+Digit0");
    await wait(800);
    const near = await seen();
    assert.ok(!near.scaled);
    assert.equal(await page.locator(".board-label.yield").count(), 0, "at 100% no name gives way");
    assert.deepEqual(env.errors, []);
  } finally {
    await env.write("board.json", orig);
  }
});
