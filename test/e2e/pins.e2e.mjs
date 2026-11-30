// AI-generated with Claude Code, 2026-11-30, reviewed by Hyun Park
// Comment pins live in a layer above the board (frame, its clip, the label row, the selection outline): a For AI pin on the element
// at a board's top-right corner, its ring and its flag are drawn whole, the play button above stays clickable, and pins on the
// board itself stay inside its edge and apart at any zoom.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { openBoard, startEnv, wait } from "./helpers.mjs";

let env;
before(async () => {
  env = await startEnv();
});
after(async () => {
  await env?.close();
});

/** For each pin and flag: corners that fall outside an ancestor which clips (overflow not visible) */
const clipped = (page, file) =>
  page.evaluate((f) => {
    const out = [];
    for (const el of document.querySelectorAll(`.board[data-file="${f}"] .pin, .board[data-file="${f}"] .req-flag`)) {
      const r = el.getBoundingClientRect();
      for (const [x, y] of [[r.left + 1, r.top + 1], [r.right - 1, r.top + 1], [r.left + 1, r.bottom - 1], [r.right - 1, r.bottom - 1]])
        for (let a = el.parentElement; a; a = a.parentElement) {
          const cs = getComputedStyle(a);
          if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
          const q = a.getBoundingClientRect();
          if (x < q.left || x > q.right || y < q.top || y > q.bottom) out.push(`${el.className} cut by ${a.className || a.tagName}`);
        }
    }
    return out;
  }, file);

test("a For AI pin at a board's top-right corner, its ring and flag are drawn whole, above the frame; Play stays clickable", async () => {
  const { page, url } = env;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.waitForSelector(".board");
  const frame = await openBoard(page, url, "scr-02.html");
  // the element whose box reaches furthest right in the board's top 30 px
  const p = await frame.locator("body").evaluate((body) => {
    const pathOf = (el) => { const ps = []; while (el && el !== body) { ps.unshift([...el.parentElement.children].indexOf(el)); el = el.parentElement; } return ps.join("/"); };
    const W = document.documentElement.clientWidth;
    const top = [...body.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.top < 30 && r.width > 4 && r.width < W * 0.6; });
    top.sort((a, c) => c.getBoundingClientRect().right - a.getBoundingClientRect().right);
    return pathOf(top[0]);
  });
  await env.api("POST", "/api/requests/settings", { mode: "host" });
  await env.api("POST", "/api/requests", { action: "create", file: "scr-02.html", path: p, text: "Top right", attach: { kind: "element" } });
  await env.api("POST", "/api/comments", { file: "scr-02.html", text: "On the board", author: "Sam" });
  const board = page.locator('.board[data-file="scr-02.html"]');
  await board.locator(".pin.req-pin .req-flag").waitFor();
  await board.locator(".pin:not(.req-pin)").waitFor();
  assert.equal(await board.locator(".board-frame .pin").count(), 0, "no pin inside the frame");
  assert.equal(await board.locator(".pin-layer .pin").count(), 2);
  assert.deepEqual(await clipped(page, "scr-02.html"), []);
  // the pin keeps below the board's top edge, so the label row's play button is clear and still the thing under the pointer
  const b = await board.boundingBox();
  const pins = await board.locator(".pin").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  for (const t of pins) assert.ok(t >= b.y - 0.5, `pin top ${t} ≥ board top ${b.y}`);
  const play = board.locator(".board-btns button").last();
  if (await play.count()) {
    const pb = await play.boundingBox();
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("button")?.className ?? "", [pb.x + pb.width / 2, pb.y + pb.height / 2]);
    assert.match(hit, /icon-btn/);
  }
});

test("pins on the board itself stay inside its edge and apart when zoomed out", async () => {
  const { page } = env;
  for (let i = 0; i < 3; i++) await env.api("POST", "/api/comments", { file: "scr-02.html", text: `Note ${i}`, author: "Sam" });
  await page.keyboard.press("Shift+Digit1"); // fit all: the boards get small
  await wait(800);
  const board = page.locator('.board[data-file="scr-02.html"]');
  await board.locator(".pin").nth(3).waitFor();
  const b = await board.boundingBox();
  const rs = await board.locator(".pin:not(.req-pin)").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, right: r.right }; }));
  for (const r of rs) assert.ok(r.right <= b.x + b.width + 0.5, `pin right ${r.right} ≤ board right ${b.x + b.width}`);
  const tops = rs.map((r) => r).sort((a, c) => a.top - c.top);
  for (let i = 1; i < tops.length; i++) assert.ok(tops[i].top >= tops[i - 1].bottom - 0.5, "pins do not overlap");
  assert.deepEqual(await clipped(page, "scr-02.html"), []);
});
