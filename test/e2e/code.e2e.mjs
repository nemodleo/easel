// AI-generated with Claude Code, 2026-12-01
// The Code tab (Claude Design parity, batch 5b): the picked element's inline style as text, one declaration a line. Writing it back
// changes only the style attribute's range in the source; a declaration the browser cannot read is named under the text and nothing
// is written; ⌘Z puts the source back. Below, the text properties the element shows without setting them. A board alone: its empty
// state.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { openBoard, pointOf, startEnv, wait } from "./helpers.mjs";

let env;
before(async () => (env = await startEnv()));
after(async () => env?.close());

const F = "scr-02.html";
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await fn()) return true; await wait(100); } return false; };

test("the h1's inline style as text; an edit changes only the style attribute; a bad declaration is named and not written; ⌘Z undoes", async () => {
  const { page, url } = env;
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBoard(page, url, F);
  // a board alone: the empty state
  await wait(400);
  if (await page.locator(".oc-right.is-rest").count()) await page.locator(".oc-ptoggle").click();
  await page.locator(".oc-right.is-col").waitFor();
  await page.locator(".oc-right").getByRole("tab", { name: "Code" }).click();
  await page.locator(".oc-col-empty", { hasText: "Pick an element" }).waitFor();
  // the h1
  const at = await pointOf(page, F, "h1");
  await page.mouse.click(at.x, at.y);
  const css = page.getByRole("textbox", { name: "Inline style" });
  await css.waitFor();
  assert.equal(await css.inputValue(), "margin: 0;\nfont-size: 34px;");
  assert.match(await page.locator(".oc-code .code-target").innerText(), /<h1>\s*“농가”/);
  assert.ok((await page.locator(".oc-code .code-row .code-k").allTextContents()).includes("color"), "the computed text properties below");
  // an edit: only the style attribute's range changes
  const before = await env.read(`screens/${F}`);
  await css.fill("margin: 0;\nfont-size: 28px;\nletter-spacing: -0.02em;");
  await page.keyboard.press("Meta+Enter");
  assert.ok(await until(async () => (await env.read(`screens/${F}`)).includes('<h1 style="margin: 0;font-size: 28px;letter-spacing: -0.02em">농가</h1>')), "written");
  const after = await env.read(`screens/${F}`);
  assert.equal(after.replace(/<h1 style="[^"]*">/, ""), before.replace(/<h1 style="[^"]*">/, ""), "nothing else in the file moved");
  // a declaration the browser cannot read: named, nothing written
  await wait(600);
  const css2 = page.getByRole("textbox", { name: "Inline style" });
  await css2.fill("margin: 0;\nfont-sise: 30px;");
  await page.keyboard.press("Meta+Enter");
  await page.locator(".code-bad", { hasText: "font-sise: 30px" }).waitFor();
  await wait(400);
  assert.equal(await env.read(`screens/${F}`), after, "not written");
  // Esc in the text puts it back; ⌘Z from the canvas undoes the edit
  await page.keyboard.press("Escape");
  await page.evaluate(() => { const c = document.querySelector(".canvas"); c.tabIndex = -1; c.focus(); });
  await page.keyboard.press("Meta+z");
  assert.ok(await until(async () => (await env.read(`screens/${F}`)) === before), `undone: ${(await env.read(`screens/${F}`)).match(/<h1[^>]*>/)?.[0]}`);
  assert.deepEqual(env.errors, []);
});
