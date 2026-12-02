// AI-generated with Claude Code, 2026-12-01
// Property rows Claude Design has and Easel lacked (parity batch 6): letter spacing, width and height as Fixed / Hug / Fill, position
// flow or absolute, opacity, border style, shadow, a link's address and new tab, and the element's PNG. Each writes only the element's
// style attribute (or, for the link, its own attribute).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { openBoard, pointOf, startEnv, wait } from "./helpers.mjs";

let env;
before(async () => (env = await startEnv()));
after(async () => env?.close());

const F = "scr-02.html";
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await fn()) return true; await wait(100); } return false; };
const h1 = async () => (await env.read(`screens/${F}`)).match(/<h1[^>]*>/)[0];
const bare = (s) => s.replace(/ style="[^"]*"/g, "").replace(/ target="[^"]*"/g, "");

async function pick(page, sel) {
  const at = await pointOf(page, F, sel);
  await page.mouse.click(at.x, at.y);
  // A pick does not open the column (2026-12-02): its toggle does, once, and it stays open through the next picks
  if (await page.locator(".oc-right.is-rest").count()) await page.locator(".oc-ptoggle").click();
  await page.getByRole("heading", { name: "Size" }).waitFor();
}

test("letter spacing, size modes, position, opacity, border, shadow: each writes the style attribute and nothing else", async () => {
  const { page, url } = env;
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBoard(page, url, F);
  const start = await env.read(`screens/${F}`);
  await pick(page, "h1");
  const panel = page.locator(".oc-right");
  const set = async (name, v) => {
    const f = panel.getByRole("textbox", { name, exact: true });
    await f.fill(v);
    await f.press("Enter");
  };
  await set("Letter spacing", "-0.02");
  assert.ok(await until(async () => (await h1()).includes("letter-spacing:-0.02em")), await h1());
  await panel.getByRole("combobox", { name: "Width mode" }).selectOption("fill");
  assert.ok(await until(async () => (await h1()).includes("width:100%")), await h1());
  await panel.getByRole("combobox", { name: "Position" }).selectOption("absolute");
  assert.ok(await until(async () => (await h1()).includes("position:absolute")), await h1());
  await panel.getByRole("combobox", { name: "Position" }).selectOption("");
  assert.ok(await until(async () => !(await h1()).includes("position")), await h1());
  const op = panel.getByRole("spinbutton", { name: "Opacity" });
  await op.fill("50");
  await op.press("Enter");
  assert.ok(await until(async () => (await h1()).includes("opacity:0.5")), await h1());
  await panel.getByRole("radio", { name: "Dashed" }).click();
  assert.ok(await until(async () => (await h1()).includes("border:1px dashed currentColor")), await h1());
  await panel.getByRole("combobox", { name: "Shadow" }).selectOption("small");
  assert.ok(await until(async () => (await h1()).includes("box-shadow:0 1px 2px rgba(0, 0, 0, 0.12)")), await h1());
  assert.equal(bare(await env.read(`screens/${F}`)), bare(start), "only style attributes changed");
  assert.deepEqual(env.errors, []);
});

test("a link: its address and New tab write the link's own attributes; the element downloads as a PNG", async () => {
  const { page, url } = env;
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBoard(page, url, F);
  await pick(page, "a");
  const panel = page.locator(".oc-right");
  await panel.getByRole("heading", { name: "Link", exact: true }).waitFor();
  await panel.getByRole("switch", { name: "New tab" }).click();
  assert.ok(await until(async () => /<a href="scr-15.html" style="[^"]*" target="_blank">/.test(await env.read(`screens/${F}`))));
  const download = page.waitForEvent("download", { timeout: 60000 });
  await panel.getByRole("button", { name: "PNG 2×" }).click();
  assert.match((await download).suggestedFilename(), /^scr-02-a\.png$/);
  assert.deepEqual(env.errors, []);
});
