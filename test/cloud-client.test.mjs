// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Easel Cloud from the owner's Easel (server/cloud/client.mjs and its routes) against the Worker in process (test/cloud-shim.mjs) and the
// test issuer: sign-in through the 127.0.0.1 loopback, where the token is kept (0600, outside the project), Free → locked, upload as
// ciphertext that a guest with the link can open, re-upload after the quiet time, comments left in the cloud pulled into comments.json and
// removed from the cloud, new links (the old one stops opening), take down / restore / delete, sign-out.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import { createIssuer } from "../cloud/test-issuer.mjs";
import { handle } from "../cloud/src/worker.mjs";
import { createServer } from "../server/index.mjs";
import { attach, extraRoutes } from "../server/routes.mjs";
import { b64u, commentAad, deriveCloud, fileAad, openBytes, openJson, parseCloudFragment, sealJson } from "../server/cloud/proto.mjs";
import { fakeD1, fakeR2 } from "./cloud-shim.mjs";

const API = "https://cloud.test";
const ISS = "http://issuer.test";
let dir, home, app, base, issuer, env, opened;
const freePort = () =>
  new Promise((r) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
};
/** The Worker in process for the cloud's address; the issuer's token and keys; everything else is the real network (the loopback) */
/** Set to a number: that many file PUTs stall (never answer) until their request is given up */
let stallPuts = 0;
async function cloudFetch(input, init = {}) {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith(API)) {
    if (init.method === "PUT" && stallPuts > 0) {
      stallPuts--;
      return new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal.reason)));
    }
    const h = new Headers(init.headers ?? {});
    h.set("CF-Connecting-IP", "203.0.113.9");
    return handle(new Request(url, { ...init, headers: h, duplex: "half" }), env);
  }
  if (url === `${ISS}/jwks`) return Response.json(issuer.jwks());
  if (url === `${ISS}/token`) {
    const r = await issuer.token(new URLSearchParams(String(init.body)));
    return Response.json(r.body, { status: r.status });
  }
  return realFetch(input, init);
}
const realFetch = globalThis.fetch;
const owner = (method, p, body) => fetch(`${base}${p}`, { method, headers: { Origin: base, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : method === "POST" ? "{}" : undefined }).then(async (r) => ({ status: r.status, body: await r.json() }));
const state = async () => (await owner("GET", "/api/cloud")).body;

/** What a browser does with the sign-in address Easel opened: the Worker, the issuer's approval, back to the loopback */
async function browserSignIn(url, email, { cancel = false } = {}) {
  const start = await cloudFetch(url, { redirect: "manual" });
  const bind = start.headers.getSetCookie()[0].split(";")[0];
  const auth = new URL(start.headers.get("Location"));
  const q = cancel ? `error=access_denied&state=${auth.searchParams.get("state")}` : `code=${issuer.approve(auth.searchParams, email)}&state=${auth.searchParams.get("state")}`;
  const back = await cloudFetch(`${API}/auth/callback?${q}`, { headers: { Cookie: bind }, redirect: "manual" });
  const loop = await fetch(back.headers.get("Location"), { redirect: "manual" });
  return loop.headers.get("Location");
}

before(async () => {
  issuer = await createIssuer({ issuer: ISS });
  globalThis.fetch = cloudFetch;
  env = { DB: fakeD1(), BLOBS: fakeR2(), PUBLIC_URL: API, GUEST_URL: "https://link.test/live/", GUEST_ORIGIN: "https://link.test", ADMIN_EMAILS: "admin@x.test", GOOGLE_ISSUER: ISS, GOOGLE_AUTH_URL: `${ISS}/authorize`, GOOGLE_TOKEN_URL: `${ISS}/token`, GOOGLE_JWKS_URL: `${ISS}/jwks`, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", __mailSink: [], DEBUG: process.env.CLOUD_DEBUG };
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "dc-cloud-"));
  home = await fs.mkdtemp(path.join(os.tmpdir(), "dc-cloud-home-"));
  await fs.mkdir(path.join(dir, "screens"), { recursive: true });
  await fs.mkdir(path.join(dir, "assets"), { recursive: true });
  await fs.writeFile(path.join(dir, "screens/a.html"), `<!doctype html><title>A</title><link rel="stylesheet" href="a.css"><img src="../assets/logo.svg"><h1>Board A</h1>`);
  await fs.writeFile(path.join(dir, "screens/a.css"), "h1{color:red}");
  await fs.writeFile(path.join(dir, "assets/logo.svg"), "<svg xmlns='http://www.w3.org/2000/svg'/>");
  await fs.writeFile(path.join(dir, "board.json"), JSON.stringify({ version: 1, title: "Cloud test", boards: { "a.html": { x: 0, y: 0, w: 400, h: 300 } } }));
  await fs.writeFile(
    path.join(dir, "comments.json"),
    JSON.stringify({ comments: [
      { id: "c1", file: "a.html", path: "", text: "owner note", author: "Owner", createdAt: "2026-12-01T00:00:00Z", resolved: false },
      { id: "c2", file: "a.html", path: "", text: "agent, do this", author: "Owner", createdAt: "2026-12-01T00:00:00Z", resolved: false, forAgent: true },
    ] }),
  );
  app = await createServer({ dir, port: await freePort(), dev: false, extraRoutes });
  base = `http://localhost:${app.port ?? new URL(app.url).port}`;
  await attach(app, { cloud: API, cloudOptions: { home, fetchImpl: cloudFetch, open: (u) => (opened = u), quietMs: 300, putMs: 200 } });
});
after(async () => {
  globalThis.fetch = realFetch;
  await app?.close();
  for (const d of [dir, home]) if (d) await fs.rm(d, { recursive: true, force: true });
});

