// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Live share, stage 1, end to end: a local relay with both guest hosts (relay/node.mjs startLocal), the owner's canvas started with
// --relay, and guests in their own browser contexts opening the links the Share popover gives. Covers what the guest sees, live
// updates, cursors both ways, guest comments, the view link, what an edit costs, a dropped connection (last view kept, then caught
// up), Stop and a new link (both clear the view), and requests the allow-list refuses.
import assert from "node:assert/strict";
import net from "node:net";
import { after, before, test } from "node:test";

import { devices, webkit } from "playwright";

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

let env, local, links, ports;
const guests = [];
// Guests in Safari's engine: LIVE_GUEST=webkit (desktop) or webkit-iphone (an iPhone's screen, touch and user agent). The owner stays
// in Chromium (the canvas app); guests are who open links on phones and in Safari.
const GUEST = process.env.LIVE_GUEST ?? "";
let guestBrowser = null;
async function guestContext() {
  if (!GUEST) return env.page.context().browser().newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
  guestBrowser ??= await webkit.launch();
  return guestBrowser.newContext(GUEST === "webkit-iphone" ? { ...devices["iPhone 13"], locale: "en-US" } : { viewport: { width: 1280, height: 800 }, locale: "en-US" });
}
const phone = GUEST === "webkit-iphone";
/** The comments card: a panel behind a button on a phone */
async function openComments(room) {
  if (phone && !(await room.locator(".oc-clist").isVisible())) await room.click("[aria-label='Comments panel']");
}
/** Picks SCR-02 to comment on. A phone picks from the Boards list (Playwright's WebKit taps send no pointer events into frames, and
 * the canvas selects on pointerdown); a desktop clicks the board */
async function pickBoard(room) {
  if (!phone) return room.locator(".board").first().click({ position: { x: 20, y: 20 }, force: true });
  if (await room.locator(".oc-clist").isVisible()) await room.click("[aria-label='Comments panel']");
  await room.click("[aria-label='Boards']");
  await room.locator(".oc-left li, .oc-left button").filter({ hasText: "SCR-02" }).first().click();
  await openComments(room);
}
before(async () => {
  ports = { port: await freePort(), shellPort: await freePort(), roomPort: await freePort() };
  local = await startLocal(ports);
  env = await startEnv({ env: { EASEL_RELAY: local.relayUrl } });
  env.page.setDefaultTimeout(15000);
  // A board that loads a stylesheet: an edit to the board must not send the stylesheet again, an edit to the stylesheet must
  await env.write("screens/live.css", "#live-css { color: rgb(1, 2, 3); }");
  const s32 = await env.read("screens/scr-32.html");
  await env.write("screens/scr-32.html", s32.replace(/<head([^>]*)>/i, `<head$1><link rel="stylesheet" href="live.css">`).replace(/<body([^>]*)>/i, `<body$1><p id="live-css">styled</p>`));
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
  await guestBrowser?.close();
});

/** A guest in a fresh browser context (its own storage), opening a link and joining under `name` */
async function guest(url, name) {
  const ctx = await guestContext();
  // Every request the guest canvas sends up the tunnel, as the link page sees it
  await ctx.addInitScript(() => {
    if (!location.pathname.startsWith("/live/")) return;
    window.__tunnel = [];
    addEventListener("message", (e) => e.data?.t === "req" && window.__tunnel.push(e.data.p));
  });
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
  // Comment is the role picked first; the edit link starts off (it is made only after a confirm: live-edit.e2e.mjs)
  assert.equal(await page.inputValue(".live-sec .live-link input"), links.comment);
  assert.equal(links.edit, null);
  assert.equal(state.edit, "off");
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
  await openComments(room);
  await room.waitForSelector(".oc-clist .c-item");
  const listed = await room.locator(".oc-clist").textContent();
  assert.match(listed, /Owner note/);
  assert.doesNotMatch(listed, /tighten/);
  await until(async () => (await env.api("GET", "/api/live")).body.guests.some((x) => x.name === "Mina" && x.role === "comment"), 5000, "Mina in the owner's list");
  await env.page.waitForSelector(".live-people li");
  assert.match(await env.page.locator(".live-people").innerText(), /Mina/);
  assert.deepEqual(g.errors, []);
});

