// AI-generated with Claude Code, 2026-12-01
// A board's print and background (Claude Design parity, batch 9). Print is Continuous (one page the board's size) or Paper (paper-size
// pages, Letter or A4, the board scaled to the paper's width); the PDF export follows it. Background is a swatch and its hex, shown
// behind the board's page on the canvas and in the exports.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";

import { startEnv, wait } from "./helpers.mjs";

let env;
before(async () => (env = await startEnv()));
after(async () => env?.close());

const F = "scr-02.html";
const boardJson = async () => JSON.parse(await env.read("board.json"));
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await fn()) return true; await wait(100); } return false; };

test("Print: Paper and A4 are stored, the PDF has paper-size sheets; Background shows behind the page", async () => {
  const { page, url } = env;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.locator(".board iframe").first().waitFor();
  await wait(1500);
  await page.evaluate((f) => { const l = document.querySelector(`.board[data-file="${f}"] .board-label`); for (const t of ["pointerdown", "pointerup"]) l.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1 })); }, F);
  await wait(500);
  if (await page.locator(".oc-right.is-rest").count()) await page.locator(".oc-ptoggle").click();
  const panel = page.locator(".oc-right");
  await panel.getByRole("heading", { name: "Print" }).waitFor();
  assert.equal(await panel.getByRole("radio", { name: "Continuous" }).getAttribute("aria-checked"), "true");
  assert.equal(await panel.getByRole("radiogroup", { name: "Paper size" }).count(), 0, "no paper size for a continuous board");
  await panel.getByRole("radio", { name: "Paper", exact: true }).click();
  assert.ok(await until(async () => (await boardJson()).boards[F].print === "fixed"));
  await panel.getByRole("radio", { name: "A4" }).click();
  assert.ok(await until(async () => (await boardJson()).boards[F].paper === "a4"));
  // the PDF: a 390 × 844 board on A4 is two sheets
  const r = await env.api("POST", "/api/export", { format: "pdf", scope: "boards", boards: [F] });
  if (r.status === 501) return; // no Chromium here
  assert.equal(r.status, 200);
  const buf = await fs.readFile(path.isAbsolute(r.body.main) ? r.body.main : path.join(r.body.out, r.body.main));
  assert.equal((buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length, 2, "two A4 sheets");
  assert.match(buf.toString("latin1"), /\/MediaBox \[0 0 59[56](\.\d+)? 84[12](\.\d+)?\]/, "A4");
  // Background
  const hex = panel.getByRole("textbox", { name: "Background (hex)" });
  await hex.fill("#F5F0E8");
  await hex.press("Enter");
  assert.ok(await until(async () => (await boardJson()).boards[F].bg === "#F5F0E8"));
  assert.equal(await page.locator(`.board[data-file="${F}"] .board-frame`).evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(245, 240, 232)");
  assert.deepEqual(env.errors, []);
});
