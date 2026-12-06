// AI-generated with Claude Code, 2026-12-06
// Live share, following a person (like Figma's follow), end to end with a local relay: a guest clicks the owner's avatar in the bottom
// bar and their canvas goes where the owner looks, framed in the owner's colour with "Following …"; their own pan stops it. The owner
// follows a guest from Share › Live share's people, and their canvas goes where the guest looks; the owner's own zoom, Esc, a second
// click and the guest leaving each stop it. Following writes nothing.
import assert from "node:assert/strict";
import net from "node:net";
import { after, before, test } from "node:test";

import { startLocal } from "../../relay/node.mjs";
import { startEnv, wait } from "./helpers.mjs";

const freePort = () =>
  new Promise((r) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
async function until(fn, ms = 10000, what = "condition") {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await wait(50);
  }
}

let env, local, links, g, boardBefore;
const guests = [];

before(async () => {
  local = await startLocal({ port: await freePort(), shellPort: await freePort(), roomPort: await freePort() });
  env = await startEnv({ env: { EASEL_RELAY: local.relayUrl } });
  env.page.setDefaultTimeout(15000);
  await env.page.goto(env.url);
  await env.page.waitForSelector(".board iframe");
  boardBefore = await env.read("board.json");
});
after(async () => {
  for (const x of guests) await x.ctx.close().catch(() => {});
  await env?.close();
  await local?.close();
});

async function guest(url, name) {
  const ctx = await env.page.context().browser().newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url);
  const x = { ctx, page, errors, room: () => page.frames().find((f) => f.url().startsWith(local.roomOrigin)) };
  guests.push(x);
  const room = await until(async () => x.room(), 10000, "the board host frame");
  await room.waitForSelector(".live-modal input");
  await room.fill(".live-modal input", name);
  await room.click(".live-modal button[type=submit]");
  await room.waitForSelector(".board");
  return x;
}

/** Where a board is in that canvas's window: its box and how much of the window's width it takes */
const boardBox = (frame, file) =>
  frame.evaluate((f) => {
    const r = document.querySelector(`.board[data-file="${f}"] .board-frame`).getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height, W: innerWidth, H: innerHeight };
  }, file);
/** The owner zooms to one board (selects it by its title row, then Shift+2) */
async function ownerGoTo(file) {
  const { page } = env;
  await page.evaluate((f) => {
    const label = document.querySelector(`.board[data-file="${f}"] .board-label`);
    for (const type of ["pointerdown", "pointerup"]) label.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1 }));
  }, file);
  await wait(100);
  await page.keyboard.press("Shift+Digit2");
}
/** The guest goes to one board from the Boards list */
async function guestGoTo(x, file) {
  const room = x.room();
  await room.locator(`.oc-left [data-file="${file}"], .oc-left li`).filter({ hasText: file.replace(/\.html$/, "").toUpperCase() }).first().click();
}
/** A board is large and near the middle of the window (the region the other person sees is fitted whole, so a wide window shows it
 *  smaller than it is there: "large" is larger than at Fit all, which is about a quarter of the height here) */
const shows = async (frame, file) => {
  const b = await boardBox(frame, file);
  return Math.abs(b.cx - b.W / 2) < b.W * 0.15 && b.cy > b.H * 0.2 && b.cy < b.H * 0.8 && b.h > b.H * 0.42;
};

