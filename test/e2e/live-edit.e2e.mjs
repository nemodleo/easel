// AI-generated with Claude Code, 2026-12-06, reviewed by Hyun Park
// Live share, edit links, end to end with a local relay (relay/node.mjs startLocal): the owner turns the edit link on (after the confirm),
// a guest joins by it and edits a board's text in place and a style, the file and the owner's canvas change, History shows the guest's
// name, the guest undoes their own change, the owner undoes all of a guest's changes at once, Stop editing refuses the guest's next edit
// (view and comments go on), and view and comment links cannot edit at all.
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
const FILE = "scr-02.html";

before(async () => {
  local = await startLocal({ port: await freePort(), shellPort: await freePort(), roomPort: await freePort() });
  env = await startEnv({ env: { EASEL_RELAY: local.relayUrl } });
  env.page.setDefaultTimeout(15000);
  // A heading the guest edits: the first element in <body>, so its path is "0"
  const html = await env.read(`screens/${FILE}`);
  await env.write(`screens/${FILE}`, html.replace(/<body([^>]*)>/i, `<body$1><h1 id="le-title" style="font-size: 40px; margin: 0; padding: 8px 0;">EDIT-ME</h1>`));
  await env.page.goto(env.url);
  await env.page.waitForSelector(".board iframe");
});
after(async () => {
  for (const g of guests) await g.ctx.close().catch(() => {});
  await env?.close();
  await local?.close();
});

async function guest(url, name) {
  const ctx = await env.page.context().browser().newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url);
  const g = { ctx, page, errors, room: () => page.frames().find((f) => f.url().startsWith(local.roomOrigin)) };
  guests.push(g);
  const room = await until(async () => g.room(), 10000, "the board host frame");
  await room.waitForSelector(".live-modal input");
  await room.fill(".live-modal input", name);
  await room.click(".live-modal button[type=submit]");
  return g;
}
const boardFrame = (page, file) => page.frames().find((x) => x.url().includes(`/screens/${file}`) && !x.url().includes("?"));
const boardText = async (page, file) => (await boardFrame(page, file)?.evaluate(() => document.body?.innerText ?? "")) ?? "";
/** A request made from the guest canvas the way its own code makes them (through the shell); resolves to the status */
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
const file = () => env.read(`screens/${FILE}`);

test("the edit link starts off and is made after the confirm", async () => {
  const { page } = env;
  await page.click(".share-btn");
  await page.click(".live-sec .live-start");
  await page.waitForSelector(".live-sec.on .live-link input");
  let state = (await env.api("GET", "/api/live")).body;
  assert.equal(state.edit, "off");
  assert.equal(state.links.edit, null);
  // Edit asks first; Cancel leaves it off
  await page.click(".live-role .oc-seg button:nth-child(3)");
  await page.waitForSelector(".live-confirm");
  assert.match(await page.locator(".live-confirm").innerText(), /Turn on the edit link\?/);
  await page.click(".live-confirm .btn:not(.primary)");
  assert.equal((await env.api("GET", "/api/live")).body.edit, "off");
  await page.click(".live-role .oc-seg button:nth-child(3)");
  await page.click(".live-confirm-ok");
  state = await until(async () => {
    const s = (await env.api("GET", "/api/live")).body;
    return s.edit === "on" && s.links.edit && s;
  }, 5000, "the edit link");
  links = state.links;
  await until(async () => (await page.inputValue(".live-sec .live-link input")) === links.edit, 5000, "the edit link shown");
  assert.notEqual(links.edit, links.comment);
  await page.waitForSelector(".live-edit-stop");
});