test("the popover shows the name guests see and changes it in place; guests get the new name", async () => {
  const { page } = env;
  const before = await page.locator(".live-me-name").innerText();
  assert.ok(before.length > 0, "the git name (or the saved one) by default");
  await page.click(".live-rename");
  await page.waitForSelector("[role=dialog] input:not([readonly])");
  // Opened from the Share popover, the dialog reads as the popover's row (from the comments it stays "Comment author")
  assert.equal(await page.getByRole("dialog", { name: "Guests see you as" }).locator("h2").innerText(), "Guests see you as");
  await page.fill("[role=dialog] input:not([readonly])", "Alex");
  await page.keyboard.press("Enter");
  // The popover may close for the dialog; the name is the comment author name, kept on this computer (localStorage), not in the folder
  if (!(await page.locator(".live-sec").count())) await page.click(".share-btn");
  await until(async () => (await page.locator(".live-me-name").innerText()) === "Alex", 5000, "the new name in the popover");
  assert.equal(await page.evaluate(() => localStorage.getItem("design-canvas:author")), "Alex");
  assert.doesNotMatch(await env.read("board.json"), /Alex/);
  // The owner among the people in the guest's dock, under the new name
  await guests[0].room().waitForSelector(".oc-vdock .live-av[aria-label='Follow Alex']", { timeout: 10000 }); // the avatar is a follow button
});

test("a change to a board file shows in the guest's view", async () => {
  const g = guests[0];
  const before = await env.read("screens/scr-02.html");
  await env.write("screens/scr-02.html", before.replace(/<body([^>]*)>/, "<body$1><p id='live-mark'>LIVE-CHANGE-42</p>"));
  await until(async () => (await boardText(g, "scr-02.html")).includes("LIVE-CHANGE-42"), 15000, "the change in the guest's board");
});

test("cursors and presence go both ways", async () => {
  const g = guests[0];
  // The guest's pointer on its canvas → a named cursor on the owner's canvas (a phone has no pointer to show)
  if (!phone) {
    const gbox = await g.page.locator("iframe").boundingBox();
    await g.page.mouse.move(gbox.x + 400, gbox.y + 400);
    await g.page.mouse.move(gbox.x + 420, gbox.y + 410);
    await env.page.waitForSelector(".live-cursor .live-cursor-name:has-text('Mina')");
  }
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
  await pickBoard(room);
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
  await pickBoard(room);
  await wait(300);
  assert.equal(await room.locator(".live-compose").count(), 0);
  assert.equal(await guestRequest(g, "POST", "/api/comments", { file: "scr-02.html", text: "from view" }), 403);
  assert.ok(!(await env.read("comments.json")).includes("from view"));
});

/** Requests the guest canvas sent through the tunnel so far */
const tunnel = (g) => g.page.evaluate(() => window.__tunnel.slice());
const frameOf = (g, file) => g.page.frames().find((x) => x.url().includes(`/screens/${file}`) && !x.url().includes("?"));

test("an edit sends the board alone; a stylesheet is sent again only when it changes", async () => {
  const g = guests[0];
  // Every board in view (a phone picked one and zoomed to it; boards far out of view are not loaded)
  if (phone) await g.room().click("[aria-label='Fit all']");
  const colour = async () => frameOf(g, "scr-32.html")?.evaluate(() => getComputedStyle(document.getElementById("live-css")).color);
  await until(async () => (await colour()) === "rgb(1, 2, 3)", 15000, "the stylesheet applied in the guest's board");
  assert.ok((await tunnel(g)).includes("/screens/live.css"));
  const n = (await tunnel(g)).length;
  const before = await env.read("screens/scr-32.html");
  await env.write("screens/scr-32.html", before.replace("styled", "styled EDIT-7"));
  await until(async () => (await boardText(g, "scr-32.html")).includes("EDIT-7"), 15000, "the edit in the guest's board");
  await wait(500);
  const after = (await tunnel(g)).slice(n);
  assert.ok(after.some((p) => p.startsWith("/screens/scr-32.html")), `the board page itself (${after})`);
  assert.ok(!after.includes("/screens/live.css"), `the stylesheet was not sent again (${after})`);
  assert.equal(await colour(), "rgb(1, 2, 3)");
  // The stylesheet itself changes: that one file goes again
  const m = (await tunnel(g)).length;
  await env.write("screens/live.css", "#live-css { color: rgb(4, 5, 6); }");
  await until(async () => (await colour()) === "rgb(4, 5, 6)", 15000, "the new stylesheet in the guest's board");
  assert.ok((await tunnel(g)).slice(m).includes("/screens/live.css"));
});

