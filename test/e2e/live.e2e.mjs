// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Live share, stage 1, end to end: a local relay with both guest hosts (relay/node.mjs startLocal), the owner's canvas started with
// --relay, and guests in their own browser contexts opening the links the Share popover gives. Covers what the guest sees, live
// updates, cursors both ways, guest comments, the view link, Stop, a new link, and requests the allow-list refuses.
import assert from "node:assert/strict";
import net from "node:net";
import { after, before, test } from "node:test";

import { startLocal } from "../../relay/node.mjs";
import { startEnv, wait } from "./helpers.mjs";

const freePort = () =>
  new Promise((r) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
async function until(fn, ms = 10000, what = "condition") {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await wait(50);
  }
}

let env, local, links;
const guests = [];
before(async () => {
  local = await startLocal({ port: await freePort(), shellPort: await freePort(), roomPort: await freePort() });
  env = await startEnv({ env: { EASEL_RELAY: local.relayUrl } });
  env.page.setDefaultTimeout(15000);
  await env.page.goto(env.url);
  await env.page.waitForSelector(".board iframe");
  await env.api("POST", "/api/comments", { file: "scr-02.html", path: "", text: "Owner note", author: "Hyun" });
  // A request for AI (as the request flow stores it): the owner's, never shown to guests
  const doc = JSON.parse(await env.read("comments.json"));
  doc.comments.push({ id: "creq1", file: "scr-02.html", path: "", text: "Agent, tighten this", author: "Hyun", createdAt: new Date().toISOString(), resolved: false, forAgent: true, request: { state: "waiting" } });
  await env.write("comments.json", JSON.stringify(doc));
});
after(async () => {
  for (const g of guests) await g.ctx.close().catch(() => {});
  await env?.close();
  await local?.close();
});

/** A guest in a fresh browser context (its own storage), opening a link and joining under `name` */
async function guest(url, name) {
  const ctx = await env.page.context().browser().newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url);
  const g = { ctx, page, errors, room: () => page.frames().find((f) => f.url().startsWith(local.roomOrigin)) };
  guests.push(g);
  if (name) {
    const room = await until(async () => g.room(), 10000, "the board host frame");
    await room.waitForSelector(".live-modal input");
    await room.fill(".live-modal input", name);
    await room.click(".live-modal button[type=submit]");
  }
  return g;
}
/** The text inside a guest's board frame for `file` (board frames live inside the board host frame) */
const boardText = async (g, file) => {
  const f = g.page.frames().find((x) => x.url().includes(`/screens/${file}`));
  return f ? f.evaluate(() => document.body?.innerText ?? "") : "";
};
/** A request made from the guest canvas the way its own code makes them (through the shell), answered by the owner */
const guestRequest = (g, m, p, body) =>
  g.room().evaluate(
    ([m, p, body, shell]) =>
      new Promise((resolve) => {
        const id = 900000 + Math.floor(Math.random() * 1000);
        const on = (e) => {
          if (e.data?.t === "res" && e.data.id === id) {
            removeEventListener("message", on);
            resolve(e.data.status);
          }
        };
        addEventListener("message", on);
        const buf = body ? new TextEncoder().encode(JSON.stringify(body)).buffer : undefined;
        parent.postMessage({ t: "req", id, m, p, body: buf }, shell, buf ? [buf] : []);
      }),
    [m, p, body, local.shellOrigin],
  );

test("the owner starts live share from Share and gets one link per role", async () => {
  const { page } = env;
  await page.click(".share-btn");
  await page.waitForSelector(".live-sec");
  await page.click(".live-sec .live-start");
  await page.waitForSelector(".live-sec.on .live-link input");
  const state = (await env.api("GET", "/api/live")).body;
  assert.equal(state.status, "on");
  links = state.links;
  assert.ok(links.view.startsWith(`${local.shellOrigin}/live/#`));
  assert.ok(links.comment.startsWith(`${local.shellOrigin}/live/#`));
  assert.notEqual(links.view, links.comment);
  // Comment is the role picked first; the edit role is shown but not available in this stage
  assert.equal(await page.inputValue(".live-sec .live-link input"), links.comment);
  assert.ok(await page.isDisabled(".live-role .oc-seg button:nth-child(3)"));
  await page.click(".live-role .oc-seg button:nth-child(1)");
  assert.equal(await page.inputValue(".live-sec .live-link input"), links.view);
});

