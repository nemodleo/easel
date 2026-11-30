// AI-generated with Claude Code, 2026-11-29, reviewed by Hyun Park
// AI requests for the agent you're talking to (requests.tsx, server/requests.mjs), in the real app: Easel-chat mode is as before
// (Ask AI opens Easel's chat, no composer, no request marks); the setting is kept per project across a reload; in host mode the three
// entry points (Ask AI on an element, Send to AI on a comment, Ask AI to fix) leave For AI comments, the element one through the
// composer where the element toolbar sits (clear of the inspector card at 1000 px); waiting shows the pin's AI flag, the board's
// "1 waiting for your agent" tag, the AI button's count and the line to say with Copy; an agent's take shows "took it" and
// "is editing…", its finish the reply, the changed-board chip and Undo the change; failed shows the reason and Send again; Cancel
// leaves an ordinary comment; the All / For AI filter; a view-only export shows For AI comments as ordinary comments.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";

import { clickIn, openBoard, startEnv, wait } from "./helpers.mjs";

let env;
before(async () => {
  env = await startEnv();
  // A token palette that scr-02's colours are off, so the token check has something for Ask AI to fix
  await env.write("tokens.json", JSON.stringify({ active: "Brand", themes: { Brand: { Accent: "#0057FF", Ink: "#111111" } } }));
});
after(async () => {
  await env?.close();
});