test("a dropped connection keeps the last view, read-only, and catches up when the owner is back", async () => {
  const g = guests[0]; // Mina, comment link
  const room = g.room();
  await pickBoard(room);
  await room.waitForSelector(".live-compose textarea:not([disabled])");
  const shown = await boardText(g, "scr-02.html");
  assert.ok(shown.length > 0);
  // The relay goes away (as when it restarts, or the owner's laptop sleeps: the guest cannot tell, and need not)
  await local.close();
  await room.waitForSelector(".oc-vdock .live-stamp.live-off");
  assert.match(await room.locator(".oc-vdock .live-stamp").innerText(), phone ? /Disconnected · \d\d:\d\d/ : /Disconnected · showing the last state you saw · \d\d:\d\d/);
  // Nothing went away: the boards, the comments list; writing waits, and says why
  assert.equal(await boardText(g, "scr-02.html"), shown);
  assert.ok((await room.locator(".oc-clist .c-item").count()) > 0);
  assert.ok(await room.isDisabled(".live-compose textarea"));
  assert.match(await room.locator(".live-compose .live-off-why").innerText(), /once the connection is back/);
  assert.equal(await room.locator(".live-modal").count(), 0, "no dialog");
  // A board page the guest never received: a quiet placeholder, not an error
  const placeholder = await room.evaluate(async () => {
    const f = document.createElement("iframe");
    f.src = `/b/${new URLSearchParams(location.search).get("room")}/screens/scr-15.html?never=1`;
    document.body.append(f);
    await new Promise((r) => (f.onload = r));
    const t = f.contentDocument.body.innerText;
    f.remove();
    return t;
  });
  assert.equal(placeholder.trim(), "Shows once connected");
  // The owner's share pill says it is reconnecting
  await until(async () => (await env.api("GET", "/api/live")).body.reconnecting === true, 5000, "the owner reconnecting");
  await env.page.waitForSelector(".share-btn .live-dot.wait");
  // Meanwhile a board changes on the owner's side
  const before = await env.read("screens/scr-02.html");
  await env.write("screens/scr-02.html", before.replace(/<body([^>]*)>/, "<body$1><p>WHILE-AWAY-7</p>"));
  // The relay is back: both sides reconnect by themselves, and the guest catches up on what changed
  local = await startLocal(ports);
  await until(async () => (await boardText(g, "scr-02.html")).includes("WHILE-AWAY-7"), 40000, "the change made while away");
  await room.waitForSelector(".oc-vdock .live-stamp:not(.live-off)");
  await room.waitForSelector(".live-compose textarea:not([disabled])");
  await until(async () => (await env.api("GET", "/api/live")).body.guests.some((x) => x.name === "Mina"), 10000, "Mina back in the owner's list");
  assert.equal((await env.api("GET", "/api/live")).body.reconnecting, false);
  // Joon (view link) came back too
  await until(async () => (await env.api("GET", "/api/live")).body.guests.some((x) => x.name === "Joon"), 20000, "Joon back");
  assert.deepEqual(g.errors, []);
});