test("a guest names themself, sees the boards, and the owner sees them", async () => {
  const g = await guest(links.comment, "Mina");
  await until(async () => (await boardText(g, "scr-02.html")).length > 0, 15000, "a board in the guest's view");
  const room = g.room();
  await room.waitForSelector(".oc-vdock .live-stamp");
  // Owner-only things are absent, not disabled
  for (const sel of [".ask-ai", ".share-btn", ".oc-dock .tool", "[aria-label='New board']"]) assert.equal(await room.locator(sel).count(), 0, sel);
  // The owner's request for AI is not shown to guests; the plain comment is
  await room.waitForSelector(".oc-clist .c-item");
  const listed = await room.locator(".oc-clist").innerText();
  assert.match(listed, /Owner note/);
  assert.doesNotMatch(listed, /tighten/);
  await until(async () => (await env.api("GET", "/api/live")).body.guests.some((x) => x.name === "Mina" && x.role === "comment"), 5000, "Mina in the owner's list");
  await env.page.waitForSelector(".live-people li");
  assert.match(await env.page.locator(".live-people").innerText(), /Mina/);
  assert.deepEqual(g.errors, []);
});

test("a change to a board file shows in the guest's view", async () => {
  const g = guests[0];
  const before = await env.read("screens/scr-02.html");
  await env.write("screens/scr-02.html", before.replace(/<body([^>]*)>/, "<body$1><p id='live-mark'>LIVE-CHANGE-42</p>"));
  await until(async () => (await boardText(g, "scr-02.html")).includes("LIVE-CHANGE-42"), 15000, "the change in the guest's board");
});

test("cursors and presence go both ways", async () => {
  const g = guests[0];
  // The guest's pointer on its canvas → a named cursor on the owner's canvas
  const gbox = await g.page.locator("iframe").boundingBox();
  await g.page.mouse.move(gbox.x + 400, gbox.y + 400);
  await g.page.mouse.move(gbox.x + 420, gbox.y + 410);
  await env.page.waitForSelector(".live-cursor .live-cursor-name:has-text('Mina')");
  // The share pill shows who is here
  await env.page.keyboard.press("Escape");
  await env.page.waitForSelector(".share-btn.is-live .live-av");
  // The owner's pointer → a cursor in the guest's view, with the owner's name
  await env.page.mouse.move(800, 500);
  await env.page.mouse.move(820, 520);
  await g.room().waitForSelector(".live-cursor");
  assert.ok((await g.room().locator(".oc-vdock .live-av").count()) >= 1, "the owner among the people in the guest's dock");
});

test("a guest comment reaches the owner as a guest comment, never a request for AI", async () => {
  const g = guests[0];
  const room = g.room();
  // Pick a board, write in the comments card
  await room.locator(".board").first().click({ position: { x: 20, y: 20 }, force: true });
  await room.waitForSelector(".live-compose textarea");
  await room.fill(".live-compose textarea", "Can the title be bigger?");
  await room.click(".live-compose .live-send");
  const all = await until(async () => {
    const list = JSON.parse(await env.read("comments.json")).comments;
    return list.find((c) => c.text === "Can the title be bigger?") && list;
  }, 5000, "the guest comment in comments.json");
  const c = all.find((x) => x.text === "Can the title be bigger?");
  assert.equal(c.author, "Mina");
  assert.equal(c.guest, true);
  assert.equal(c.forAgent, undefined);
  // Forged fields are dropped, and actions other than add/reply are refused
  assert.equal(await guestRequest(g, "POST", "/api/comments", { file: "scr-02.html", text: "sneaky", author: "Hyun", forAgent: true }), 200);
  const sneaky = JSON.parse(await env.read("comments.json")).comments.find((x) => x.text === "sneaky");
  assert.equal(sneaky.author, "Mina");
  assert.equal(sneaky.forAgent, undefined);
  assert.equal(await guestRequest(g, "POST", "/api/comments", { action: "forAgent", id: c.id, text: "x" }), 403);
  assert.equal(await guestRequest(g, "POST", "/api/comments", { action: "delete", id: all[0].id, text: "x" }), 403);
  // The owner's canvas marks it as a guest's
  await env.page.click(".oc-cmts-all");
  await env.page.waitForSelector(".oc-cmt-item:has-text('Can the title be bigger?') .guest-badge");
});

