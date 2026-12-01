// AI-generated with Claude Code, 2026-12-01
// The context menu and lock (Claude Design parity, batch 8). ⌘L locks the picked boards and notes (board.json `locked`): they do not
// move, resize or join a marquee selection, and show a quiet padlock; ⌘L again unlocks. A board copies as PNG and as its own HTML; an
// element copies as PNG, its properties copy and paste (⌥⌘C / ⌥⌘V, only the style attribute is written), and it flips (⇧H / ⇧V).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { openBoard, pointOf, startEnv, wait } from "./helpers.mjs";

let env;
before(async () => (env = await startEnv()));
after(async () => env?.close());

const F = "scr-02.html";
const boardJson = async () => JSON.parse(await env.read("board.json"));
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await fn()) return true; await wait(100); } return false; };
const pressLabel = (page, f) => page.evaluate((f) => { const l = document.querySelector(`.board[data-file="${f}"] .board-label`); for (const t of ["pointerdown", "pointerup"]) l.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1 })); }, f);

test("⌘L locks a board: it does not move or resize, a marquee passes it by, a padlock shows; ⌘L again unlocks", async () => {
  const { page, url } = env;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.locator(".board iframe").first().waitFor();
  await wait(1500);
  await pressLabel(page, F);
  await page.keyboard.press("Meta+l");
  assert.ok(await until(async () => (await boardJson()).boards[F].locked === true), "locked in board.json");
  await page.locator(`.board[data-file="${F}"] .board-lock`).waitFor({ state: "attached" });
  assert.equal(await page.locator(`.board[data-file="${F}"] .board-resize`).count(), 0, "no resize handle");
  const x0 = (await boardJson()).boards[F].x;
  const l = await page.locator(`.board[data-file="${F}"] .board-title`).boundingBox();
  await page.mouse.move(l.x + 4, l.y + l.height / 2);
  await page.mouse.down();
  await page.mouse.move(l.x + 120, l.y + l.height / 2, { steps: 6 });
  await page.mouse.up();
  await wait(600);
  assert.equal((await boardJson()).boards[F].x, x0, "it did not move");
  // a marquee over every board leaves it out
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+Digit1");
  await wait(500);
  await page.mouse.move(2, 60);
  await page.mouse.down();
  await page.mouse.move(1430, 890, { steps: 8 });
  await page.mouse.up();
  await wait(300);
  assert.equal(await page.locator(`.board.selected[data-file="${F}"]`).count(), 0, "not in the marquee");
  assert.ok((await page.locator(".board.selected").count()) > 0, "the others are");
  // ⌘L from its menu unlocks
  await page.locator(`.board[data-file="${F}"] .board-label`).click({ button: "right" });
  await page.getByRole("menuitem", { name: /^Unlock/ }).click();
  assert.ok(await until(async () => !("locked" in (await boardJson()).boards[F])), "unlocked");
  assert.deepEqual(env.errors, []);
});

test("an element: copy and paste its properties, flip it; a board copies as HTML and as PNG", async () => {
  const { page, url } = env;
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: url });
  await openBoard(page, url, F);
  let at = await pointOf(page, F, "h1");
  await page.mouse.click(at.x, at.y);
  await page.locator(".etb").waitFor();
  await page.keyboard.press("Meta+Alt+KeyC");
  at = await pointOf(page, F, "a");
  await page.mouse.click(at.x, at.y);
  await wait(500);
  const before = await env.read(`screens/${F}`);
  await page.keyboard.press("Meta+Alt+KeyV");
  assert.ok(await until(async () => /<a href="scr-15.html" style="margin:0;font-size:34px">/.test(await env.read(`screens/${F}`))), "the h1's style on the link");
  assert.equal((await env.read(`screens/${F}`)).replace(/<a href="scr-15.html" style="[^"]*">/, ""), before.replace(/<a href="scr-15.html" style="[^"]*">/, ""), "only that style attribute");
  await wait(500);
  await page.keyboard.press("Shift+KeyH");
  assert.ok(await until(async () => /<a href="scr-15.html" style="[^"]*transform:\s*scaleX\(-1\)/.test(await env.read(`screens/${F}`))), "flipped");
  // the board as HTML and as PNG
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator(`.board[data-file="${F}"] .board-label`).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Copy as HTML" }).click();
  await page.locator(".toast", { hasText: "Copied as HTML" }).waitFor();
  const html = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(html.includes("<h1") && !html.includes("data-dc-probe"), "the file's own HTML");
  await page.locator(`.board[data-file="${F}"] .board-label`).click({ button: "right" });
  await page.getByRole("menuitem", { name: /^Copy as PNG/ }).click();
  await page.locator(".toast", { hasText: "Copied as PNG" }).waitFor({ timeout: 60000 });
  const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((i) => i.types));
  assert.ok(types.includes("image/png"), JSON.stringify(types));
  assert.deepEqual(env.errors, []);
});
