// AI-generated with Claude Code, 2026-12-04
// A request left for the agent you're talking to, at its element (requests.tsx RequestMarker), in the real app. At rest nothing covers
// the work: waiting is the element's pin (a clock on its flag) and a dashed outline; the card opens once after Leave (what was asked,
// the line to say with a labelled Copy, Cancel), folds away on a press elsewhere and comes back from the pin, following the element
// through pan and zoom; a reload brings the pin back from the server's list. take_request: a small "Working… · Claude Code" pill
// outside the board's edge, level with the element, the pin's flag turning. finish_request: the card with the reply and Undo (the
// request's own steps); folded, the pin in its done look; × puts it away for good. A board request: the board's tag is its marker (a
// button that opens its card, turning while it is worked on), no pill; two on one element are one card with a count; Cancel takes
// one back (the comment stays). The column stays closed throughout.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";

import { clickIn, openBoard, pointOf, startEnv, wait } from "./helpers.mjs";

let env;
before(async () => {
  env = await startEnv();
  await env.api("POST", "/api/requests/settings", { mode: "host", intro: true });
});
after(async () => {
  await env?.close();
});

const A = { "X-Easel-Agent": "Claude Code", "X-Easel-Client": "mcp-mk" };
const agentCall = async (method, p, body) => {
  const r = await fetch(env.url + p, { method, headers: { ...A, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
};
const comments = async () => (await env.api("GET", "/api/comments")).body.comments;
const marker = (page, file, p = "") => page.locator(`.req-mk[data-req-marker="${file}|${p}"]`);
const H1 = "0/1/0";
const away = async (page) => {
  await page.mouse.click(700, 860);
  await page.mouse.move(700, 860);
};

async function open(size = { width: 1440, height: 900 }) {
  const { page, url } = env;
  await page.setViewportSize(size);
  await page.goto(url);
  await page.waitForSelector(".board");
  await openBoard(page, url, "scr-02.html");
}

test("waiting: after Leave the card opens once at the element (outline, the line to say with Copy); at rest only the pin and the outline", async () => {
  const { page } = env;
  await open();
  await clickIn(page, "scr-02.html", "h1");
  await page.locator(".etb button", { hasText: "Ask AI" }).click();
  const ask = page.getByRole("dialog", { name: "Ask AI" });
  await ask.getByRole("textbox").fill("Make the heading say 농가 목록");
  await ask.getByRole("button", { name: "Leave" }).click();
  await ask.waitFor({ state: "detached" });
  const mk = marker(page, "scr-02.html", H1);
  await mk.waitFor();
  assert.match(await mk.getAttribute("class"), /is-waiting/);
  assert.match(await mk.getAttribute("class"), /is-open/, "opens by itself after Leave");
  assert.equal(await mk.locator(".req-mk-line .oc-result-text").innerText(), "Sent to your agent · waiting");
  assert.match(await mk.locator(".req-mk-how").innerText(), /Tell your agent “handle the Easel requests”\s*Copy/);
  assert.equal(await mk.locator(".req-mk-how .req-mk-copy").getAttribute("title"), "Copy the line for your agent's chat (or run /easel:requests)");
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1, "the column stays closed");
  assert.equal(await page.locator(".toast", { hasText: "Left for your agent" }).count(), 0, "no toast: the card says it");
  await page.locator('.board[data-file="scr-02.html"] .box.req-out').waitFor();
  // The toolbar keeps its place above the element; the card goes below
  const etb = await page.locator(".etb").boundingBox();
  const m = await mk.boundingBox();
  const h1 = await page.frameLocator('.board[data-file="scr-02.html"] iframe').locator("h1").boundingBox();
  assert.ok(etb.y + etb.height <= h1.y, "toolbar above");
  assert.ok(m.y >= h1.y + h1.height, `card below the element (${m.y} vs ${h1.y + h1.height})`);
  // The head's icon sits on the middle of its text line
  const [ic, tx] = await mk.locator(".req-mk-line").evaluate((e) => [e.querySelector("svg"), e.querySelector(".oc-result-text")].map((x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; }));
  assert.ok(Math.abs(ic - tx) <= 1, `icon centred on the text (${ic} vs ${tx})`);
  // Text 13 px or more
  const sizes = await mk.evaluate((e) => [...e.querySelectorAll("*")].filter((x) => [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((x) => parseFloat(getComputedStyle(x).fontSize)));
  assert.ok(sizes.length && Math.min(...sizes) >= 13, `text ≥ 13px (${sizes})`);
  // A press elsewhere folds it away: nothing at rest but the pin (a clock on its flag) and the outline
  await away(page);
  await mk.waitFor({ state: "detached" });
  assert.equal(await page.locator(".req-mk").count(), 0, "no pill at rest");
  const p = page.locator('.board[data-file="scr-02.html"] .pin-layer .pin.req-pin.is-waiting');
  await p.locator(".req-flag svg").waitFor();
  await page.locator('.board[data-file="scr-02.html"] .box.req-out').waitFor();
  // The pin opens the same card, with Cancel
  await p.click();
  await mk.locator(".req-mk-more").waitFor();
  await mk.getByRole("button", { name: "Cancel", exact: true }).waitFor();
});

test("the open card follows the element through pan and zoom; a reload brings the pin back from the server's list, nothing open", async () => {
  const { page } = env;
  const mk = marker(page, "scr-02.html", H1);
  const el0 = await pointOf(page, "scr-02.html", "h1");
  const m0 = await mk.boundingBox();
  await page.mouse.move(700, 500);
  await page.mouse.wheel(60, 40);
  await wait(300);
  const el1 = await pointOf(page, "scr-02.html", "h1");
  const m1 = await mk.boundingBox();
  assert.ok(Math.abs(el1.x - el0.x - (m1.x - m0.x)) <= 2 && Math.abs(el1.y - el0.y - (m1.y - m0.y)) <= 2, "moves with the element on pan");
  // Zoom out with the keyboard (a press on the zoom buttons is a press elsewhere, which folds the card)
  await page.keyboard.press("Meta+Minus");
  await wait(500);
  const el2 = await pointOf(page, "scr-02.html", "h1");
  const m2 = await mk.boundingBox();
  assert.ok(Math.abs(m2.x + m2.width / 2 - el2.x) <= 3, `centred on the element after zoom (${m2.x + m2.width / 2} vs ${el2.x})`);
  await page.reload();
  await page.waitForSelector(".board");
  await openBoard(page, env.url, "scr-02.html");
  await page.locator('.board[data-file="scr-02.html"] .pin-layer .pin.req-pin.is-waiting').waitFor();
  await wait(400);
  assert.equal(await page.locator(".req-mk").count(), 0, "a reload opens nothing");
});

test("taken: a small Working pill outside the board's edge, level with the element; done: the card with Undo, then the pin's done look; × for good", async () => {
  const { page } = env;
  const mk = marker(page, "scr-02.html", H1);
  const target = (await comments()).find((x) => x.forAgent && x.path === H1);
  await agentCall("POST", "/api/agents/hello", { cwd: env.dir });
  assert.equal((await agentCall("POST", "/api/requests", { action: "take", id: target.id })).status, 200);
  await mk.waitFor();
  assert.match(await mk.getAttribute("class"), /is-taken/);
  assert.doesNotMatch(await mk.getAttribute("class"), /is-open/);
  assert.equal(await mk.locator(".req-mk-line .oc-result-text").innerText(), "Working… · Claude Code");
  await mk.locator(".req-mk-line .spinner").waitFor();
  await page.locator('.board[data-file="scr-02.html"] .pin.req-pin.is-taken .req-flag .spinner').waitFor();
  const pill = await mk.boundingBox();
  const frame = await page.locator('.board[data-file="scr-02.html"] .board-frame').boundingBox();
  const h1 = await page.frameLocator('.board[data-file="scr-02.html"] iframe').locator("h1").boundingBox();
  assert.ok(pill.x >= frame.x + frame.width || pill.x + pill.width <= frame.x, `outside the board's edge (${JSON.stringify([pill, frame])})`);
  assert.ok(Math.abs(pill.y + pill.height / 2 - (h1.y + h1.height / 2)) <= 2, "level with the element");
  assert.ok(pill.height <= 36, "one line");
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1, "the column stays closed");
  const p = path.join(env.dir, "screens/scr-02.html");
  const original = await fs.readFile(p, "utf8");
  await agentCall("POST", "/api/boards/write", { file: "scr-02.html", html: original.replace(">농가<", ">농가 목록<") });
  await agentCall("POST", "/api/requests", { action: "finish", id: target.id, status: "done", reply: "The heading says 농가 목록" });
  await page.waitForFunction(() => document.querySelector(".req-mk")?.classList.contains("is-done"));
  assert.match(await mk.getAttribute("class"), /is-open/, "opens by itself when it finishes");
  assert.equal(await mk.locator(".req-mk-line .oc-result-text").innerText(), "The heading says 농가 목록");
  // Undo: the request's own steps
  await mk.getByRole("button", { name: "Undo", exact: true }).click();
  for (let i = 0; i < 40 && (await fs.readFile(p, "utf8")) !== original; i++) await wait(100);
  assert.equal(await fs.readFile(p, "utf8"), original);
  await mk.locator(".req-undone", { hasText: "Undone" }).waitFor();
  assert.equal((await comments()).find((x) => x.id === target.id).request.state, "done", "the comment list keeps the request");
  // Folded: the pin in its done look, no pill; the pin opens the card again
  await away(page);
  await mk.waitFor({ state: "detached" });
  const done = page.locator('.board[data-file="scr-02.html"] .pin-layer .pin.req-pin.is-done');
  await done.waitFor();
  await done.click();
  await mk.locator(".req-mk-more").waitFor();
  // × puts it away, for good
  await mk.getByRole("button", { name: "Dismiss" }).first().click();
  await mk.waitFor({ state: "detached" });
  assert.equal(await done.count(), 0, "the resolved pin goes with it");
  await page.reload();
  await page.waitForSelector(".board");
  await openBoard(page, env.url, "scr-02.html");
  await wait(600);
  assert.equal(await mk.count(), 0);
  assert.equal(await done.count(), 0);
});

test("a board request: its tag is the marker (opens the card, turns while worked on), names stay readable; two on one element are one card with a count; Cancel", async () => {
  const { page } = env;
  const mk = (p) => marker(page, "scr-02.html", p);
  const b = (await env.api("POST", "/api/requests", { action: "create", file: "scr-02.html", path: "", text: "Tighten the spacing", author: "Mara", attach: { kind: "board" } })).body.comment;
  await env.api("POST", "/api/requests", { action: "create", file: "scr-02.html", path: H1, text: "Bigger heading", author: "Mara", attach: { kind: "element" } });
  await env.api("POST", "/api/requests", { action: "create", file: "scr-02.html", path: H1, text: "Darker heading", author: "Mara", attach: { kind: "element" } });
  const tag = page.locator('.board[data-file="scr-02.html"] button.req-tag');
  await tag.waitFor();
  await wait(400);
  assert.equal(await page.locator(".req-mk").count(), 0, "nothing at rest: someone else's requests do not open by themselves");
  // The board names are not covered by anything of ours
  for (const f of ["scr-02.html", "scr-15.html"]) {
    const t = await page.locator(`.board[data-file="${f}"] .board-title`).boundingBox();
    const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".req-mk") != null, { x: t.x + t.width / 2, y: t.y + t.height / 2 });
    assert.equal(hit, false, `${f}'s name is clear`);
  }
  await tag.click();
  await mk("").waitFor();
  assert.match(await mk("").innerText(), /Tighten the spacing/);
  await away(page);
  await mk("").waitFor({ state: "detached" });
  // Taken: the tag turns and says who
  await agentCall("POST", "/api/requests", { action: "take", id: b.id });
  await page.locator('.board[data-file="scr-02.html"] button.req-tag.is-taken .spinner').waitFor();
  assert.match(await tag.getAttribute("title"), /^Working… · Claude Code$/);
  assert.equal(await mk("").count(), 0, "still no pill for the board");
  // The element's two: one card with a count, one row each, the line to say once
  await page.locator('.board[data-file="scr-02.html"] .pin-layer .pin.req-pin.is-waiting').last().click();
  await mk(H1).locator(".req-mk-item").nth(1).waitFor();
  assert.equal(await mk(H1).locator(".req-mk-n").innerText(), "2");
  assert.equal(await mk(H1).locator(".req-mk-how").count(), 1);
  assert.equal(await mk(H1).locator(".req-mk-copy").innerText(), "Copy");
  const row = mk(H1).locator(".req-mk-item", { hasText: "Darker heading" });
  await row.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector(".req-mk .req-mk-n"));
  const c = (await comments()).find((x) => x.text === "Darker heading");
  assert.ok(c && !c.forAgent && !c.request, "the request is gone, the comment stays");
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1, "the column stays closed");
  assert.deepEqual(env.errors, []);
});
