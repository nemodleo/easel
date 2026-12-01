// AI-generated with Claude Code, 2026-12-01
// The Tweaks tab (Claude Design parity, batch 5c). A board's board-tweaks values, one row each, as dense as the properties: a colour is
// its swatch and hex, on/off a switch, a number a field with its unit, a choice a list. A change shows on the board at once (a CSS
// variable); Save writes only the values in the board-tweaks JSON; Revert takes them back. A board without any: the empty state.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startEnv, wait } from "./helpers.mjs";

let env;
let orig;
const T = "scr-15.html";
const TW = { accent: { type: "color", value: "#FF5500", var: "--accent", label: "Accent" }, dense: { type: "boolean", value: false, label: "Dense" }, gap: { type: "number", value: 8, unit: "px", var: "--gap", min: 0, max: 40, label: "Gap" }, mode: { type: "enum", value: "a", options: ["a", "b"], label: "Mode" } };
before(async () => {
  env = await startEnv();
  orig = await env.read(`screens/${T}`);
  await env.write(`screens/${T}`, orig.replace("</head>", `<script id="board-tweaks" type="application/json">${JSON.stringify(TW)}</script></head>`));
});
after(async () => env?.close());

test("one row a value; a change shows on the board at once; Save writes only the values; Revert takes them back", async () => {
  const { page, url } = env;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.locator(".board iframe").first().waitFor();
  await wait(1500);
  await page.evaluate((f) => { const l = document.querySelector(`.board[data-file="${f}"] .board-label`); for (const t of ["pointerdown", "pointerup"]) l.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1 })); }, T);
  await page.keyboard.press("Shift+Digit2");
  await wait(800);
  if (await page.locator(".oc-right.is-rest").count()) await page.locator(".oc-ptoggle").click();
  await page.locator(".oc-right").getByRole("tab", { name: "Tweaks" }).click();
  const rows = page.locator(".oc-tweaks .tw-row");
  await rows.first().waitFor();
  assert.deepEqual(await rows.locator(".pp-l").allTextContents(), ["Accent", "Dense", "Gap", "Mode"]);
  assert.ok((await rows.first().boundingBox()).height <= 32, "dense rows");
  assert.equal(await page.getByRole("textbox", { name: "Accent (hex)" }).inputValue(), "#FF5500");
  assert.equal(await page.getByRole("switch", { name: "Dense" }).getAttribute("aria-checked"), "false");
  assert.equal(await page.locator(".oc-tweaks .tw-foot").count(), 0, "no Save or Revert until something changes");
  // a change shows at once
  const gap = page.getByRole("spinbutton", { name: "Gap" });
  await gap.fill("16");
  const frame = page.frameLocator(`.board[data-file="${T}"] iframe`);
  assert.equal(await frame.locator("html").evaluate((h) => h.style.getPropertyValue("--gap")), "16px");
  // Revert
  await page.getByRole("button", { name: "Revert" }).click();
  assert.equal(await frame.locator("html").evaluate((h) => h.style.getPropertyValue("--gap")), "8px");
  // Save writes the values, nothing else
  await page.getByRole("switch", { name: "Dense" }).click();
  await gap.fill("12");
  const before = await env.read(`screens/${T}`);
  await page.getByRole("button", { name: "Save to source" }).click();
  for (let i = 0; i < 80 && (await env.read(`screens/${T}`)) === before; i++) await wait(100);
  const after = await env.read(`screens/${T}`);
  const json = JSON.parse(after.match(/<script id="board-tweaks" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(json.gap.value, 12);
  assert.equal(json.dense.value, true);
  assert.equal(json.accent.label, "Accent", "the rest of the JSON stays");
  assert.equal(after.replace(/<script id="board-tweaks"[\s\S]*?<\/script>/, ""), before.replace(/<script id="board-tweaks"[\s\S]*?<\/script>/, ""), "only the JSON changed");
  await env.write(`screens/${T}`, orig);
  assert.deepEqual(env.errors, []);
});
