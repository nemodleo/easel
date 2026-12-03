// AI-generated with Claude Code, 2026-12-01
// Comments as a mode (Claude Design parity, batch 7). ⌥C or the app bar's Comments turns comment mode on: the column shows the page's
// comments (This page / All pages, Resolved), and a press on a board or an element drops a pin there with a composer anchored at it
// (where it points, the text, Comment). A pin pressed with the column closed opens its thread beside it; with the column open, in the
// column (never both). A thread's ⋯ edits or deletes it.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { openBoard, pointOf, startEnv, wait } from "./helpers.mjs";

let env;
before(async () => (env = await startEnv()));
after(async () => env?.close());

const F = "scr-02.html";
const comments = async () => (await env.api("GET", "/api/comments")).body.comments;
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await fn()) return true; await wait(100); } return false; };

test("⌥C: the page's comments with their filters; a press on an element drops a pin and its composer; the comment is saved there", async () => {
  const { page, url } = env;
  await page.setViewportSize({ width: 1440, height: 900 });
  await env.api("POST", "/api/comments", { file: F, path: "", text: "Old and done", author: "Sam" });
  const done = (await comments()).find((c) => c.text === "Old and done");
  await env.api("POST", "/api/comments", { action: "resolve", id: done.id, resolved: true });
  await openBoard(page, url, F);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+KeyC");
  assert.equal(await page.locator(".oc-cmts").getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1, "comment mode leaves the column closed");
  // the list opens from the bubble's own ⌄
  await page.getByRole("button", { name: "All comments" }).click();
  await page.locator(".oc-col-title", { hasText: "Comments" }).waitFor();
  const filters = page.locator(".cmt-filters");
  assert.deepEqual(await filters.getByRole("button").allTextContents(), ["This page", "All pages", "Resolved"]);
  assert.equal(await page.locator(".oc-cmt-item", { hasText: "Old and done" }).count(), 0, "resolved ones hidden");
  await filters.getByRole("button", { name: "Resolved" }).click();
  await page.locator(".oc-cmt-item", { hasText: "Old and done" }).waitFor();
  // a press on the h1 drops a pin there: the composer says where
  const at = await pointOf(page, F, "h1");
  await page.mouse.click(at.x, at.y);
  const comp = page.locator(".cmt-composer");
  await comp.waitFor();
  assert.match(await comp.locator(".cmt-crumbs").innerText(), /›\s*Text “농가”/);
  assert.equal(await page.locator(`.board.selected[data-file="${F}"] .board-frame[data-inside]`).count(), 0, "the press did not pick the element");
  await comp.getByRole("textbox").fill("Bigger heading");
  await comp.getByRole("button", { name: "Comment" }).click();
  await comp.waitFor({ state: "detached" });
  assert.ok(await until(async () => (await comments()).some((c) => c.text === "Bigger heading" && c.path === "0/1/0")), `saved on the h1: ${JSON.stringify((await comments()).map((c) => [c.text, c.path]))}`);
  // ⌥C again ends the mode; ⌄ again closes the list
  await page.keyboard.press("Alt+KeyC");
  assert.equal(await page.locator(".oc-cmts").getAttribute("aria-pressed"), "false");
  await page.getByRole("button", { name: "All comments" }).click();
  await page.locator(".oc-right.is-rest").waitFor();
  assert.deepEqual(env.errors, []);
});

test("a pin with the column closed opens its thread beside it; with the column open, in the column; ⋯ edits and deletes", async () => {
  const { page } = env;
  const board = page.locator(`.board[data-file="${F}"]`);
  const pin = board.locator(".pin-layer .pin", { hasText: "1" });
  await pin.click();
  const pop = page.locator(".cmt-thread");
  await pop.waitFor();
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1, "the column stays closed");
  assert.match(await pop.innerText(), /Bigger heading/);
  // ⋯ › Edit
  await pop.getByRole("button", { name: "Edit or delete" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await page.getByRole("dialog").locator("input, textarea").first().fill("Bigger heading, 40px");
  await page.keyboard.press("Enter");
  assert.ok(await until(async () => (await comments()).some((c) => c.text === "Bigger heading, 40px")));
  await page.keyboard.press("Escape");
  await pop.waitFor({ state: "detached" });
  // the column open (all comments): the thread shows there, not beside the pin
  await page.getByRole("button", { name: "All comments" }).click();
  await page.locator(".oc-col-title", { hasText: "Comments" }).waitFor();
  await pin.click();
  await page.locator(".oc-right .oc-cmt-item", { hasText: "Bigger heading, 40px" }).waitFor();
  assert.equal(await page.locator(".cmt-thread").count(), 0, "never both");
  // ⋯ › Delete
  await page.locator(".oc-right .oc-cmt-item", { hasText: "Bigger heading, 40px" }).getByRole("button", { name: "Edit or delete" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  assert.ok(await until(async () => !(await comments()).some((c) => c.text.startsWith("Bigger heading"))));
  assert.deepEqual(env.errors, []);
});
