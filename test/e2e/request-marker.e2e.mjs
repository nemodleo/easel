// AI-generated with Claude Code, 2026-12-04
// The marker at the element for a request left for the agent you're talking to (requests.tsx RequestMarker), in the real app: after
// Leave the element keeps an outline and a marker where a run's marker sits, "Sent to your agent · waiting" with the line to say and
// Copy, the column closed and the toolbar above; it follows the element through pan and zoom; a press elsewhere folds it to one line;
// a reload brings it back from the server's list. take_request turns it into "Working… · Claude Code", finish_request into the reply
// with Undo (the request's own undo steps) and ×, which keeps it away across a reload. A board request sits beside the board's tags;
// two requests on one element are one marker with a count; Cancel on the marker takes the request back (the comment stays).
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

async function open(size = { width: 1440, height: 900 }) {
  const { page, url } = env;
  await page.setViewportSize(size);
  await page.goto(url);
  await page.waitForSelector(".board");
  await openBoard(page, url, "scr-02.html");
}

test("waiting: Leave puts a marker at the element (outline, the line to say with Copy), the toolbar above it, the column closed", async () => {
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
  assert.match(await mk.locator(".req-mk-how").innerText(), /Tell your agent “handle the Easel requests”/);
  assert.equal(await mk.locator(".req-mk-how .req-mk-copy").getAttribute("title"), "Copy the line for your agent's chat (or run /easel:requests)");
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1, "the column stays closed");
  assert.equal(await page.locator(".toast", { hasText: "Left for your agent" }).count(), 0, "no toast: the marker says it");
  await page.locator('.board[data-file="scr-02.html"] .box.req-out').waitFor();
  // The toolbar keeps its place above the element; the marker goes below it
  const etb = await page.locator(".etb").boundingBox();
  const m = await mk.boundingBox();
  const h1 = await page.frameLocator('.board[data-file="scr-02.html"] iframe').locator("h1").boundingBox();
  assert.ok(etb.y + etb.height <= h1.y, "toolbar above");
  assert.ok(m.y >= h1.y + h1.height, `marker below the element (${m.y} vs ${h1.y + h1.height})`);
  // Text 13 px or more
  const sizes = await mk.evaluate((e) => [...e.querySelectorAll("*")].filter((x) => x.childNodes.length && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((x) => parseFloat(getComputedStyle(x).fontSize)));
  assert.ok(sizes.length && Math.min(...sizes) >= 13, `text ≥ 13px (${sizes})`);
  // A press elsewhere folds it to one line, Copy still there
  await page.mouse.click(700, 860);
  await page.waitForFunction(() => !document.querySelector(".req-mk.is-open"));
  assert.equal(await mk.locator(".req-mk-more").count(), 0);
  await mk.locator(".req-mk-line .req-mk-copy").waitFor();
  const rest = await mk.boundingBox();
  assert.ok(rest.height <= 36, `one line at rest (${rest.height})`);
  // Pressed, it opens, with Cancel; hovering alone does not (the line's buttons stay where they are)
  await mk.hover();
  await wait(300);
  assert.equal(await mk.locator(".req-mk-more").count(), 0);
  await mk.locator(".req-mk-text").click();
  await mk.locator(".req-mk-more").waitFor();
  await mk.getByRole("button", { name: "Cancel", exact: true }).waitFor();
});

test("it follows the element through pan and zoom, and a reload brings it back from the server's list", async () => {
  const { page } = env;
  await page.mouse.click(700, 860);
  await page.waitForFunction(() => !document.querySelector(".req-mk.is-open"));
  const mk = marker(page, "scr-02.html", H1);
  const el0 = await pointOf(page, "scr-02.html", "h1");
  const m0 = await mk.boundingBox();
  await page.mouse.move(700, 500);
  await page.mouse.wheel(60, 40);
  await wait(300);
  const el1 = await pointOf(page, "scr-02.html", "h1");
  const m1 = await mk.boundingBox();
  assert.ok(Math.abs(el1.x - el0.x - (m1.x - m0.x)) <= 2 && Math.abs(el1.y - el0.y - (m1.y - m0.y)) <= 2, "moves with the element on pan");
  // Zoom out a step: still centred on the element
  await page.getByRole("button", { name: "Zoom out", exact: true }).first().click();
  await wait(500);
  const el2 = await pointOf(page, "scr-02.html", "h1");
  const m2 = await mk.boundingBox();
  assert.ok(Math.abs(m2.x + m2.width / 2 - el2.x) <= 3, `centred on the element after zoom (${m2.x + m2.width / 2} vs ${el2.x})`);
  await page.reload();
  await page.waitForSelector(".board");
  await openBoard(page, env.url, "scr-02.html");
  await mk.waitFor();
  assert.doesNotMatch(await mk.getAttribute("class"), /is-open/, "a reload opens nothing");
  assert.equal(await mk.locator(".oc-result-text").first().innerText(), "Sent to your agent · waiting");
});

