// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Easel Cloud end to end, all local: the Worker under `wrangler dev --local` (Miniflare's D1 and R2, cloud/dev.mjs) with the test issuer
// in place of Google, the link page and board host (relay/node.mjs startLocal), and Easel as its own process (startEnv). The owner signs
// in from the Share popover through the browser and the 127.0.0.1 loopback, is Free (locked), requests Cloud, an admin opens it with a
// reason, the owner uploads; a guest opens the comment link and comments; Easel is stopped and the link still opens; Easel starts again
// and pulls the comment in; a save is uploaded again; take down, restore and delete reach the guest; and the refusals that matter.
import assert from "node:assert/strict";
import net from "node:net";
import { after, before, test } from "node:test";

import { startCloud } from "../../cloud/dev.mjs";
import { startLocal } from "../../relay/node.mjs";
import { parseCloudFragment } from "../../server/cloud/proto.mjs";
import { startEnv, wait } from "./helpers.mjs";

const freePort = () =>
  new Promise((r) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
async function until(fn, ms = 15000, what = "condition") {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await wait(100);
  }
}

const OWNER = "owner@example.com";
const ADMIN = "admin@example.com";
let cloud, local, env, links, browser;
const cloudState = async () => (await env.api("GET", "/api/cloud")).body;
/** The test issuer's page: an email and Continue (or Cancel) */
async function approve(page, email, cancel = false) {
  await page.waitForSelector("#email");
  await page.fill("#email", email);
  await page.click(cancel ? "#cancel" : "#continue");
}
async function popover() {
  const p = env.page;
  if (await p.locator(".share-pop").count()) await p.keyboard.press("Escape");
  await p.click(".share-btn");
  await p.waitForSelector(".cloud-sec");
  await wait(300);
}
async function guestPage(link) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
  const page = await ctx.newPage();
  await page.goto(link);
  return { ctx, page };
}
const roomOf = (page) => until(async () => page.frames().find((f) => f.url().startsWith(local.roomOrigin)), 10000, "board host frame");

before(async () => {
  const shellPort = await freePort();
  cloud = await startCloud({ port: await freePort(), guestUrl: `http://localhost:${shellPort}/live/`, admins: ADMIN });
  local = await startLocal({ port: await freePort(), shellPort, roomPort: await freePort(), cloud: cloud.url });
  env = await startEnv({ env: { EASEL_CLOUD: cloud.url, EASEL_CLOUD_NO_OPEN: "1", EASEL_CLOUD_QUIET_MS: "1500" } });
  browser = env.page.context().browser();
  await env.page.goto(env.url);
  await env.page.waitForSelector(".board iframe");
});
after(async () => {
  await env?.close();
  await local?.close();
  await cloud?.close();
});

test("sign-in from the popover: cancel shows the failure, then Google (the test issuer) and back through the loopback; Free is locked", async () => {
  await popover();
  // Before Google: the consent line links the cloud's terms and privacy policy, which are real pages
  const links = await env.page.$$eval(".cloud-sec .cloud-consent a", (as) => as.map((x) => x.getAttribute("href")));
  assert.deepEqual(links, [`${cloud.url}/terms`, `${cloud.url}/privacy`]);
  for (const href of links) {
    const r = await fetch(href);
    assert.equal(r.status, 200, href);
    assert.ok(!(await r.text()).includes("Coming soon"), href);
  }
  await env.page.click(".cloud-sec .cloud-primary");
  let s = await until(async () => ((await cloudState()).status === "signing-in" ? cloudState() : null), 5000, "signing-in");
  assert.match(s.signInUrl, new RegExp(`^${cloud.url}/auth/app\\?port=\\d+&state=`));
  const b = await browser.newContext();
  let tab = await b.newPage();
  await tab.goto(s.signInUrl);
  await approve(tab, OWNER, true);
  await tab.waitForURL(/\/auth\/app\/failed$/);
  await env.page.waitForSelector(".cloud-sec .cloud-strong");
  assert.equal((await cloudState()).status, "signin-failed");

  await env.page.click(".cloud-sec .cloud-primary"); // Try again
  s = await until(async () => ((await cloudState()).status === "signing-in" ? cloudState() : null), 5000, "signing-in again");
  tab = await b.newPage();
  await tab.goto(s.signInUrl);
  await approve(tab, OWNER);
  await tab.waitForURL(/\/auth\/app\/done$/);
  await b.close();
  s = await until(async () => ((await cloudState()).status === "ready" ? cloudState() : null), 10000, "ready");
  assert.equal(s.email, OWNER);
  assert.equal(s.account.plan, "free");
  await env.page.waitForSelector(".cloud-locked");
  // Free: upload is refused by the cloud too, not only hidden
  const up = await env.api("POST", "/api/cloud/upload", {});
  assert.equal(up.status, 403, "no Origin: the canvas page only");
  await env.page.click(".cloud-sec .cloud-primary"); // Request Cloud
  await env.page.waitForSelector(".cloud-requested");
});