test("sign-in: Easel opens the cloud's sign-in with a loopback port; the token lands in the config folder (0600), not the project", async () => {
  assert.equal((await state()).status, "signed-out");
  // Only the canvas page: no Origin, or another one, is refused
  assert.equal((await fetch(`${base}/api/cloud/signin`, { method: "POST", body: "{}" })).status, 403);
  assert.equal((await fetch(`${base}/api/cloud/signin`, { method: "POST", headers: { Origin: "https://evil.test" }, body: "{}" })).status, 403);
  // Cancelled in the browser: "couldn't sign in"
  await owner("POST", "/api/cloud/signin");
  assert.match(opened, /^https:\/\/cloud\.test\/auth\/app\?port=\d+&state=[\w-]+&challenge=[\w-]{43}$/);
  assert.equal(await browserSignIn(opened, "o@x.test", { cancel: true }), `${API}/auth/app/failed`);
  await until(async () => (await state()).status === "signin-failed");
  // The listener answers only its own path and state
  await owner("POST", "/api/cloud/signin");
  const port = new URL(opened).searchParams.get("port");
  assert.equal((await fetch(`http://127.0.0.1:${port}/cb?code=x&state=wrong`)).status, 404);
  assert.equal((await fetch(`http://127.0.0.1:${port}/other`)).status, 404);
  assert.equal(await browserSignIn(opened, "o@x.test"), `${API}/auth/app/done`);
  const s = await until(async () => ((await state()).status === "ready" ? state() : null));
  assert.equal(s.email, "o@x.test");
  assert.equal(s.account.plan, "free");
  const file = path.join(home, "cloud.json");
  assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
  assert.match(JSON.parse(await fs.readFile(file, "utf8"))[API].token, /^ec_/);
  for (const f of await fs.readdir(dir, { recursive: true })) assert.ok(!(await fs.readFile(path.join(dir, f)).catch(() => Buffer.from(""))).toString().includes("ec_"), `no token in ${f}`);
  // The listener is gone after use
  await assert.rejects(fetch(`http://127.0.0.1:${port}/cb`));
});

test("Free: uploading is refused (locked); Request Cloud is recorded once", async () => {
  const r = await owner("POST", "/api/cloud/upload", {});
  assert.equal(r.body.upload.phase, "failed");
  assert.equal(r.body.canvas, null);
  const q = await owner("POST", "/api/cloud/request");
  assert.ok(q.body.account.requestedAt);
});

let link;
test("upload: ciphertext only; a guest with the link opens boards, assets and comments (no requests for AI)", async () => {
  await env.DB.prepare("UPDATE accounts SET plan = 'cloud'").run();
  const est = await owner("POST", "/api/cloud/estimate");
  assert.equal(est.body.boards, 1);
  const r = await owner("POST", "/api/cloud/upload", { owner: "Hyun" });
  assert.equal(r.body.upload.phase, "idle", JSON.stringify(r.body.upload));
  assert.equal(r.body.canvas.status, "open");
  assert.ok(r.body.links.view.startsWith("https://link.test/live/#c."));
  link = r.body.links;
  for (const b of env.BLOBS.objects.values()) assert.ok(!new TextDecoder().decode(b).includes("Board A"));
  const f = parseCloudFragment(new URL(link.comment).hash);
  assert.equal(f.role, "comment");
  assert.equal(parseCloudFragment(new URL(link.view).hash).role, "view");
  const meta = await (await cloudFetch(`${API}/g/${f.id}`)).json();
  const key = await deriveCloud(f.secret, f.id);
  const get = async (n) => new Uint8Array(await (await cloudFetch(`${API}/g/${f.id}/f/${meta.version}/${n}`)).arrayBuffer());
  const m = await openJson(key, fileAad(f.id, meta.version, meta.manifest), await get(meta.manifest));
  assert.equal(m.title, "Cloud test");
  assert.equal(m.owner, "Hyun");
  assert.deepEqual(Object.keys(m.table).sort(), ["assets/logo.svg", "screens/a.css", "screens/a.html"]);
  assert.deepEqual(m.comments.map((c) => c.text), ["owner note"]);
  const html = new TextDecoder().decode(await openBytes(key, fileAad(f.id, meta.version, m.table["screens/a.html"].n), await get(m.table["screens/a.html"].n)));
  assert.match(html, /Board A/);
  assert.match(html, /data-dc-probe/);
  // The canvas name is the one thing in plain text
  assert.equal((await env.DB.prepare("SELECT name FROM canvases").first()).name, "Cloud test");
});