test("an edit-link guest edits text in place; the file and the owner's canvas change", async () => {
  const g = await guest(links.edit, "Jiu");
  await until(async () => (await boardText(g.page, FILE)).includes("EDIT-ME"), 15000, "the board in the guest's view");
  const room = g.room();
  // The guest's tools: select, hand, note; undo and redo; "Live · owner · Edit"
  await room.waitForSelector(".oc-vdock .tool");
  assert.equal(await room.locator(".oc-vdock .tool").count(), 3);
  assert.match(await room.locator(".oc-vdock .live-stamp").innerText(), /Edit/);
  // Things guests never get, even with the edit link
  for (const sel of [".ask-ai", ".share-btn", "[aria-label='New board']"]) assert.equal(await room.locator(sel).count(), 0, sel);
  // The owner's share pill: a pencil in place of the dot
  await env.page.keyboard.press("Escape");
  await env.page.waitForSelector(".share-btn .live-pencil");

  // Zoom to the board so the heading is big enough to hit
  await room.locator(".oc-left button, .oc-left li").filter({ hasText: "SCR-02" }).first().click();
  await wait(600);
  const box = await until(async () => boardFrame(g.page, FILE).locator("#le-title").boundingBox(), 5000, "the heading's box");
  await g.page.mouse.dblclick(box.x + 30, box.y + box.height / 2);
  await until(async () => boardFrame(g.page, FILE).evaluate(() => document.activeElement?.id === "le-title"), 5000, "the heading in text editing");
  await g.page.keyboard.press("ControlOrMeta+a");
  await g.page.keyboard.type("EDITED BY JIU");
  await g.page.keyboard.press("Enter");
  await until(async () => (await file()).includes("EDITED BY JIU"), 10000, "the text in the file");
  assert.doesNotMatch(await file(), /EDIT-ME/);
  await until(async () => (await boardText(env.page, FILE)).includes("EDITED BY JIU"), 10000, "the text on the owner's canvas");
  // The selection shows on the owner's canvas as "Jiu editing"
  await env.page.waitForSelector(".live-sel-tag:has-text('Jiu')");
  // The right card is the guest's Properties
  await room.waitForSelector(".guest-props");
  assert.deepEqual(g.errors, []);
});

test("a style change goes up as one operation; dangerous values and other attributes are refused", async () => {
  const g = guests[0];
  assert.equal(await guestRequest(g, "POST", "/api/guest/edit", { op: "style", file: FILE, path: "0", tag: "h1", props: { color: "rgb(200, 10, 20)" } }), 200);
  await until(async () => /color: ?rgb\(200, 10, 20\)/.test(await file()), 5000, "the colour in the file");
  for (const props of [{ color: "red;background:url(x)" }, { background: "url(https://x.test/a.png)" }, { "font-family": "</style><script>alert(1)</script>" }, { onclick: "alert(1)" }])
    assert.equal(await guestRequest(g, "POST", "/api/guest/edit", { op: "style", file: FILE, path: "0", tag: "h1", props }), 400, JSON.stringify(props));
  assert.equal(await guestRequest(g, "POST", "/api/guest/edit", { op: "text", file: FILE, path: "0", tag: "h1", text: "<img src=x onerror=alert(1)>" }), 200);
  const html = await file();
  assert.ok(!html.includes("<img src=x"), "text is stored escaped");
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.equal(await guestRequest(g, "POST", "/api/guest/edit", { op: "style", file: "../board.json", path: "0", tag: "h1", props: { color: "red" } }), 400);
  assert.equal(await guestRequest(g, "POST", "/api/edit", { file: FILE, op: "setText", path: "0", text: "x" }), 403);
});

test("History shows the guest's name; the guest undoes their own change", async () => {
  const g = guests[0];
  const steps = (await env.api("GET", "/api/activity")).body.steps ?? [];
  const mine = steps.filter((s) => s.guest?.name === "Jiu");
  assert.ok(mine.length >= 3, `the guest's steps carry the guest (${mine.length})`);
  // Undo in the dock: the last change (the escaped text) goes, the colour stays
  const room = g.room();
  await room.click(".oc-vdock [aria-label='Undo']");
  await until(async () => !(await file()).includes("&lt;img src=x"), 5000, "the guest's last change undone");
  assert.match(await file(), /color: ?rgb\(200, 10, 20\)/);
  assert.match(await file(), /EDITED BY JIU/);
  // The owner changes the element after the guest: the guest's undo of the colour is refused, named
  const r = await env.api("POST", "/api/edit", { file: FILE, op: "setStyle", path: "0", prop: "letter-spacing", value: "1px" });
  assert.equal(r.status, 200);
  await room.click(".oc-vdock [aria-label='Undo']");
  await room.waitForSelector(".toast:has-text(\"Can't undo\")");
  assert.match(await file(), /color: ?rgb\(200, 10, 20\)/);
});