const A = { "X-Easel-Agent": "Claude Code", "X-Easel-Client": "mcp-e2e" };
const agentCall = async (method, p, body) => {
  const r = await fetch(env.url + p, { method, headers: { ...A, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
};
const comments = async () => (await env.api("GET", "/api/comments")).body.comments;
const box = (page, sel) => page.locator(sel).first().boundingBox();

async function selectElement(size = { width: 1440, height: 900 }) {
  const { page, url } = env;
  await page.setViewportSize(size);
  await page.goto(url);
  await page.waitForSelector(".board");
  await openBoard(page, url, "scr-02.html");
  await clickIn(page, "scr-02.html", "h1");
  await page.locator(".etb").waitFor();
}

test("Easel-chat mode (the default) is as before: Ask AI opens Easel's chat, no composer, no request marks", async () => {
  const { page } = env;
  assert.equal((await env.api("GET", "/api/requests/settings")).body.mode, "chat");
  await selectElement();
  await page.locator(".etb button", { hasText: "Ask AI" }).click();
  await page.getByRole("textbox", { name: "Message to AI" }).waitFor();
  assert.equal(await page.locator(".req-composer").count(), 0);
  assert.equal(await page.locator(".req-panel, .req-count, .req-filter, .req-tag").count(), 0);
  // The board frame tells a host's picker which file and element it is
  const frame = await page.locator('.board[data-file="scr-02.html"] .board-frame').evaluate((e) => ({ file: e.dataset.easelFile, path: e.dataset.easelPath, el: e.dataset.easelElement, label: e.getAttribute("aria-label") }));
  assert.equal(frame.file, "screens/scr-02.html");
  assert.equal(frame.path, "0/1/0");
  assert.match(frame.el, /^Text "농가"$/);
  assert.match(frame.label, /^Easel board SCR-02 농가 목록, selected: Text "농가"$/);
});

test("the setting is chosen in the View menu, saved for the project and kept across a reload", async () => {
  const { page } = env;
  await page.getByRole("button", { name: "View", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: /AI requests: your agent/ }).click();
  await wait(300);
  assert.equal(JSON.parse(await env.read(".easel/requests.json")).mode, "host");
  await page.reload();
  await page.waitForSelector(".board");
  await page.locator(".ask-ai").click();
  await page.locator(".req-mode").waitFor();
  assert.equal(await page.getByRole("radio", { name: /The agent you're talking to/ }).getAttribute("aria-checked"), "true");
  // Nobody connected: the card says so in three words; the line to say shows only while a request waits
  assert.match(await page.locator(".req-mode").innerText(), /No agent connected/);
  assert.equal(await page.locator(".req-say1").count(), 0);
});

test("host mode · Ask AI on an element: the composer sits where the element toolbar sits, clear of the inspector at 1000 px, and saves a For AI comment", async () => {
  const { page } = env;
  await selectElement({ width: 1000, height: 940 });
  await page.locator(".etb button", { hasText: "Ask AI" }).click();
  const comp = page.locator(".req-composer");
  await comp.waitFor();
  assert.equal(await page.locator(".etb").count(), 0, "the composer takes the toolbar's place");
  assert.match(await comp.locator(".req-comp-target").innerText(), /Text “농가”/);
  // At pane width a pick leaves the inspector at rest (its header): the composer stays clear of it
  const c = await box(page, ".req-composer");
  const card = await box(page, ".oc-right");
  assert.ok(c.y >= card.y + card.height + 8 || c.x + c.width <= card.x - 8 + 0.5, `composer ${JSON.stringify(c)} clear of the inspector ${JSON.stringify(card)}`);
  assert.ok(Math.abs(c.y + c.height - (940 - 52)) < 1, "its foot is on the context line (compact at pane width: 8 + the 36 dock + 8)");
  await comp.getByRole("textbox").fill("Make the heading say 농가 목록");
  // Clean view takes the composer away with the rest of the chrome and brings it back, text kept
  await page.getByRole("button", { name: "View", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: /Clean view/ }).click();
  await comp.waitFor({ state: "hidden" });
  await page.locator(".calm-handle").click();
  await comp.waitFor();
  assert.equal(await comp.getByRole("textbox").inputValue(), "Make the heading say 농가 목록");
  await comp.getByRole("button", { name: "Leave" }).click();
  await comp.waitFor({ state: "detached" });
  const reqs = (await comments()).filter((x) => x.forAgent);
  assert.equal(reqs.length, 1);
  assert.deepEqual([reqs[0].file, reqs[0].path, reqs[0].request.state, reqs[0].request.attach.kind], ["scr-02.html", "0/1/0", "waiting", "element"]);
  // On the canvas: the pin's AI flag, the board's tag, the count on the AI button
  await page.locator('.board[data-file="scr-02.html"] .pin.req-pin .req-flag').waitFor();
  assert.equal(await page.locator('.board[data-file="scr-02.html"] .req-tag').innerText(), "1 waiting");
  assert.equal(await page.locator(".ask-ai .req-count").innerText(), "1");
});

test("host mode · Send to AI on a comment marks that comment For AI; All / For AI filters the board's comments", async () => {
  const { page } = env;
  await env.api("POST", "/api/comments", { file: "scr-02.html", path: "0/1/1", text: "Bigger tap area", author: "Mara" });
  await selectElement();
  await page.locator(".oc-tabs [role=tab]", { hasText: "Properties" }).click();
  const item = page.locator(".oc-cmt-item", { hasText: "Bigger tap area" });
  await item.getByRole("button", { name: "Send to AI" }).click();
  await item.locator(".req-badge").waitFor();
  assert.equal((await comments()).find((x) => x.text === "Bigger tap area").request.state, "waiting");
  // One quiet state line, Cancel first in the comment's own action line, Easel chat behind ⋯; the line to say once, above the list
  assert.equal(await item.locator(".req-state").innerText(), "Waiting");
  assert.equal(await item.locator(".req-pill, .req-say, .req-say1").count(), 0, "nothing nested in the row");
  assert.match(await item.locator(".oc-cmt-bar").last().innerText(), /^Cancel\s+Reply\s+Resolve$/);
  await item.getByRole("button", { name: "More" }).waitFor();
  assert.equal(await page.locator(".oc-cmt .req-say1").count(), 1);
  assert.match(await page.locator(".oc-cmt .req-say1").innerText(), /Say “handle the Easel requests”/);
  assert.match(await page.locator(".oc-cmt .req-say1 button").getAttribute("title"), /\/easel:requests/);
  await env.api("POST", "/api/comments", { file: "scr-02.html", text: "Plain note", author: "Sam" });
  await page.locator(".oc-cmt-item", { hasText: "Plain note" }).waitFor();
  const filter = page.locator(".req-filter");
  assert.match(await filter.innerText(), /All\s*3\s*For AI\s*2/);
  await filter.getByRole("button", { name: /For AI/ }).click();
  assert.equal(await page.locator(".oc-cmt-item", { hasText: "Plain note" }).count(), 0);
  assert.equal(await page.locator(".oc-cmt-item .req-badge").count(), 2);
  await filter.getByRole("button", { name: /All/ }).click();
  await page.locator(".oc-cmt-item", { hasText: "Plain note" }).waitFor();
});

test("host mode · Cancel request leaves an ordinary comment", async () => {
  const { page } = env;
  const item = page.locator(".oc-cmt-item", { hasText: "Bigger tap area" });
  await item.getByRole("button", { name: "Cancel", exact: true }).click();
  await item.locator(".req-badge").waitFor({ state: "detached" });
  const c = (await comments()).find((x) => x.text === "Bigger tap area");
  assert.equal(c.forAgent, undefined);
  assert.equal(c.resolved, false);
});

test("host mode · Ask AI to fix (token check) opens the composer with the issues filled in and leaves a board request", async () => {
  const { page } = env;
  await page.reload();
  await page.waitForSelector(".board");
  await openBoard(page, env.url, "scr-02.html");
  await page.locator(".oc-tabs [role=tab]", { hasText: "Properties" }).click();
  await page.locator(".pp-group button", { hasText: /^Token check/ }).first().click();
  await page.getByRole("button", { name: "Ask AI to fix" }).first().click();
  const comp = page.locator(".req-composer");
  await comp.waitFor();
  assert.match(await comp.locator(".req-comp-target").innerText(), /SCR-02 농가 목록 · Token check/);
  assert.match(await comp.getByRole("textbox").inputValue(), /#C94F0C|#c94f0c/i);
  await comp.getByRole("button", { name: "Leave" }).click();
  await comp.waitFor({ state: "detached" });
  const r = (await comments()).find((x) => x.request?.attach?.kind === "tokens");
  assert.deepEqual([r.file, r.path, r.request.state], ["scr-02.html", "", "waiting"]);
});

test("host mode · an agent takes and finishes: took it, is editing…, then the reply, the changed-board chip and Undo the change", async () => {
  const { page } = env;
  await page.locator(".ask-ai").click();
  await page.locator(".req-list").waitFor();
  const target = (await comments()).find((x) => x.request?.attach?.kind === "element");
  // An agent connects: it is listed
  await agentCall("POST", "/api/agents/hello", { cwd: env.dir });
  await page.locator(".req-agents li", { hasText: "Claude Code" }).waitFor();
  const took = await agentCall("POST", "/api/requests", { action: "take", id: target.id });
  assert.equal(took.status, 200);
  const row = page.locator(".req-item", { hasText: "Make the heading say" });
  await row.locator(".req-state", { hasText: /^Claude Code working · \d\d:\d\d$/ }).waitFor();
  assert.equal(await row.getByRole("button", { name: "Cancel", exact: true }).count(), 0, "no cancel once taken");
  assert.equal(await page.locator(".req-say1").count(), 0, "the line to say goes once an agent has taken one");
  await page.locator('.board[data-file="scr-02.html"] .occ-tag', { hasText: "Claude Code is editing…" }).waitFor();
  await page.locator('.board[data-file="scr-02.html"] .pin.req-pin.is-taken .spinner').waitFor();
  // The agent writes the board twice through write_board, then finishes
  const p = path.join(env.dir, "screens/scr-02.html");
  const original = await fs.readFile(p, "utf8");
  await agentCall("POST", "/api/boards/write", { file: "scr-02.html", html: original.replace(">농가<", ">농가 목<") });
  await agentCall("POST", "/api/boards/write", { file: "scr-02.html", html: original.replace(">농가<", ">농가 목록<") });
  const fin = await agentCall("POST", "/api/requests", { action: "finish", id: target.id, status: "done", reply: "The heading says 농가 목록" });
  assert.deepEqual(fin.body.changed, ["scr-02.html"]);
  // Done: the agent's reply as the reply it is, the changed board and Undo; no state line
  await row.locator(".req-reply", { hasText: "The heading says 농가 목록" }).waitFor();
  assert.equal(await row.locator(".req-state").count(), 0);
  assert.match(await row.locator(".req-status").innerText(), /SCR-02 농가 목록[\s\S]*Undo/);
  // Undo the change takes back both writes, and only those; then it says so and offers nothing to press again
  await row.getByRole("button", { name: "Undo", exact: true }).click();
  for (let i = 0; i < 40 && (await fs.readFile(p, "utf8")) !== original; i++) await wait(100);
  assert.equal(await fs.readFile(p, "utf8"), original);
  await row.locator(".req-undone", { hasText: "Undone" }).waitFor();
  assert.equal(await row.getByRole("button", { name: "Undo", exact: true }).count(), 0);
  // After a restart the undo history is gone: no button, a plain reason instead
  await env.restart();
  await page.reload();
  await page.waitForSelector(".board");
  await page.locator(".ask-ai").click();
  const again = page.locator(".req-item", { hasText: "Make the heading say" });
  await again.locator(".req-undone", { hasText: "Can't be undone now" }).waitFor();
  assert.equal(await again.getByRole("button", { name: "Undo", exact: true }).count(), 0);
});

test("host mode · failed shows the reason and Send again; Use Easel chat leaves the request for Easel's own chat", async () => {
  const { page } = env;
  const r = (await comments()).find((x) => x.request?.attach?.kind === "tokens");
  await agentCall("POST", "/api/requests", { action: "take", id: r.id });
  await agentCall("POST", "/api/requests", { action: "finish", id: r.id, status: "failed", reply: "tokens.json has no #C94F0C to map to" });
  const row = page.locator(".req-item", { hasText: "Token check" });
  // Failed: the reason in one line, and Again
  await row.locator(".req-state", { hasText: /no #C94F0C/ }).waitFor();
  await row.getByRole("button", { name: "Again" }).click();
  await row.locator(".req-state", { hasText: /^Waiting$/ }).waitFor();
  await row.getByRole("button", { name: "More" }).click();
  await row.getByRole("button", { name: "Use Easel chat" }).click();
  await page.getByRole("textbox", { name: "Message to AI" }).waitFor();
  await page.getByRole("button", { name: "Back to requests" }).waitFor();
  assert.equal((await comments()).find((x) => x.id === r.id).forAgent, undefined);
  await page.getByRole("button", { name: "Back to requests" }).click();
  await page.locator(".req-mode").waitFor();
});

test("a view-only export shows For AI comments as ordinary comments", async () => {
  await env.api("POST", "/api/requests", { action: "create", file: "scr-02.html", path: "", text: "Exported request", author: "Hyun" });
  const r = await env.api("POST", "/api/export", { format: "web", singleFile: true });
  assert.equal(r.status, 200);
  const file = (await fs.readdir(r.body.out)).find((f) => f.endsWith(".html"));
  const html = await fs.readFile(path.join(r.body.out, file), "utf8");
  assert.match(html, /Exported request/);
  assert.doesNotMatch(html, /"forAgent"|"request":\{"state"/);
  const { page } = env;
  const viewer = await page.context().browser().newPage();
  await viewer.goto("file://" + path.join(r.body.out, file));
  await viewer.waitForSelector(".board");
  assert.equal(await viewer.locator(".req-badge, .req-status, .req-flag").count(), 0);
  await viewer.close();
  await env.api("POST", "/api/requests/settings", { mode: "chat" });
});