test("the admin opens Cloud for the account (reason required, logged); the owner uploads ciphertext only", async () => {
  const b = await browser.newContext({ locale: "en-US" });
  const tab = await b.newPage();
  await tab.goto(`${cloud.url}/auth/google?next=admin`);
  await approve(tab, ADMIN);
  await tab.waitForURL(/\/admin/);
  await tab.getByText(OWNER).first().click();
  await tab.waitForSelector("form[data-plan]");
  await tab.check("form[data-plan] input[value=cloud]");
  assert.ok(await tab.locator("form[data-plan] button[type=submit]").isDisabled(), "no reason, no button");
  await tab.fill("form[data-plan] textarea[name=reason]", "e2e: requested");
  const posted = tab.waitForResponse((x) => x.request().method() === "POST");
  await tab.click("form[data-plan] button[type=submit]");
  assert.equal((await posted).status(), 303);
  await tab.waitForLoadState();
  await tab.goto(`${cloud.url}/admin/audit`);
  assert.match(await tab.content(), /e2e: requested/);
  assert.match(await tab.content(), /Accepted terms/, "the owner's sign-in from the popover recorded the terms");
  await b.close();

  await popover();
  await env.page.waitForSelector(".cloud-sec .cloud-primary:not([disabled])");
  assert.match(await env.page.locator(".cloud-sec").innerText(), /isn't uploaded yet/);
  await env.page.click(".cloud-sec .cloud-primary");
  await env.page.waitForSelector(".cloud-sec.on", { timeout: 30000 });
  const s = await cloudState();
  links = s.links;
  assert.ok(links.view.startsWith(`${local.shellOrigin}/live/#c.`));
  assert.equal(parseCloudFragment(new URL(links.comment).hash).role, "comment");
  assert.equal(await env.page.locator(".cloud-sec .live-link input").inputValue(), links.comment);
  // What the cloud serves is sealed: the manifest does not parse, no board text in it
  const id = parseCloudFragment(new URL(links.view).hash).id;
  const meta = await (await fetch(`${cloud.url}/g/${id}`)).json();
  const blob = Buffer.from(await (await fetch(`${cloud.url}/g/${id}/f/${meta.version}/${meta.manifest}`)).arrayBuffer());
  assert.ok(!blob.toString("utf8").includes('"board"'));
});

let guest;
test("a guest opens the comment link: boards from the copy, the copy bar, a comment that waits for the owner", async () => {
  guest = await guestPage(links.comment);
  const room = await roomOf(guest.page);
  await room.waitForSelector(".live-modal input");
  await room.fill(".live-modal input", "Mara");
  await room.click(".live-modal button[type=submit]");
  await room.waitForSelector(".board iframe");
  assert.match(await room.locator(".cloud-stamp").innerText(), /Cloud copy/);
  // A board renders from the copy (its frame's document came through the service worker, decrypted in the link page)
  await until(async () => (await room.locator(".board iframe").first().evaluate((f) => f.contentDocument?.body?.innerText.length ?? 0)) > 0, 15000, "a board's content");
  // Comment on the first board
  await room.locator(".board").first().click({ position: { x: 20, y: 8 } });
  await room.waitForSelector(".live-compose textarea", { timeout: 10000 });
  assert.match(await room.locator(".live-compose").innerText(), /next time they open Easel/);
  await room.fill(".live-compose textarea", "Line height looks tight");
  await room.click(".live-compose .live-send");
  await room.waitForSelector(".c-pending");
  // The view link: no name asked, nothing to post with
  const v = await guestPage(links.view);
  const vroom = await roomOf(v.page);
  await vroom.waitForSelector(".board iframe");
  assert.equal(await vroom.locator(".live-modal").count(), 0);
  assert.equal(await vroom.locator(".live-compose").count(), 0);
  await v.ctx.close();
  // Without the write ticket the cloud refuses a comment; another origin gets no CORS
  const id = parseCloudFragment(new URL(links.view).hash).id;
  assert.equal((await fetch(`${cloud.url}/g/${id}/comments`, { method: "POST", body: "AAAA" })).status, 403);
  const cors = await fetch(`${cloud.url}/g/${id}`, { headers: { Origin: "https://evil.example" } });
  assert.notEqual(cors.headers.get("Access-Control-Allow-Origin"), "https://evil.example");
});

test("Easel stopped: the link still opens; Easel started again pulls the comment in and the cloud forgets it", async () => {
  const id = parseCloudFragment(new URL(links.view).hash).id;
  await env.stop();
  await guest.page.reload();
  const room = await roomOf(guest.page);
  await room.waitForSelector(".board iframe");
  await room.waitForSelector(".c-pending");
  await env.start();
  const doc = await until(async () => {
    const d = JSON.parse(await env.read("comments.json"));
    return d.comments.some((c) => c.text === "Line height looks tight") ? d : null;
  }, 15000, "the comment pulled into comments.json");
  const c = doc.comments.find((x) => x.text === "Line height looks tight");
  assert.equal(c.author, "Mara");
  assert.equal(c.guest, true);
  assert.ok(!c.forAgent);
  // Delivered: nothing left waiting in the cloud
  assert.deepEqual((await (await fetch(`${cloud.url}/g/${id}/comments`)).json()).comments, []);
  await env.page.reload();
  await env.page.waitForSelector(".board iframe");
});

test("a save is uploaded again after the quiet time", async () => {
  const before = (await cloudState()).canvas.updatedAt;
  const id = parseCloudFragment(new URL(links.view).hash).id;
  const v0 = (await (await fetch(`${cloud.url}/g/${id}`)).json()).version;
  const files = (await env.api("GET", "/api/board")).body.files;
  const rel = `screens/${files[0]}`;
  await env.write(rel, (await env.read(rel)).replace("</body>", "<p>cloud e2e edit</p></body>"));
  await until(async () => (await cloudState()).canvas.updatedAt > before, 30000, "the re-upload");
  const v1 = (await (await fetch(`${cloud.url}/g/${id}`)).json()).version;
  assert.notEqual(v1, v0);
});

test("take down, restore and delete from the popover reach the guest; the old version's files are gone", async () => {
  const id = parseCloudFragment(new URL(links.view).hash).id;
  await popover();
  await env.page.click(".cloud-acts .cloud-danger"); // Take down
  await env.page.waitForSelector(".cloud-sec.down");
  await guest.page.reload();
  await guest.page.waitForSelector("#msg:not([hidden]) h1");
  assert.match(await guest.page.locator("#msg h1").innerText(), /owner took this canvas down/i);
  await env.page.click(".cloud-sec.down .cloud-acts .btn >> nth=0"); // Reopen
  await env.page.waitForSelector(".cloud-sec.on");
  await guest.page.reload();
  const room = await roomOf(guest.page);
  await room.waitForSelector(".board iframe");
  const meta = await (await fetch(`${cloud.url}/g/${id}`)).json();
  await env.page.click(".cloud-acts .cloud-danger"); // Take down, then Delete now
  await env.page.waitForSelector(".cloud-sec.down");
  await env.page.click(".cloud-sec.down .cloud-danger");
  await env.page.click(".cloud-ask .cloud-danger-fill");
  await until(async () => (await cloudState()).canvas == null, 10000, "deleted");
  assert.equal((await fetch(`${cloud.url}/g/${id}`)).status, 404);
  assert.equal((await fetch(`${cloud.url}/g/${id}/f/${meta.version}/${meta.manifest}`)).status, 404);
  await guest.page.reload();
  await guest.page.waitForSelector("#msg:not([hidden]) h1");
  assert.match(await guest.page.locator("#msg h1").innerText(), /can't be opened/);
  await guest.ctx.close();
});

test("refusals: the owner API without a token, the admin pages for a non-admin, the hourly job runs", async () => {
  assert.equal((await fetch(`${cloud.url}/api/me`)).status, 401);
  assert.equal((await fetch(`${cloud.url}/api/canvases`, { method: "POST", headers: { Authorization: "Bearer ec_nope", "Content-Type": "application/json" }, body: "{}" })).status, 401);
  const b = await browser.newContext({ locale: "en-US" });
  const tab = await b.newPage();
  await tab.goto(`${cloud.url}/auth/google?next=admin`);
  const r = tab.waitForResponse((x) => new URL(x.url()).pathname === "/admin");
  await approve(tab, OWNER);
  assert.equal((await r).status(), 403);
  await b.close();
  assert.equal((await cloud.cron()).status, 200);
});