test("a new link clears the old one's view; Stop clears every guest's view", async () => {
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
  // Mina came by the old comment link: her view is cleared and replaced by "link changed"; Joon (view link) stays
  await mina.page.waitForSelector("#msg:not([hidden]) h1");
  assert.equal(await mina.page.locator("#msg h1").innerText(), "This link was changed");
  assert.equal(mina.room(), undefined, "the board host frame (and all it held) is gone");
  // The old link no longer opens
  const late = await guest(oldComment, null);
  await late.page.waitForSelector("#msg:not([hidden]) h1");
  // The new one does
  const fresh2 = await guest(fresh, "Ara");
  await until(async () => (await boardText(fresh2, "scr-02.html")).length > 0, 15000, "a board via the new link");
  assert.ok(joon.room(), "the view guest is still in");

  await env.page.click(".live-sec.on .live-head .btn");
  for (const g of [joon, fresh2]) {
    await g.page.waitForSelector("#msg:not([hidden]) h1");
    assert.equal(await g.page.locator("#msg h1").innerText(), "The share has ended");
    assert.match(await g.page.locator("#msg-text").innerText(), /cleared from this tab/);
    assert.equal(g.room(), undefined, "the board host frame (and all it held) is gone");
    // Nothing to resume: a reload does not come back in
    assert.equal(await g.page.evaluate(() => sessionStorage.getItem("easel-live:link")), null);
  }
  assert.equal((await env.api("GET", "/api/live")).body.status, "off");
  // Someone away during Stop (asleep, offline) who comes back later is told it ended, not that the link is broken
  const late2 = await guest(fresh, null);
  await late2.page.waitForSelector("#msg:not([hidden]) h1");
  assert.equal(await late2.page.locator("#msg h1").innerText(), "The share has ended");
  assert.match(await late2.page.locator("#msg-text").innerText(), /Alex ended the share|The owner ended the share/);
});

test("cut off for long, the guest's view is cleared but it keeps trying, and comes back in by itself", async () => {
  const p2 = { port: await freePort(), shellPort: await freePort(), roomPort: await freePort(), staleMs: 2500 };
  let l2 = await startLocal(p2);
  const other = await startEnv({ env: { EASEL_RELAY: l2.relayUrl } });
  try {
    other.page.setDefaultTimeout(15000);
    await other.page.goto(other.url);
    await other.page.click(".share-btn");
    await other.page.click(".live-sec .live-start");
    await other.page.waitForSelector(".live-sec.on .live-link input");
    const link = (await other.api("GET", "/api/live")).body.links.comment;
    const ctx = await guestContext();
    guests.push({ ctx });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(link);
    const room = () => page.frames().find((f) => f.url().startsWith(l2.roomOrigin));
    await (await until(async () => room(), 10000, "the board host frame")).waitForSelector(".live-modal input");
    await room().fill(".live-modal input", "Mina");
    await room().click(".live-modal button[type=submit]");
    await until(async () => (await other.api("GET", "/api/live")).body.guests.some((x) => x.name === "Mina"), 10000, "Mina in");
    await l2.close();
    // First the last view, read-only; past staleMs it is cleared, with a note that it comes back
    await room().waitForSelector(".oc-vdock .live-stamp.live-off");
    await page.waitForSelector("#msg:not([hidden]) h1", { timeout: 10000 });
    assert.equal(await page.locator("#msg h1").innerText(), "Disconnected for a while, so the view was cleared");
    assert.match(await page.locator("#msg-text").innerText(), /keeps trying/);
    assert.equal(room(), undefined, "the board host frame (and all it held) is gone");
    assert.ok(await page.evaluate(() => sessionStorage.getItem("easel-live:link")), "the link is kept: not over");
    // Back: a fresh canvas, joined under the same name without asking
    l2 = await startLocal(p2);
    await until(async () => (await other.api("GET", "/api/live")).body.guests.some((x) => x.name === "Mina"), 45000, "Mina back by herself");
    await page.waitForSelector("#msg", { state: "hidden" });
    const r = await until(async () => room(), 10000, "the board host frame again");
    await r.waitForSelector(".oc-vdock .live-stamp:not(.live-off)");
    assert.equal(await r.locator(".live-modal").count(), 0, "no name prompt");
    assert.deepEqual(errors, []);
  } finally {
    await other.close();
    await l2.close();
  }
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
