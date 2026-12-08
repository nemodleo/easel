// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Korean captures of the Easel Cloud popover states for the PR (docs/pr/cloud/popover-*.png). The real Easel server and app (dist must be
// built) against the cloud Worker run in this process (test/cloud-shim.mjs, cloud/test-issuer.mjs): nothing leaves this machine.
// States are reached the way they happen (sign-in through the loopback, uploads) or, for the operator's side, by setting the row.
// Run: node tools/cloud-captures.mjs [outdir]
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import { createIssuer } from "../cloud/test-issuer.mjs";
import { handle } from "../cloud/src/worker.mjs";
import { createServer } from "../server/index.mjs";
import { attach, extraRoutes } from "../server/routes.mjs";
import { startLocal } from "../relay/node.mjs";
import { b64u, commentAad, deriveCloud, parseCloudFragment, sealJson } from "../server/cloud/proto.mjs";
import { fakeD1, fakeR2, serveWorker } from "../test/cloud-shim.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = path.resolve(process.argv[2] ?? path.join(ROOT, "docs/pr/cloud"));
const API = "https://cloud.easel.d-t-it.com";
const ISS = "http://issuer.test";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

const issuer = await createIssuer({ issuer: ISS });
const env = { DB: fakeD1(), BLOBS: fakeR2(), PUBLIC_URL: API, GUEST_URL: "https://easel.d-t-it.com/live/", GUEST_ORIGIN: "https://easel.d-t-it.com", CONTACT: "hello@d-t-it.com", GOOGLE_ISSUER: ISS, GOOGLE_AUTH_URL: `${ISS}/authorize`, GOOGLE_TOKEN_URL: `${ISS}/token`, GOOGLE_JWKS_URL: `${ISS}/jwks`, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", __mailSink: [], DEBUG: process.env.CLOUD_DEBUG };
const realFetch = globalThis.fetch;
/** gate: while set, uploads of files wait on it (the "uploading" capture); offline: uploads fail as if the network were gone */
let gate = null;
let offline = false;
async function cloudFetch(input, init = {}) {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith(API)) {
    if (/\/uploads\/[^/]+\/\d+$/.test(url) && init.method === "PUT") {
      if (offline) throw new TypeError("fetch failed");
      if (gate && !url.endsWith("/0")) await gate.promise;
    }
    const h = new Headers(init.headers ?? {});
    h.set("CF-Connecting-IP", "203.0.113.7");
    return handle(new Request(url, { ...init, headers: h, duplex: "half" }), env);
  }
  if (url === `${ISS}/jwks`) return Response.json(issuer.jwks());
  if (url === `${ISS}/token`) {
    const r = await issuer.token(new URLSearchParams(String(init.body)));
    return Response.json(r.body, { status: r.status });
  }
  return realFetch(input, init);
}
globalThis.fetch = cloudFetch;
async function browserSignIn(url, email, cancel = false) {
  const start = await cloudFetch(url, { redirect: "manual" });
  const bind = start.headers.getSetCookie()[0].split(";")[0];
  const auth = new URL(start.headers.get("Location"));
  const q = cancel ? `error=access_denied&state=${auth.searchParams.get("state")}` : `code=${issuer.approve(auth.searchParams, email)}&state=${auth.searchParams.get("state")}`;
  const back = await cloudFetch(`${API}/auth/callback?${q}`, { headers: { Cookie: bind }, redirect: "manual" });
  if (process.env.CAP_DEBUG) console.log("sign-in", start.status, back.status, back.headers.get("Location"));
  await realFetch(back.headers.get("Location"), { redirect: "manual" });
}

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "easel-cloud-cap-"));
const dir = path.join(tmp, "온보딩 리디자인");
await fs.cp(path.join(ROOT, "examples/demo"), dir, { recursive: true });
let signInUrl = null;
const app = await createServer({ dir, port: await freePort(), dev: false, extraRoutes });
await attach(app, { cloud: API, cloudOptions: { home: path.join(tmp, "home"), fetchImpl: cloudFetch, open: (u) => (signInUrl = u), quietMs: 3600_000 } });
const base = app.url ?? `http://localhost:${app.port}`;
await fs.mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "ko-KR", deviceScaleFactor: 2 });
  await ctx.addInitScript(() => {
    localStorage.setItem("design-canvas:author", "박현");
    localStorage.setItem("design-canvas:lang", "ko");
  });
  const page = await ctx.newPage();
  await page.goto(base);
  await page.waitForSelector(".board iframe");
  await wait(800);
  const pop = page.locator(".share-pop");
  async function open() {
    if (await pop.count()) await page.keyboard.press("Escape");
    await wait(150);
    await page.click(".share-btn");
    await wait(700);
  }
  /** The live share and cloud sections of the popover (the export rows below are unchanged) */
  async function shot(name, { all = false } = {}) {
    await page.evaluate(() => document.activeElement?.blur());
    await wait(300);
    const box = await pop.boundingBox();
    const sec = await page.locator(".cloud-sec").boundingBox();
    const clip = all ? box : { x: box.x, y: box.y, width: box.width, height: sec.y + sec.height - box.y + 8 };
    await page.screenshot({ path: path.join(OUT, `popover-${name}.png`), clip });
    console.log("captured", name);
  }
  const db = env.DB;
  const acct = () => db.prepare("SELECT id FROM accounts WHERE email = 'hyun.park@gmail.com'").first("id");

  await open();
  await shot("1-signed-out", { all: true });
  await page.click(".cloud-sec .cloud-primary");
  await wait(400);
  await shot("1b-signing-in");
  await browserSignIn(signInUrl, "hyun.park@gmail.com", true);
  await wait(400);
  await shot("1c-signin-failed");
  await page.click(".cloud-sec .cloud-primary");
  await wait(300);
  await browserSignIn(signInUrl, "hyun.park@gmail.com");
  await wait(600);
  await shot("2-free");
  await page.click(".cloud-sec .cloud-primary");
  await wait(400);
  await shot("2b-requested");

  // The operator opens Cloud; three canvases already up elsewhere (46MB)
  const a = await acct();
  await db.prepare("UPDATE accounts SET plan = 'cloud', requested_at = NULL WHERE id = ?1").bind(a).run();
  for (const [i, mb] of [[1, 20], [2, 14], [3, 12]]) await db.prepare("INSERT INTO canvases (id, account_id, name, write_hash, status, version, bytes, files, boards, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'open', 1, ?5, 10, 4, ?6, ?6)").bind(`o${String(i).padStart(15, "0")}`, a, `다른 캔버스 ${i}`, "0".repeat(64), mb * 1048576, Date.now()).run();
  await open();
  await shot("3-cloud-not-uploaded");

  // f: the canvas count is full
  for (let i = 4; i <= 20; i++) await db.prepare("INSERT INTO canvases (id, account_id, name, write_hash, status, version, bytes, files, boards, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'open', 1, 1048576, 1, 1, ?5, ?5)").bind(`o${String(i).padStart(15, "0")}`, a, `캔버스 ${i}`, "0".repeat(64), Date.now()).run();
  await open();
  await shot("f-count-full");
  await db.prepare("DELETE FROM canvases WHERE name LIKE '캔버스 %'").run();

  // f: one canvas over 100MB (a 101MB video in assets)
  const big = path.join(dir, "assets/hero.mp4");
  await fs.mkdir(path.dirname(big), { recursive: true });
  await fs.writeFile(big, Buffer.alloc(101 * 1048576, 1));
  const screen = path.join(dir, "screens", (await fs.readdir(path.join(dir, "screens"))).find((f) => f.endsWith(".html")));
  const before = await fs.readFile(screen, "utf8");
  await fs.writeFile(screen, before.replace("</body>", '<video src="../assets/hero.mp4"></video></body>'));
  await open();
  await wait(1500);
  await shot("f-too-big");
  await fs.rm(big);
  await fs.writeFile(screen, before);

  // a: uploading (held at the files), then done
  gate = Promise.withResolvers();
  await open();
  await wait(800);
  await page.click(".cloud-sec .cloud-primary");
  await wait(1200);
  await shot("a-uploading");
  gate.resolve();
  gate = null;
  await page.waitForSelector(".cloud-sec.on");
  // A few views and two comments left in the cloud since
  const cid = await db.prepare("SELECT id FROM canvases WHERE name NOT LIKE '다른%' AND account_id = ?1").bind(a).first("id");
  const d = Math.floor(Date.now() / 86400000);
  await db.prepare("INSERT INTO views (canvas_id, day, n) VALUES (?1, ?2, 42)").bind(cid, d).run();
  for (const n of [1, 2]) await db.prepare("INSERT INTO comments (id, canvas_id, ct, created_at) VALUES (?1, ?2, 'x', ?3)").bind(`cm${n}`, cid, Date.now()).run();
  await db.prepare("UPDATE canvases SET updated_at = ?1 WHERE id = ?2").bind(Date.now() - 120_000, cid).run();
  await open();
  await shot("4-uploaded", { all: true });
  await db.prepare("DELETE FROM comments").run();
  await page.keyboard.press("Escape");

  // ---- the guest side: the link page and board host (relay/node.mjs) reading the copy from the Worker over loopback HTTP
  const srv = await serveWorker(handle, env);
  const local = await startLocal({ port: await freePort(), shellPort: await freePort(), roomPort: await freePort(), cloud: srv.url });
  env.GUEST_ORIGIN = local.shellOrigin;
  try {
    const st = await (await realFetch(`${base}/api/cloud`)).json();
    const frag = new URL(st.links.comment).hash;
    const f = parseCloudFragment(frag);
    // 민아 left a comment from her own browser earlier; the owner's Easel has not taken it yet
    const key = await deriveCloud(f.secret, f.id);
    const board0 = (await realFetch(`${base}/api/board`).then((r) => r.json())).files[0];
    await realFetch(`${srv.url}/g/${f.id}/comments`, { method: "POST", headers: { "X-Easel-Write": b64u(f.write), Origin: local.shellOrigin }, body: b64u(await sealJson(key, commentAad(f.id), { file: board0, path: "", text: "시간표 줄 간격이 좁아 보여요.", author: "민아" })) });
    const gctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ko-KR", deviceScaleFactor: 2 });
    const g = await gctx.newPage();
    const roomFrame = async () => {
      for (let i = 0; i < 100; i++) {
        const fr = g.frames().find((x) => x.url().startsWith(local.roomOrigin));
        if (fr) return fr;
        await wait(100);
      }
      throw new Error("no board host frame");
    };
    await g.goto(`${local.shellOrigin}/live/${frag}`);
    let room = await roomFrame();
    await room.waitForSelector(".live-modal input");
    await wait(300);
    await g.screenshot({ path: path.join(OUT, "guest-name.png") });
    console.log("captured guest-name");
    await room.fill(".live-modal input", "지우");
    await room.click(".live-modal button[type=submit]");
    await room.waitForSelector(".board iframe");
    await wait(2500);
    await g.screenshot({ path: path.join(OUT, "guest-copy.png") });
    console.log("captured guest-copy");
    // A view link: no name asked, no comment box
    await g.goto(`${local.shellOrigin}/live/${new URL(st.links.view).hash}`);
    room = await roomFrame();
    await room.waitForSelector(".board iframe");
    await wait(2000);
    await g.screenshot({ path: path.join(OUT, "guest-view.png") });
    console.log("captured guest-view");
    // Why a link does not open
    const cid = f.id;
    const down = async (by, kind = null) => db.prepare("UPDATE canvases SET status = 'down', down_by = ?1, down_kind = ?2, down_at = ?3, delete_at = ?4 WHERE id = ?5").bind(by, kind, Date.now(), Date.now() + 30 * 86400000, cid).run();
    const msg = async (name, hash) => {
      await g.goto("about:blank");
      await g.goto(`${local.shellOrigin}/live/${hash}`);
      await g.waitForSelector("#msg:not([hidden]) h1");
      await wait(300);
      await g.screenshot({ path: path.join(OUT, `guest-${name}.png`) });
      console.log("captured", `guest-${name}`);
    };
    await down("plan");
    await msg("paused", frag);
    await down("admin", "phishing");
    await msg("removed", frag);
    await down("owner");
    await msg("owner-down", frag);
    await db.prepare("UPDATE canvases SET status = 'open', down_by = NULL, down_kind = NULL, down_at = NULL, delete_at = NULL WHERE id = ?1").bind(cid).run();
    await msg("missing", `#c.${"A".repeat(16)}.${"B".repeat(22)}`);
    await msg("bad-link", `#c.${f.id}.${"B".repeat(22)}`);
    await gctx.close();
    await db.prepare("DELETE FROM comments").run();

    // ---- the dashboard and the admin pages, signed in through the browser (the issuer's page answered by a route)
    env.PUBLIC_URL = srv.url;
    env.ADMIN_EMAILS = "admin@d-t-it.com";
    /** The browser starts at the cloud (which sets the binding cookie) and is sent to Google; that address does not resolve here, so
     *  the issuer's approval is made in Node and the browser goes on to the callback as it would coming back */
    const signIn = async (ctx2, email, next) => {
      const first = await ctx2.newPage();
      const startRes = first.waitForResponse((r) => r.url().includes("/auth/google"));
      await first.goto(`${srv.url}/auth/google?next=${next}`).catch(() => {});
      const u = new URL((await startRes).headers().location);
      await first.close();
      const pg = await ctx2.newPage();
      await pg.goto(`${srv.url}/auth/callback?code=${issuer.approve(u.searchParams, email)}&state=${u.searchParams.get("state")}`);
      return pg;
    };
    // The account as on the board: three open canvases, one the owner took down
    const names = { [`o${"1".padStart(15, "0")}`]: ["Farmclub 주문 흐름", 9, 6.1, 7], [`o${"2".padStart(15, "0")}`]: ["Easel UI", 75, 21.7, 120], [`o${"3".padStart(15, "0")}`]: ["옛 랜딩 시안", 4, 1.2, 0] };
    for (const [id, [name, boards, mb, views]] of Object.entries(names)) {
      await db.prepare("UPDATE canvases SET name = ?1, boards = ?2, bytes = ?3, updated_at = ?4 WHERE id = ?5").bind(name, boards, Math.round(mb * 1048576), Date.now() - (views ? 4 : 17) * 86400000, id).run();
      if (views) await db.prepare("INSERT INTO views (canvas_id, day, n) VALUES (?1, ?2, ?3)").bind(id, d, views).run();
    }
    await db.prepare("UPDATE canvases SET status = 'down', down_by = 'owner', down_at = ?1, delete_at = ?2 WHERE id = ?3").bind(Date.now() - 7 * 86400000, Date.now() + 23 * 86400000, `o${"3".padStart(15, "0")}`).run();
    for (const n of [1, 2]) await db.prepare("INSERT INTO comments (id, canvas_id, ct, created_at) VALUES (?1, ?2, 'x', ?3)").bind(`cm${n}`, cid, Date.now()).run();
    await db.prepare("UPDATE accounts SET plan_until = ?1 WHERE id = ?2").bind(Date.parse("2027-01-06T00:00:00Z"), a).run();
    const dctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ko-KR", deviceScaleFactor: 2 });
    const dash = await signIn(dctx, "hyun.park@gmail.com", "dashboard");
    await dash.waitForSelector("table");
    await dash.screenshot({ path: path.join(OUT, "dashboard-plain.png") });
    console.log("captured dashboard-plain");
    // Opened from Easel: this machine's links ride in the fragment, so Copy link works
    const durl = new URL((await (await realFetch(`${base}/api/cloud/dashboard`, { method: "POST", headers: { Origin: base, "Content-Type": "application/json" }, body: "{}" })).json()).url);
    await dash.goto("about:blank");
    await dash.goto(`${srv.url}/dashboard${durl.hash}`);
    await dash.waitForSelector("table");
    await wait(300);
    await dash.screenshot({ path: path.join(OUT, "dashboard.png") });
    console.log("captured dashboard");
    await dash.goto(`${srv.url}/dashboard/delete`);
    await wait(300);
    await dash.screenshot({ path: path.join(OUT, "dashboard-delete-account.png") });
    console.log("captured dashboard-delete-account");
    await dctx.close();
    await db.prepare("DELETE FROM comments").run();

    // Other people's accounts and reports for the admin pages
    const people = [["jw.lee@studio-ar.kr", "cloud"], ["nara.ux@gmail.com", "free"], ["team@farm.club", "cloud"], ["d.choi@gmail.com", "free"]];
    const rep = [];
    for (const [i, [email, plan]] of people.entries()) {
      const acc = `ac_${String(i).padStart(16, "x")}`;
      await db.prepare("INSERT INTO accounts (id, email, google_sub, plan, requested_at, created_at, seen_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)").bind(acc, email, `sub${i}`, plan, plan === "free" && i === 1 ? Date.now() - 86400000 : null, Date.now() - (i + 2) * 86400000).run();
      const cvid = `r${String(i).padStart(15, "0")}`;
      await db.prepare("INSERT INTO canvases (id, account_id, name, write_hash, status, version, bytes, files, boards, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'open', 'v1', ?5, 6, 3, ?6, ?6)").bind(cvid, acc, `캔버스 ${i + 1}`, "0".repeat(64), [2.1, 14, 6.1, 0.4][i] * 1048576, Date.now() - (i + 1) * 86400000).run();
      await db.prepare("INSERT INTO views (canvas_id, day, n) VALUES (?1, ?2, ?3)").bind(cvid, d, [1840, 56, 7, 3210][i]).run();
      rep.push(cvid);
    }
    const kinds = [["phishing", 3, true], ["copyright", 1, false], ["other", 1, true]];
    for (const [i, [kind, count, link]] of kinds.entries())
      for (let k = 0; k < count; k++)
        await db.prepare("INSERT INTO reports (id, canvas_id, kind, link, text, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(`rp${i}${k}`, rep[i], kind, link && k === 0 ? `${local.shellOrigin}/live/#c.${rep[i]}.${"Q".repeat(22)}` : null, i === 0 && k === 0 ? "은행 로그인 화면처럼 보이고 아이디·비밀번호를 받습니다." : "확인 부탁드립니다.", Date.now() - (k + 1) * 3600000).run();
    const actx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ko-KR", deviceScaleFactor: 2 });
    const adm = await signIn(actx, "admin@d-t-it.com", "admin");
    await adm.waitForSelector("table");
    const acc0 = `ac_${"0".padStart(16, "x")}`;
    await adm.goto(`${srv.url}/admin?a=${acc0}`);
    await wait(300);
    await adm.screenshot({ path: path.join(OUT, "admin-accounts.png") });
    console.log("captured admin-accounts");
    await adm.goto(`${srv.url}/admin/canvases?f=reports&c=${rep[0]}`);
    await wait(300);
    await adm.screenshot({ path: path.join(OUT, "admin-canvases.png") });
    console.log("captured admin-canvases");
    await adm.goto(`${srv.url}/admin/audit`);
    await wait(300);
    await adm.screenshot({ path: path.join(OUT, "admin-audit.png") });
    console.log("captured admin-audit");
    await actx.close();

    // The sign-in page (with the consent line) and the legal pages, signed out, in Korean
    const lctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ko-KR", deviceScaleFactor: 2 });
    const lp = await lctx.newPage();
    await lp.goto(`${srv.url}/dashboard`);
    await wait(200);
    await lp.screenshot({ path: path.join(OUT, "signin.png") });
    console.log("captured signin");
    for (const kind of ["privacy", "terms"]) {
      await lp.goto(`${srv.url}/${kind}`);
      await wait(200);
      await lp.screenshot({ path: path.join(OUT, `${kind}.png`), fullPage: true });
      console.log("captured", kind);
    }
    await lctx.close();
    env.PUBLIC_URL = API;
  } finally {
    await local.close();
    await srv.close();
  }

  // a: offline
  offline = true;
  await db.prepare("UPDATE canvases SET updated_at = ?1 WHERE id = ?2").bind(Date.now() - 2 * 3600_000, cid).run();
  await open();
  await page.click(".cloud-acts .btn >> nth=0");
  await wait(800);
  await shot("a-offline");
  offline = false;
  await page.click(".cloud-sec .cloud-primary");
  await page.waitForSelector(".cloud-sec.on");

  // g: taken down by the owner, then Delete now asks
  await page.click(".cloud-acts .cloud-danger");
  await page.waitForSelector(".cloud-sec.down");
  await shot("g-owner-down");
  await page.click(".cloud-acts .cloud-danger");
  await wait(200);
  await shot("g-delete-ask");
  await page.click(".cloud-ask .btn >> nth=0");
  await page.click(".cloud-acts .btn >> nth=0");
  await page.waitForSelector(".cloud-sec.on");

  // g: taken down by the operator (phishing)
  const at = Date.parse("2026-12-07T03:00:00Z");
  await db.prepare("UPDATE canvases SET status = 'down', down_by = 'admin', down_kind = 'phishing', down_at = ?1, delete_at = ?2 WHERE id = ?3").bind(at, at + 30 * 86400000, cid).run();
  await open();
  await shot("g-admin-down");

  // g: the plan was lowered
  await db.prepare("UPDATE accounts SET plan = 'free' WHERE id = ?1").bind(a).run();
  await db.prepare("UPDATE canvases SET status = 'down', down_by = 'plan', down_kind = NULL, down_at = ?1, delete_at = ?2 WHERE account_id = ?3").bind(at - 86400000, Date.parse("2027-01-05T03:00:00Z"), a).run();
  await open();
  await shot("g-plan-down");
} finally {
  await browser.close();
  await app.close();
  globalThis.fetch = realFetch;
  await fs.rm(tmp, { recursive: true, force: true });
}