test("the owner undoes all of a guest's changes at once from History", async () => {
  const g = guests[0];
  // A fresh change on a note the guest adds, and another text change
  assert.equal(await guestRequest(g, "POST", "/api/guest/edit", { op: "note-add", kind: "sticky", x: 10, y: 10, text: "JIU NOTE" }), 200);
  await until(async () => (await env.read("board.json")).includes("JIU NOTE"), 5000, "the note in board.json");
  const { page } = env;
  await page.getByRole("button", { name: "History", exact: true }).click();
  const group = page.locator(".oc-hgroup").filter({ hasText: "Jiu" });
  await group.waitFor();
  assert.match(await group.innerText(), /changes?/);
  await group.locator(".oc-hgroup-undo").click();
  await until(async () => !(await env.read("board.json")).includes("JIU NOTE"), 5000, "the note gone");
  // The owner's own change after the guest's stays; the guest's text (changed since by the owner on the same element) is kept
  assert.match(await file(), /letter-spacing: ?1px/);
  await page.keyboard.press("Escape");
});

test("Stop editing: the guest's tools go, edits are refused, view and comments go on; Reopen brings them back", async () => {
  const g = guests[0];
  const room = g.room();
  const { page } = env;
  await page.click(".share-btn");
  await page.click(".live-edit-stop");
  await until(async () => (await env.api("GET", "/api/live")).body.edit === "paused", 5000, "editing stopped");
  await room.waitForSelector(".toast:has-text('stopped editing')");
  await until(async () => (await room.locator(".oc-vdock .tool").count()) === 0, 5000, "the tools gone");
  assert.equal(await room.locator(".guest-props").count(), 0);
  assert.equal(await guestRequest(g, "POST", "/api/guest/edit", { op: "style", file: FILE, path: "0", tag: "h1", props: { color: "blue" } }), 403);
  assert.equal(await guestRequest(g, "POST", "/api/guest/undo", {}), 403);
  // Comments still work for the edit link
  assert.equal(await guestRequest(g, "POST", "/api/comments", { file: FILE, path: "", text: "still here" }), 200);
  // Reopen
  await page.click(".live-edit-resume");
  await until(async () => (await env.api("GET", "/api/live")).body.edit === "on", 5000, "editing reopened");
  await room.waitForSelector(".oc-vdock .tool");
  assert.equal(await guestRequest(g, "POST", "/api/guest/edit", { op: "style", file: FILE, path: "0", tag: "h1", props: { color: "blue" } }), 200);
  await page.keyboard.press("Escape");
});

test("view and comment links cannot edit", async () => {
  for (const [role, name] of [["view", "Joon"], ["comment", "Mina"]]) {
    const g = await guest(links[role], name);
    await until(async () => (await boardText(g.page, FILE)).length > 0, 15000, `a board in the ${role} guest's view`);
    const room = g.room();
    assert.equal(await room.locator(".oc-vdock .tool").count(), 0);
    for (const p of ["/api/guest/edit", "/api/guest/undo", "/api/guest/redo", "/api/guest/select"]) assert.equal(await guestRequest(g, "POST", p, { op: "style", file: FILE, path: "0", tag: "h1", props: { color: "green" } }), 403, `${role} ${p}`);
    assert.equal(await guestRequest(g, "GET", "/api/guest/state"), 403);
  }
  assert.doesNotMatch(await file(), /color: ?green/);
});