test("probing paths the allow-list does not name is refused", async () => {
  const g = guests[0];
  for (const p of ["/api/health", "/api/me", "/api/live", "/api/chat", "/api/file?f=scr-02.html", "/api/projects", "/api/history", "/comments.json", "/board.json", "/screens/../comments.json", "/.easel-home/registry.json"])
    assert.ok([403, 404].includes(await guestRequest(g, "GET", p)), p);
  for (const p of ["/api/edit", "/api/chat", "/api/live/stop", "/api/notes", "/api/boards/delete"]) assert.equal(await guestRequest(g, "POST", p, {}), 403, p);
  assert.equal((await env.api("GET", "/api/live")).body.status, "on", "nothing a guest asked stopped the room");
});

test("a view-link guest has no way to comment", async () => {
  const g = await guest(links.view, "Joon");
  await until(async () => (await boardText(g, "scr-02.html")).length > 0, 15000, "a board in the view guest's view");
  const room = g.room();
  await room.locator(".board").first().click({ position: { x: 20, y: 20 }, force: true });
  await wait(300);
  assert.equal(await room.locator(".live-compose").count(), 0);
  assert.equal(await guestRequest(g, "POST", "/api/comments", { file: "scr-02.html", text: "from view" }), 403);
  assert.ok(!(await env.read("comments.json")).includes("from view"));
});

test("a new link closes the old one; Stop ends every guest's view", async () => {
  const [mina, joon] = guests;
  const oldComment = links.comment;
  await env.page.click(".share-btn");
  await env.page.click(".live-role .oc-seg button:nth-child(2)"); // Comment
  await env.page.click(".live-rotate");
  const fresh = await until(async () => {
    const s = (await env.api("GET", "/api/live")).body;
    return s.links.comment !== oldComment && s.links.comment;
  }, 5000, "a new comment link");
  links.comment = fresh;
  // Mina came by the old comment link: her view is replaced by the bad-link page; Joon (view link) stays
  await mina.page.waitForSelector("#msg:not([hidden]) h1");
  assert.equal(mina.room(), undefined);
  // The old link no longer opens
  const late = await guest(oldComment, null);
  await late.page.waitForSelector("#msg:not([hidden]) h1");
  // The new one does
  const fresh2 = await guest(fresh, "Ara");
  await until(async () => (await boardText(fresh2, "scr-02.html")).length > 0, 15000, "a board via the new link");
  assert.ok(joon.room(), "the view guest is still in");

  await env.page.click(".live-sec.on .live-head .btn");
  await joon.room().waitForSelector(".live-modal[role=alertdialog]");
  await fresh2.room().waitForSelector(".live-modal[role=alertdialog]");
  assert.equal((await env.api("GET", "/api/live")).body.status, "off");
});

test("an unreachable relay shows 'not available yet' in the popover", async () => {
  const port = await freePort();
  const other = await startEnv({ env: { EASEL_RELAY: `ws://127.0.0.1:${port}/live/ws` } });
  try {
    await other.page.goto(other.url);
    await other.page.click(".share-btn");
    await other.page.click(".live-sec .live-start");
    await other.page.waitForSelector(".live-sec h4:has-text('available yet')");
    assert.equal((await other.api("GET", "/api/live")).body.status, "unavailable");
  } finally {
    await other.close();
  }
});