test("taken: Working… · the agent's name; done: the reply with Undo at the same spot, × keeps it away across a reload", async () => {
  const { page } = env;
  const mk = marker(page, "scr-02.html", H1);
  const target = (await comments()).find((x) => x.forAgent && x.path === H1);
  await agentCall("POST", "/api/agents/hello", { cwd: env.dir });
  assert.equal((await agentCall("POST", "/api/requests", { action: "take", id: target.id })).status, 200);
  await page.waitForFunction(() => document.querySelector(".req-mk")?.classList.contains("is-taken"));
  assert.equal(await mk.locator(".req-mk-line .oc-result-text").innerText(), "Working… · Claude Code");
  await mk.locator(".req-mk-line .spinner").waitFor();
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1, "the column stays closed");
  const before = await mk.boundingBox();
  const p = path.join(env.dir, "screens/scr-02.html");
  const original = await fs.readFile(p, "utf8");
  await agentCall("POST", "/api/boards/write", { file: "scr-02.html", html: original.replace(">농가<", ">농가 목록<") });
  await agentCall("POST", "/api/requests", { action: "finish", id: target.id, status: "done", reply: "The heading says 농가 목록" });
  await page.waitForFunction(() => document.querySelector(".req-mk")?.classList.contains("is-done"));
  assert.match(await mk.getAttribute("class"), /is-open/, "opens by itself when it finishes");
  assert.equal(await mk.locator(".req-mk-line .oc-result-text").innerText(), "The heading says 농가 목록");
  const after = await mk.boundingBox();
  assert.ok(Math.abs(after.x + after.width / 2 - (before.x + before.width / 2)) <= 3, "the same spot");
  // Undo: the request's own steps
  await mk.getByRole("button", { name: "Undo", exact: true }).click();
  for (let i = 0; i < 40 && (await fs.readFile(p, "utf8")) !== original; i++) await wait(100);
  assert.equal(await fs.readFile(p, "utf8"), original);
  await mk.locator(".req-undone", { hasText: "Undone" }).waitFor();
  // The comment list keeps the request as before
  assert.equal((await comments()).find((x) => x.id === target.id).request.state, "done");
  // × puts it away, for good
  await mk.getByRole("button", { name: "Dismiss" }).first().click();
  await mk.waitFor({ state: "detached" });
  await page.reload();
  await page.waitForSelector(".board");
  await openBoard(page, env.url, "scr-02.html");
  await wait(600);
  assert.equal(await mk.count(), 0);
});

test("a board request sits beside the board's tags; two on one element are one marker with a count; Cancel takes one back", async () => {
  const { page } = env;
  const mk = (p) => marker(page, "scr-02.html", p);
  await env.api("POST", "/api/requests", { action: "create", file: "scr-02.html", path: "", text: "Tighten the spacing", author: "Mara", attach: { kind: "board" } });
  await env.api("POST", "/api/requests", { action: "create", file: "scr-02.html", path: H1, text: "Bigger heading", author: "Mara", attach: { kind: "element" } });
  await env.api("POST", "/api/requests", { action: "create", file: "scr-02.html", path: H1, text: "Darker heading", author: "Mara", attach: { kind: "element" } });
  await mk("").waitFor();
  // Beside the board's tags ("2 waiting"), on their line: it covers neither the name nor the board
  const tag = await page.locator('.board[data-file="scr-02.html"] .req-tag').boundingBox();
  const b = await mk("").boundingBox();
  const board = await page.locator('.board[data-file="scr-02.html"] .board-frame').boundingBox();
  assert.ok(b.x >= tag.x + tag.width, `after the tags (${JSON.stringify([b, tag])})`);
  assert.ok(Math.abs(b.y - Math.max(56, tag.y + tag.height / 2 - 18)) <= 2, `on their line, kept under the top cards (${JSON.stringify([b, tag])})`);
  assert.ok(b.y + b.height <= board.y, "above the board");
  // Someone else's requests do not open by themselves
  assert.doesNotMatch(await mk("").getAttribute("class"), /is-open/);
  await mk(H1).waitFor();
  assert.equal(await page.locator(`.req-mk[data-req-marker="scr-02.html|${H1}"]`).count(), 1, "one marker for the element");
  assert.equal(await mk(H1).locator(".req-mk-n").innerText(), "2");
  // The element marker opens to both, each with its Cancel
  await mk(H1).locator(".req-mk-text").click();
  await mk(H1).locator(".req-mk-item").nth(1).waitFor();
  // One row each, the line to say once under them
  assert.equal(await mk(H1).locator(".req-mk-how").count(), 1);
  // The board's marker never covers the element's
  const e = await mk(H1).boundingBox();
  const bb = await mk("").boundingBox();
  assert.ok(e.x >= bb.x + bb.width || bb.x >= e.x + e.width || e.y >= bb.y + bb.height || bb.y >= e.y + e.height, `no overlap (${JSON.stringify([e, bb])})`);
  const row = mk(H1).locator(".req-mk-item", { hasText: "Darker heading" });
  await row.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector(".req-mk .req-mk-n"));
  const c = (await comments()).find((x) => x.text === "Darker heading");
  assert.ok(c && !c.forAgent && !c.request, "the request is gone, the comment stays");
  assert.equal(await page.locator(".oc-right.is-rest").count(), 1, "the column stays closed");
  assert.deepEqual(env.errors, []);
});