test("comments left in the cloud come into comments.json as guest comments and replies, then leave the cloud", async () => {
  const f = parseCloudFragment(new URL(link.comment).hash);
  const key = await deriveCloud(f.secret, f.id);
  const post = async (body) => cloudFetch(`${API}/g/${f.id}/comments`, { method: "POST", headers: { "X-Easel-Write": b64u(f.write) }, body: b64u(await sealJson(key, commentAad(f.id), body)) });
  assert.equal((await post({ file: "a.html", path: "", text: "Line height looks tight", author: "Jiwoo" })).status, 200);
  assert.equal((await post({ file: "a.html", replyTo: "c1", text: "Agreed", author: "Mara" })).status, 200);
  assert.equal((await post({ file: "nope.html", text: "lost", author: "X" })).status, 200);
  await owner("POST", "/api/cloud/pull");
  const doc = JSON.parse(await fs.readFile(path.join(dir, "comments.json"), "utf8"));
  const g = doc.comments.find((c) => c.text === "Line height looks tight");
  assert.equal(g.author, "Jiwoo");
  assert.equal(g.guest, true);
  assert.ok(!g.forAgent);
  assert.equal(doc.comments.find((c) => c.id === "c1").replies[0].text, "Agreed");
  assert.ok(!doc.comments.some((c) => c.text === "lost"), "a comment on a board that is not there is dropped");
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM comments").first("n"), 0);
  // Pulling again adds nothing
  await owner("POST", "/api/cloud/pull");
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, "comments.json"), "utf8")).comments.length, doc.comments.length);
});

test("re-upload on save after the quiet time; off means no re-upload", async () => {
  const before = (await state()).canvas.updatedAt;
  await fs.writeFile(path.join(dir, "screens/a.html"), `<!doctype html><title>A</title><h1>Board A v2</h1>`);
  await until(async () => (await state()).canvas.updatedAt > before, 8000);
  await owner("POST", "/api/cloud/auto", { on: false });
  const s1 = (await state()).canvas.updatedAt;
  await fs.writeFile(path.join(dir, "screens/a.html"), `<!doctype html><h1>v3</h1>`);
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal((await state()).canvas.updatedAt, s1);
  assert.equal((await state()).auto, false);
  await owner("POST", "/api/cloud/auto", { on: true });
});

test("new links: the old link no longer opens the copy; take down, restore and delete", async () => {
  const old = parseCloudFragment(new URL(link.view).hash);
  const r = await owner("POST", "/api/cloud/rotate", { owner: "Hyun" });
  assert.notEqual(r.body.links.view, link.view);
  const meta = await (await cloudFetch(`${API}/g/${old.id}`)).json();
  const blob = new Uint8Array(await (await cloudFetch(`${API}/g/${old.id}/f/${meta.version}/${meta.manifest}`)).arrayBuffer());
  await assert.rejects(openBytes(await deriveCloud(old.secret, old.id), fileAad(old.id, meta.version, meta.manifest), blob));
  const d = await owner("POST", "/api/cloud/dashboard");
  const frag = JSON.parse(Buffer.from(new URL(d.body.url).hash.slice(3), "base64url").toString());
  assert.equal(frag[old.id], r.body.links.view);
  assert.equal(new URL(d.body.url).pathname, "/dashboard");
  assert.equal((await owner("POST", "/api/cloud/takedown")).body.canvas.status, "down");
  assert.equal((await owner("POST", "/api/cloud/restore")).body.canvas.status, "open");
  const del = await owner("POST", "/api/cloud/delete");
  assert.equal(del.body.canvas, null);
  assert.equal(env.BLOBS.objects.size, 0);
  const cfg = JSON.parse(await fs.readFile(path.join(home, "cloud.json"), "utf8"));
  assert.deepEqual(Object.values(cfg[API].canvases["o@x.test"]), []);
});

test("a file whose connection stalls is tried again, and the upload finishes", async () => {
  stallPuts = 2;
  const r = await owner("POST", "/api/cloud/upload", { owner: "Hyun" });
  assert.equal(stallPuts, 0);
  assert.equal(r.body.upload.phase, "idle");
  assert.equal(r.body.upload.sent, r.body.upload.total);
  assert.equal(r.body.canvas.uploaded, true);
  await owner("POST", "/api/cloud/delete");
});

test("sign out revokes the token on the cloud and forgets it here", async () => {
  const token = JSON.parse(await fs.readFile(path.join(home, "cloud.json"), "utf8"))[API].token;
  await owner("POST", "/api/cloud/signout");
  assert.equal((await state()).status, "signed-out");
  assert.equal(JSON.parse(await fs.readFile(path.join(home, "cloud.json"), "utf8"))[API].token, undefined);
  assert.equal((await cloudFetch(`${API}/api/me`, { headers: { Authorization: `Bearer ${token}` } })).status, 401);
});