test("a guest follows the owner from the bottom bar, and stops by panning", async () => {
  const { page } = env;
  await page.click(".share-btn");
  await page.click(".live-sec .live-start");
  await page.waitForSelector(".live-sec.on .live-link input");
  links = (await env.api("GET", "/api/live")).body.links;
  await page.keyboard.press("Escape");
  g = await guest(links.view, "Mina");
  const room = g.room();
  // The owner's avatar in the bottom bar is a button that says what it does
  const av = room.locator(".oc-vdock .live-avatars.pick button.live-av").first();
  await av.waitFor();
  assert.match(await av.getAttribute("aria-label"), /^Follow .+/);
  assert.equal(await av.getAttribute("aria-pressed"), "false");
  await av.click();
  await room.waitForSelector(".follow-frame .follow-tag");
  assert.match(await room.locator(".follow-tag .follow-text").innerText(), /^Following /);
  assert.equal(await av.getAttribute("aria-pressed"), "true");
  // The owner zooms to one board, then another: the guest's canvas goes there each time (at Fit all, none is shown that large)
  assert.equal(await shows(room, "scr-15.html"), false);
  await ownerGoTo("scr-15.html");
  await until(() => shows(room, "scr-15.html"), 8000, "the guest to show scr-15");
  await ownerGoTo("f-3.html");
  await until(() => shows(room, "f-3.html"), 8000, "the guest to show f-3");
  // The guest's own wheel pan ends it
  await g.page.mouse.move(640, 400);
  await g.page.mouse.wheel(0, 200);
  await room.waitForSelector(".follow-frame", { state: "detached" });
  assert.equal(await av.getAttribute("aria-pressed"), "false");
  // ...and the owner moving on no longer moves the guest
  const at = await boardBox(room, "f-3.html");
  await ownerGoTo("scr-02.html");
  await wait(800);
  assert.deepEqual(await boardBox(room, "f-3.html"), at);
  // Esc stops too
  await av.click();
  await room.waitForSelector(".follow-frame");
  await g.page.keyboard.press("Escape");
  await room.waitForSelector(".follow-frame", { state: "detached" });
});

test("the owner follows a guest from Share › Live share, and stops on their own zoom, Esc, or a second click", async () => {
  const { page } = env;
  const room = g.room();
  await page.click(".share-btn");
  const row = page.locator(".live-people .live-follow", { hasText: "Mina" });
  await row.waitFor();
  assert.equal(await row.getAttribute("aria-pressed"), "false");
  await row.click();
  // The popover closes so the canvas shows; the frame names the guest
  await page.waitForSelector(".share-pop", { state: "detached" });
  await page.waitForSelector(".follow-frame .follow-tag");
  assert.equal(await page.locator(".follow-tag .follow-text").innerText(), "Following Mina");
  assert.equal(await shows(page, "scr-32.html"), false);
  await guestGoTo(g, "scr-32.html");
  await until(() => shows(page, "scr-32.html"), 8000, "the owner to show scr-32");
  await guestGoTo(g, "scr-15.html");
  await until(() => shows(page, "scr-15.html"), 8000, "the owner to show scr-15");
  // The owner's own zoom (⌘-wheel) ends it
  await page.mouse.move(800, 500);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await page.waitForSelector(".follow-frame", { state: "detached" });
  // Esc
  await page.click(".share-btn");
  await row.click();
  await page.waitForSelector(".follow-frame");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".follow-frame", { state: "detached" });
  // A second click on the same person
  await page.click(".share-btn");
  await row.click();
  await page.waitForSelector(".follow-frame");
  await page.click(".share-btn");
  assert.equal(await row.getAttribute("aria-pressed"), "true");
  await row.click();
  await page.waitForSelector(".follow-frame", { state: "detached" });
  await page.keyboard.press("Escape");
  assert.deepEqual(g.errors, []);
  void room;
});

test("following ends when the person leaves, and nothing was written", async () => {
  const { page } = env;
  await page.click(".share-btn");
  await page.locator(".live-people .live-follow", { hasText: "Mina" }).click();
  await page.waitForSelector(".follow-frame");
  await g.ctx.close();
  guests.splice(guests.indexOf(g), 1);
  await page.waitForSelector(".follow-frame", { state: "detached", timeout: 15000 });
  await page.waitForSelector(".toast", { hasText: "left" }).catch(() => {});
  assert.match(await page.locator(".toast").last().innerText(), /Mina left, so following stopped/);
  // Following moved views only: board.json is as it was
  assert.equal(await env.read("board.json"), boardBefore);
  assert.deepEqual(g.errors, []);
});
