// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Easel Cloud Worker (cloud/src), in process with D1 over node:sqlite and R2 over a Map (test/cloud-shim.mjs) and a test issuer standing in
// for Google (cloud/test-issuer.mjs, reached through a stubbed fetch). Covers sign-in (state, PKCE, nonce, ID token checks, the browser
// binding, the loopback code), every authorisation rule of the owner, guest, dashboard and admin routes with a negative case, limits,
// uploads, the crypto round trip, comment pull, the pause / restore / expire / delete transitions, account deletion, the audit log,
// rate limits and the page headers.
import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";

import { createIssuer } from "../cloud/test-issuer.mjs";
import { handle } from "../cloud/src/worker.mjs";
import { scheduled, digest } from "../cloud/src/lifecycle.mjs";
import { verifyIdToken } from "../cloud/src/auth.mjs";
import { b64u, cloudFragment, commentAad, deriveCloud, fileAad, openBytes, openJson, parseCloudFragment, randomBytes, sealBytes, sealJson, writeHash } from "../server/cloud/proto.mjs";
import { fakeD1, fakeR2 } from "./cloud-shim.mjs";

const PUBLIC = "https://cloud.test";
const DAY_MS = 24 * 60 * 60 * 1000;
const ISS = "http://issuer.test";
let issuer, env, clock;
const realFetch = globalThis.fetch;

before(async () => {
  issuer = await createIssuer({ issuer: ISS, now: () => clock });
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === `${ISS}/jwks`) return Response.json(issuer.jwks());
    if (url === `${ISS}/token`) {
      const r = await issuer.token(new URLSearchParams(String(init.body)));
      return Response.json(r.body, { status: r.status });
    }
    return realFetch(input, init);
  };
});
beforeEach(() => {
  clock = Date.parse("2026-12-07T05:00:00Z");
  env = {
    DB: fakeD1(),
    BLOBS: fakeR2(),
    PUBLIC_URL: PUBLIC,
    GUEST_URL: "https://link.test/live/",
    GUEST_ORIGIN: "https://link.test",
    ADMIN_EMAILS: "admin@x.test, second@x.test",
    GOOGLE_ISSUER: ISS,
    GOOGLE_AUTH_URL: `${ISS}/authorize`,
    GOOGLE_TOKEN_URL: `${ISS}/token`,
    GOOGLE_JWKS_URL: `${ISS}/jwks`,
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    __now: () => clock,
    __mailSink: [],
    DEBUG: process.env.CLOUD_DEBUG,
  };
});

/** One request through the Worker. opts: { body, headers, cookie, token, form, ip } */
async function call(method, path, o = {}) {
  const h = new Headers(o.headers ?? {});
  if (o.cookie) h.set("Cookie", o.cookie);
  if (o.token) h.set("Authorization", `Bearer ${o.token}`);
  h.set("CF-Connecting-IP", o.ip ?? "203.0.113.1");
  let body = o.body;
  if (o.form) {
    body = new URLSearchParams(o.form).toString();
    h.set("Content-Type", "application/x-www-form-urlencoded");
    if (!h.has("Origin") && o.origin !== null) h.set("Origin", o.origin ?? PUBLIC);
  } else if (body && typeof body === "object" && !(body instanceof Uint8Array)) {
    body = JSON.stringify(body);
    h.set("Content-Type", "application/json");
  }
  if (body instanceof Uint8Array && !h.has("Content-Length")) h.set("Content-Length", String(body.length));
  return handle(new Request(`${PUBLIC}${path}`, { method, headers: h, body: method === "GET" || method === "HEAD" ? undefined : body, duplex: "half" }), env);
}
const cookieOf = (res, name) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`));
const cookieVal = (res, name) => cookieOf(res, name)?.split(";")[0];

/** Google sign-in in the browser → the session cookie (and the CSRF token from a page) */
async function webLogin(email, next = "dashboard", extra) {
  const start = await call("GET", `/auth/google?next=${next}`);
  assert.equal(start.status, 303);
  const loc = new URL(start.headers.get("Location"));
  const code = issuer.approve(loc.searchParams, email, extra);
  const back = await call("GET", `/auth/callback?code=${code}&state=${loc.searchParams.get("state")}`, { cookie: cookieVal(start, "__Host-easel_l") });
  const cookie = cookieVal(back, "__Host-easel_s");
  const page = await (await call("GET", "/dashboard", { cookie })).text();
  return { res: back, cookie, csrf: /name="csrf" value="([^"]+)"/.exec(page)?.[1] };
}
const sha = async (s) => b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
/** The local Easel's sign-in: loopback port, its state and PKCE, the one-time code exchanged for a token */
async function appLogin(email) {
  const verifier = b64u(randomBytes(32));
  const st = b64u(randomBytes(16));
  const start = await call("GET", `/auth/app?port=5123&state=${st}&challenge=${await sha(verifier)}`);
  const loc = new URL(start.headers.get("Location"));
  const back = await call("GET", `/auth/callback?code=${issuer.approve(loc.searchParams, email)}&state=${loc.searchParams.get("state")}`, { cookie: cookieVal(start, "__Host-easel_l") });
  const to = new URL(back.headers.get("Location"));
  const r = await call("POST", "/api/app/token", { body: { code: to.searchParams.get("code"), verifier } });
  return { token: (await r.json()).token, to, verifier, back };
}
const accountId = async (email) => (await env.DB.prepare("SELECT id FROM accounts WHERE email = ?1").bind(email).first()).id;
const setPlanSql = async (email, plan) => env.DB.prepare("UPDATE accounts SET plan = ?1 WHERE email = ?2").bind(plan, email).run();

/** Encrypts and uploads a canvas: manifest (index 0) + files. Returns what a guest needs */
async function upload(token, files = { "screens/a.html": "<h1>A</h1>" }, { id: givenId, name = "Canvas", secret = randomBytes(16), write = randomBytes(16) } = {}) {
  let id = givenId;
  if (!id) {
    const r = await call("POST", "/api/canvases", { token, body: { name, writeHash: await writeHash(write) } });
    assert.equal(r.status, 200, await r.clone().text());
    id = (await r.json()).id;
  }
  const key = await deriveCloud(secret, id);
  const names = Object.keys(files);
  const table = Object.fromEntries(names.map((n, i) => [n, { n: i + 1 }]));
  const manifestPlain = { v: 1, title: name, table, board: { boards: { "a.html": {} } }, comments: [] };
  // Sizes first (sealed sizes are fixed by the plaintext length), then seal with the version the server gives
  const plains = [new TextEncoder().encode(JSON.stringify(manifestPlain)), ...names.map((n) => new TextEncoder().encode(files[n]))];
  const start = await call("POST", `/api/canvases/${id}/uploads`, { token, body: { sizes: plains.map((p) => p.length + 28), boards: 1 } });
  assert.equal(start.status, 200, await start.clone().text());
  const { upload: u, version } = await start.json();
  for (let i = 0; i < plains.length; i++) {
    const ct = await sealBytes(key, fileAad(id, version, i), plains[i]);
    const put = await call("PUT", `/api/canvases/${id}/uploads/${u}/${i}`, { token, body: ct });
    assert.equal(put.status, 200, await put.clone().text());
  }
  const commit = await call("POST", `/api/canvases/${id}/uploads/${u}/commit`, { token, body: { manifest: 0 } });
  assert.equal(commit.status, 200, await commit.clone().text());
  return { id, secret, write, key, version };
}

// ---------------------------------------------------------------- sign-in

test("web sign-in: state, PKCE and nonce go to the issuer; a new account is Free; the session cookie is __Host-, HttpOnly, Secure, SameSite=Lax", async () => {
  const start = await call("GET", "/auth/google?next=dashboard");
  const loc = new URL(start.headers.get("Location"));
  assert.equal(loc.origin + loc.pathname, `${ISS}/authorize`);
  for (const k of ["state", "nonce", "code_challenge"]) assert.ok(loc.searchParams.get(k)?.length >= 20, k);
  assert.equal(loc.searchParams.get("code_challenge_method"), "S256");
  assert.equal(loc.searchParams.get("redirect_uri"), `${PUBLIC}/auth/callback`);
  assert.match(cookieOf(start, "__Host-easel_l"), /; Path=\/; Secure; HttpOnly; SameSite=Lax/);
  const { res, cookie } = await webLogin("Owner@Example.com");
  assert.equal(res.headers.get("Location"), "/dashboard");
  assert.match(cookieOf(res, "__Host-easel_s"), /^__Host-easel_s=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=\d+/);
  const a = await env.DB.prepare("SELECT * FROM accounts").first();
  assert.equal(a.email, "owner@example.com");
  assert.equal(a.plan, "free");
  // The session is stored as a hash, never as the cookie value
  const raw = cookie.split("=")[1];
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM sessions WHERE id_hash = ?1").bind(raw).first("n"), 0);
});

test("callback: unknown or replayed state, another browser (no binding cookie), an expired sign-in and a cancel all fail", async () => {
  const start = await call("GET", "/auth/google");
  const loc = new URL(start.headers.get("Location"));
  const bind = cookieVal(start, "__Host-easel_l");
  const code = issuer.approve(loc.searchParams, "a@x.test");
  // Another browser: right state, no binding cookie → refused, and the state is spent
  assert.equal((await call("GET", `/auth/callback?code=${code}&state=${loc.searchParams.get("state")}`)).status, 400);
  assert.equal((await call("GET", `/auth/callback?code=${code}&state=${loc.searchParams.get("state")}`, { cookie: bind })).status, 400, "replay");
  assert.equal((await call("GET", `/auth/callback?code=${code}&state=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`, { cookie: bind })).status, 400);
  // Expired: 10 minutes
  const s2 = await call("GET", "/auth/google");
  const l2 = new URL(s2.headers.get("Location"));
  clock += 11 * 60 * 1000;
  assert.equal((await call("GET", `/auth/callback?code=${issuer.approve(l2.searchParams, "a@x.test")}&state=${l2.searchParams.get("state")}`, { cookie: cookieVal(s2, "__Host-easel_l") })).status, 400);
  // Cancelled at the issuer
  const s3 = await call("GET", "/auth/google");
  const l3 = new URL(s3.headers.get("Location"));
  const r3 = await call("GET", `/auth/callback?error=access_denied&state=${l3.searchParams.get("state")}`, { cookie: cookieVal(s3, "__Host-easel_l") });
  assert.equal(r3.status, 400);
  assert.match(await r3.text(), /Couldn&#39;t sign in|Couldn't sign in|로그인하지 못했어요/);
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts").first("n"), 0);
});

test("ID token: signature, issuer, audience, expiry, nonce and a verified email are all checked", async () => {
  const t = Math.floor(clock / 1000);
  const good = { iss: ISS, aud: "test-client", sub: "s1", email: "a@x.test", email_verified: true, nonce: "n1", iat: t, exp: t + 600 };
  assert.deepEqual(await verifyIdToken(env, await issuer.sign(good), { nonce: "n1" }), { sub: "s1", email: "a@x.test" });
  const other = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign"]);
  const bad = [
    ["signature by another key", await issuer.sign(good, { key: other.privateKey })],
    ["unknown kid", await issuer.sign(good, { kidOverride: "nope" })],
    ["issuer", await issuer.sign({ ...good, iss: "https://evil.test" })],
    ["audience", await issuer.sign({ ...good, aud: "someone-else" })],
    ["expired", await issuer.sign({ ...good, exp: t - 3600 })],
    ["nonce", await issuer.sign({ ...good, nonce: "other" })],
    ["unverified email", await issuer.sign({ ...good, email_verified: false })],
    ["alg none", `${b64u(new TextEncoder().encode(JSON.stringify({ alg: "none", kid: issuer.kid })))}.${b64u(new TextEncoder().encode(JSON.stringify(good)))}.`],
  ];
  for (const [why, tok] of bad) await assert.rejects(verifyIdToken(env, tok, { nonce: "n1" }), undefined, why);
  // Through the whole flow: an unverified email never makes an account
  const r = await webLogin("b@x.test", "dashboard", { email_verified: false });
  assert.equal(r.res.status, 400);
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts").first("n"), 0);
});

test("app sign-in: only 127.0.0.1:<port>/cb, the one-time code works once, with the right verifier, within 2 minutes; tokens are hashed", async () => {
  for (const q of ["port=80&state=AAAAAAAAAAAAAAAA&challenge=" + "A".repeat(43), "port=70000&state=AAAAAAAAAAAAAAAA&challenge=" + "A".repeat(43), "port=5000&state=x&challenge=" + "A".repeat(43), "port=5000&state=AAAAAAAAAAAAAAAA&challenge=short"])
    assert.equal((await call("GET", `/auth/app?${q}`)).status, 400, q);
  const { token, to, verifier, back } = await appLogin("app@x.test");
  assert.equal(`${to.origin}${to.pathname}`, "http://127.0.0.1:5123/cb");
  assert.match(token, /^ec_[A-Za-z0-9_-]{43}$/);
  assert.equal(cookieOf(back, "__Host-easel_s"), undefined, "an app sign-in makes no browser session");
  const code = to.searchParams.get("code");
  assert.equal((await call("POST", "/api/app/token", { body: { code, verifier } })).status, 400, "a code is good once");
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM tokens WHERE hash = ?1").bind(token).first("n"), 0);
  assert.equal((await call("GET", "/api/me", { token })).status, 200);
  // Wrong verifier, late exchange
  const v2 = b64u(randomBytes(32));
  const s = await call("GET", `/auth/app?port=6000&state=${b64u(randomBytes(16))}&challenge=${await sha(v2)}`);
  const l = new URL(s.headers.get("Location"));
  const b2 = new URL((await call("GET", `/auth/callback?code=${issuer.approve(l.searchParams, "app@x.test")}&state=${l.searchParams.get("state")}`, { cookie: cookieVal(s, "__Host-easel_l") })).headers.get("Location"));
  assert.equal((await call("POST", "/api/app/token", { body: { code: b2.searchParams.get("code"), verifier: b64u(randomBytes(32)) } })).status, 400);
  const s3 = await call("GET", `/auth/app?port=6001&state=${b64u(randomBytes(16))}&challenge=${await sha(v2)}`);
  const l3 = new URL(s3.headers.get("Location"));
  const b3 = new URL((await call("GET", `/auth/callback?code=${issuer.approve(l3.searchParams, "app@x.test")}&state=${l3.searchParams.get("state")}`, { cookie: cookieVal(s3, "__Host-easel_l") })).headers.get("Location"));
  clock += 3 * 60 * 1000;
  assert.equal((await call("POST", "/api/app/token", { body: { code: b3.searchParams.get("code"), verifier: v2 } })).status, 400);
  // Cancel goes back to the app with error=cancelled (Easel shows "Couldn't sign in")
  const s4 = await call("GET", `/auth/app?port=6002&state=${"B".repeat(16)}&challenge=${await sha(v2)}`);
  const l4 = new URL(s4.headers.get("Location"));
  const b4 = new URL((await call("GET", `/auth/callback?error=access_denied&state=${l4.searchParams.get("state")}`, { cookie: cookieVal(s4, "__Host-easel_l") })).headers.get("Location"));
  assert.equal(b4.searchParams.get("error"), "cancelled");
  assert.equal(b4.searchParams.get("state"), "B".repeat(16));
  // Sign out revokes the token
  assert.equal((await call("POST", "/api/signout", { token })).status, 200);
  assert.equal((await call("GET", "/api/me", { token })).status, 401);
});

// ---------------------------------------------------------------- owner API

test("owner API: a token is needed; Free cannot create; another account's canvas is not found for every route", async () => {
  assert.equal((await call("GET", "/api/me")).status, 401);
  assert.equal((await call("GET", "/api/me", { token: "ec_" + "A".repeat(43) })).status, 401);
  // A session cookie is not an API credential
  const web = await webLogin("owner@x.test");
  assert.equal((await call("GET", "/api/me", { cookie: web.cookie })).status, 401);
  const { token } = await appLogin("owner@x.test");
  const me = await (await call("GET", "/api/me", { token })).json();
  assert.equal(me.plan, "free");
  assert.equal((await call("POST", "/api/canvases", { token, body: { name: "x", writeHash: "0".repeat(64) } })).status, 403);
  // Request Cloud, once, logged
  const r = await (await call("POST", "/api/request", { token })).json();
  assert.ok(r.requestedAt);
  await setPlanSql("owner@x.test", "cloud");
  const mine = await upload(token);
  const { token: other } = await appLogin("other@x.test");
  await setPlanSql("other@x.test", "cloud");
  const routes = [
    ["GET", `/api/canvases/${mine.id}`],
    ["PATCH", `/api/canvases/${mine.id}`, { name: "stolen" }],
    ["DELETE", `/api/canvases/${mine.id}`],
    ["POST", `/api/canvases/${mine.id}/takedown`],
    ["POST", `/api/canvases/${mine.id}/restore`],
    ["GET", `/api/canvases/${mine.id}/comments`],
    ["POST", `/api/canvases/${mine.id}/comments/ack`, { ids: [] }],
    ["POST", `/api/canvases/${mine.id}/uploads`, { sizes: [100] }],
  ];
  for (const [m, p, b] of routes) assert.equal((await call(m, p, { token: other, body: b })).status, 404, `${m} ${p}`);
  const list = await (await call("GET", "/api/canvases", { token: other })).json();
  assert.deepEqual(list.canvases, []);
  assert.equal((await call("GET", `/api/canvases/${mine.id}`, { token })).status, 200);
});

test("limits: 20 open canvases, 100 MB a canvas, 2 GB an account (uploads in progress count), declared sizes are enforced while streaming", async () => {
  const { token } = await appLogin("big@x.test");
  await setPlanSql("big@x.test", "cloud");
  const aid = await accountId("big@x.test");
  for (let i = 0; i < 20; i++) await env.DB.prepare("INSERT INTO canvases (id, account_id, name, write_hash, created_at, bytes) VALUES (?1, ?2, 'x', ?3, 0, 0)").bind(`fill${String(i).padStart(12, "0")}`, aid, "0".repeat(64)).run();
  const over = await call("POST", "/api/canvases", { token, body: { name: "21st", writeHash: "0".repeat(64) } });
  assert.equal(over.status, 409);
  assert.equal((await over.json()).why, "count");
  // A down canvas frees its slot
  await env.DB.prepare("UPDATE canvases SET status = 'down', down_by = 'owner' WHERE id = ?1").bind(`fill${"0".repeat(12)}`).run();
  const c = await (await call("POST", "/api/canvases", { token, body: { name: "ok", writeHash: "0".repeat(64) } })).json();
  assert.ok(c.id);
  const big = await call("POST", `/api/canvases/${c.id}/uploads`, { token, body: { sizes: [60 * 1024 * 1024, 50 * 1024 * 1024] } });
  assert.equal(big.status, 413);
  assert.equal((await big.json()).why, "canvas");
  await env.DB.prepare("UPDATE canvases SET bytes = ?1 WHERE account_id = ?2 AND id LIKE 'fill%'").bind(Math.floor((2 * 1024 * 1024 * 1024 - 50 * 1024 * 1024) / 19), aid).run();
  const full = await call("POST", `/api/canvases/${c.id}/uploads`, { token, body: { sizes: [60 * 1024 * 1024] } });
  assert.equal(full.status, 413);
  assert.equal((await full.json()).why, "account");
  await env.DB.prepare("UPDATE canvases SET bytes = 0 WHERE account_id = ?1").bind(aid).run();
  for (const sizes of [[], [10], [1.5], ["x"], new Array(4001).fill(100)]) assert.equal((await call("POST", `/api/canvases/${c.id}/uploads`, { token, body: { sizes } })).status, 400);
  const u = await (await call("POST", `/api/canvases/${c.id}/uploads`, { token, body: { sizes: [100, 200] } })).json();
  // Content-Length must be the declared size; a body that runs past it fails; the index must be one of the declared files
  assert.equal((await call("PUT", `/api/canvases/${c.id}/uploads/${u.upload}/0`, { token, body: new Uint8Array(99) })).status, 411);
  assert.equal((await call("PUT", `/api/canvases/${c.id}/uploads/${u.upload}/0`, { token, body: new Uint8Array(150), headers: { "Content-Length": "100" } })).status, 400);
  assert.equal(env.BLOBS.objects.size, 0);
  assert.equal((await call("PUT", `/api/canvases/${c.id}/uploads/${u.upload}/2`, { token, body: new Uint8Array(100) })).status, 400);
  assert.equal((await call("PUT", `/api/canvases/${c.id}/uploads/${u.upload}/..%2F..%2Fx`, { token, body: new Uint8Array(100) })).status, 400);
  assert.equal((await call("PUT", `/api/canvases/${c.id}/uploads/${u.upload}/0`, { token, body: new Uint8Array(100) })).status, 200);
  // Commit before every file is in
  const early = await call("POST", `/api/canvases/${c.id}/uploads/${u.upload}/commit`, { token, body: { manifest: 0 } });
  assert.equal(early.status, 409);
  // The reservation counts against the account while it is open
  assert.equal((await (await call("GET", "/api/me", { token })).json()).usage.bytes, 300);
  // Keys are the server's: c/<canvas>/<version>/<n>
  assert.deepEqual([...env.BLOBS.objects.keys()], [`c/${c.id}/${u.version}/0`]);
});

test("crypto round trip: what is uploaded is ciphertext; a guest with the link decrypts it; another link's key or a moved blob fails", async () => {
  const { token } = await appLogin("crypto@x.test");
  await setPlanSql("crypto@x.test", "cloud");
  const up = await upload(token, { "screens/a.html": "<h1>Secret board</h1>", "assets/x.svg": "<svg/>" });
  for (const b of env.BLOBS.objects.values()) assert.ok(!new TextDecoder().decode(b).includes("Secret"), "R2 holds ciphertext only");
  // The guest: id and key from the fragment
  const frag = cloudFragment(up.id, up.secret, up.write);
  const parsed = parseCloudFragment(`#${frag}`);
  assert.equal(parsed.role, "comment");
  assert.equal(parseCloudFragment(`#${cloudFragment(up.id, up.secret)}`).role, "view");
  assert.equal(parseCloudFragment("#AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA"), null, "a live-share fragment is not a cloud link");
  const meta = await call("GET", `/g/${up.id}`, { headers: { Origin: "https://link.test" } });
  assert.equal(meta.headers.get("Access-Control-Allow-Origin"), "https://link.test");
  const m = await meta.json();
  const key = await deriveCloud(parsed.secret, up.id);
  const blob = async (n, v = m.version) => new Uint8Array(await (await call("GET", `/g/${up.id}/f/${v}/${n}`)).arrayBuffer());
  const manifest = await openJson(key, fileAad(up.id, m.version, m.manifest), await blob(m.manifest));
  assert.equal(new TextDecoder().decode(await openBytes(key, fileAad(up.id, m.version, manifest.table["screens/a.html"].n), await blob(1))), "<h1>Secret board</h1>");
  // Another canvas's key, or a blob read as another index, does not open
  await assert.rejects(openBytes(await deriveCloud(randomBytes(16), up.id), fileAad(up.id, m.version, 1), await blob(1)));
  await assert.rejects(openBytes(key, fileAad(up.id, m.version, 2), await blob(1)));
  // Old versions are gone after a re-upload; asking for one is 404
  const again = await upload(token, { "screens/a.html": "<h1>v2</h1>" }, { id: up.id, secret: up.secret });
  assert.ok([...env.BLOBS.objects.keys()].every((k) => k.startsWith(`c/${up.id}/${again.version}/`)));
  assert.equal((await call("GET", `/g/${up.id}/f/${m.version}/1`)).status, 404);
  assert.equal((await call("GET", `/g/${up.id}/f/${again.version}/9`)).status, 404);
  assert.equal((await call("GET", `/g/AAAAAAAAAAAAAAAA`)).status, 404);
  assert.equal((await call("GET", `/g/..%2Fapi%2Fme`)).status, 404);
});

test("guest comments: the write ticket is needed (a view link has none), size and count limits, then the owner pulls and acknowledges them", async () => {
  const { token } = await appLogin("c@x.test");
  await setPlanSql("c@x.test", "cloud");
  const up = await upload(token);
  const ct = b64u(await sealJson(up.key, commentAad(up.id), { file: "a.html", text: "Nice", author: "Jiwoo" }));
  assert.equal((await call("POST", `/g/${up.id}/comments`, { body: ct })).status, 403, "no ticket (a view link)");
  assert.equal((await call("POST", `/g/${up.id}/comments`, { body: ct, headers: { "X-Easel-Write": b64u(randomBytes(16)) } })).status, 403, "wrong ticket");
  const w = { "X-Easel-Write": b64u(up.write) };
  assert.equal((await call("POST", `/g/${up.id}/comments`, { body: ct, headers: w })).status, 200);
  assert.equal((await call("POST", `/g/${up.id}/comments`, { body: "A".repeat(9000), headers: w })).status, 413);
  assert.equal((await call("POST", `/g/${up.id}/comments`, { body: "<script>", headers: w })).status, 413);
  // Guests see each other's (ciphertext)
  const seen = await (await call("GET", `/g/${up.id}/comments`)).json();
  assert.equal(seen.comments.length, 1);
  assert.deepEqual((await openJson(up.key, commentAad(up.id), Uint8Array.from(Buffer.from(seen.comments[0].ct, "base64url")))).text, "Nice");
  // Owner pull, then ack: gone from the server
  const pulled = await (await call("GET", `/api/canvases/${up.id}/comments`, { token })).json();
  assert.equal(pulled.comments.length, 1);
  const { token: other } = await appLogin("x@x.test");
  assert.equal((await call("POST", `/api/canvases/${up.id}/comments/ack`, { token: other, body: { ids: [pulled.comments[0].id] } })).status, 404);
  await call("POST", `/api/canvases/${up.id}/comments/ack`, { token, body: { ids: [pulled.comments[0].id] } });
  assert.equal((await (await call("GET", `/api/canvases/${up.id}/comments`, { token })).json()).comments.length, 0);
  // Rate: 20 per 10 minutes per address and canvas
  let last;
  for (let i = 0; i < 21; i++) last = await call("POST", `/g/${up.id}/comments`, { body: ct, headers: w, ip: "198.51.100.7" });
  assert.equal(last.status, 429);
  // Waiting-count cap
  await env.DB.prepare("DELETE FROM comments").run();
  for (let i = 0; i < 500; i++) await env.DB.prepare("INSERT INTO comments (id, canvas_id, ct, created_at) VALUES (?1, ?2, 'x', 0)").bind(`m${String(i).padStart(15, "0")}`, up.id).run();
  assert.equal((await call("POST", `/g/${up.id}/comments`, { body: ct, headers: w, ip: "198.51.100.8" })).status, 429);
});

// ---------------------------------------------------------------- transitions

test("states: owner take-down and restore, admin take-down (the owner cannot undo it), plan lowered then raised, delete now", async () => {
  const { token } = await appLogin("s@x.test");
  await setPlanSql("s@x.test", "cloud");
  const up = await upload(token);
  const guest = async () => (await call("GET", `/g/${up.id}`)).json();
  assert.equal((await call("POST", `/api/canvases/${up.id}/takedown`, { token })).status, 200);
  assert.equal((await guest()).status, "owner");
  assert.equal((await call("GET", `/g/${up.id}/f/${up.version}/0`)).status, 410, "blobs pause with the link");
  assert.equal((await call("GET", `/g/${up.id}/comments`)).status, 410);
  assert.equal((await call("POST", `/api/canvases/${up.id}/uploads`, { token, body: { sizes: [100] } })).status, 409, "no uploads while down");
  assert.equal((await call("POST", `/api/canvases/${up.id}/restore`, { token })).status, 200);
  assert.equal((await guest()).status, "open");
  // Admin take-down: paused, the owner cannot restore it
  const adm = await webLogin("admin@x.test", "admin");
  const td = await call("POST", `/admin/canvases/${up.id}/takedown`, { cookie: adm.cookie, form: { csrf: await adminCsrf(adm.cookie), kind: "phishing", reason: "Bank login look-alike" } });
  assert.equal(td.status, 303);
  assert.equal((await guest()).status, "removed");
  const r = await call("POST", `/api/canvases/${up.id}/restore`, { token });
  assert.equal(r.status, 403);
  assert.equal((await r.json()).why, "admin");
  assert.equal(env.__mailSink.at(-1).kind, "takedown");
  assert.ok(!env.__mailSink.at(-1).html.includes("<h1>A</h1>"), "mail never carries content");
  await call("POST", `/admin/canvases/${up.id}/restore`, { cookie: adm.cookie, form: { csrf: await adminCsrf(adm.cookie), reason: "Checked again: a parody page" } });
  assert.equal((await guest()).status, "open");
  // Plan lowered: paused; raised: back
  const aid = await accountId("s@x.test");
  await call("POST", `/admin/accounts/${aid}/plan`, { cookie: adm.cookie, form: { csrf: await adminCsrf(adm.cookie), plan: "free", reason: "Trial over" } });
  assert.equal((await guest()).status, "paused");
  assert.equal(env.__mailSink.at(-1).kind, "plan-down");
  await call("POST", `/admin/accounts/${aid}/plan`, { cookie: adm.cookie, form: { csrf: await adminCsrf(adm.cookie), plan: "cloud", until: "2027-01-06", reason: "Extended" } });
  assert.equal((await guest()).status, "open");
  const acct = await env.DB.prepare("SELECT * FROM accounts WHERE id = ?1").bind(aid).first();
  assert.equal(acct.plan_until, Date.parse("2027-01-06T23:59:59+09:00"));
  // Delete now: blobs and rows gone
  assert.equal((await call("DELETE", `/api/canvases/${up.id}`, { token })).status, 200);
  assert.equal(env.BLOBS.objects.size, 0);
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM canvases").first("n"), 0);
  assert.equal((await guest()).status, "missing");
  // Every step is in the audit log, with the admin's reasons
  const log = (await env.DB.prepare("SELECT action, actor, reason FROM audit WHERE account_id = ?1 ORDER BY seq").bind(aid).all()).results;
  assert.ok(log.some((l) => l.action === "takedown" && l.actor === "admin:admin@x.test" && l.reason === "Bank login look-alike"));
  assert.ok(log.some((l) => l.action === "plan" && l.reason === "Trial over"));
  assert.ok(log.some((l) => l.action === "delete-now" && l.actor === "self"));
});

test("scheduled job: a plan past its end is lowered and pauses canvases; 30 days later they are deleted; the digest counts without content", async () => {
  const { token } = await appLogin("e@x.test");
  await setPlanSql("e@x.test", "cloud");
  const up = await upload(token);
  await env.DB.prepare("UPDATE accounts SET plan_until = ?1").bind(clock + 1000).run();
  await call("POST", `/g/${up.id}/comments`, { body: b64u(await sealJson(up.key, commentAad(up.id), { text: "secret words" })), headers: { "X-Easel-Write": b64u(up.write) } });
  clock += 60 * 60 * 1000;
  const r = await scheduled(env, { digestHour: new Date(clock).getUTCHours() });
  assert.equal(r.expired, 1);
  assert.equal(r.digests, 1);
  const d = env.__mailSink.find((m) => m.kind === "digest");
  assert.match(d.subject, /1/);
  assert.ok(!d.html.includes("secret words") && !d.text.includes("secret words"));
  assert.equal((await env.DB.prepare("SELECT plan FROM accounts").first()).plan, "free");
  assert.equal((await (await call("GET", `/g/${up.id}`)).json()).status, "paused");
  // A second digest the same day is not sent
  assert.equal(await digest(env, clock + 1000), 0);
  clock += 29 * 24 * 60 * 60 * 1000;
  assert.equal((await scheduled(env, { digestHour: 99 })).deleted, 0);
  clock += 2 * 24 * 60 * 60 * 1000;
  assert.equal((await scheduled(env, { digestHour: 99 })).deleted, 1);
  assert.equal(env.BLOBS.objects.size, 0);
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM comments").first("n"), 0);
});

test("account deletion removes canvases, blobs, comments, sessions and tokens; the audit keeps the id, never the email, and cannot be changed", async () => {
  const { token } = await appLogin("gone@x.test");
  await setPlanSql("gone@x.test", "cloud");
  const up = await upload(token);
  const web = await webLogin("gone@x.test");
  const aid = await accountId("gone@x.test");
  // Wrong email, missing CSRF, foreign Origin: nothing happens
  await call("POST", "/dashboard/account/delete", { cookie: web.cookie, form: { csrf: web.csrf, email: "someone@x.test" } });
  assert.equal((await call("POST", "/dashboard/account/delete", { cookie: web.cookie, form: { email: "gone@x.test" } })).status, 403);
  assert.equal((await call("POST", "/dashboard/account/delete", { cookie: web.cookie, form: { csrf: web.csrf, email: "gone@x.test" }, origin: "https://evil.test" })).status, 403);
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts").first("n"), 1);
  const r = await call("POST", "/dashboard/account/delete", { cookie: web.cookie, form: { csrf: web.csrf, email: "GONE@x.test" } });
  assert.equal(r.status, 200);
  for (const t of ["accounts", "canvases", "sessions", "tokens", "comments", "uploads"]) assert.equal(await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first("n"), 0, t);
  assert.equal(env.BLOBS.objects.size, 0);
  assert.equal((await call("GET", "/api/me", { token })).status, 401);
  assert.equal((await (await call("GET", `/g/${up.id}`)).json()).status, "missing");
  const audit = (await env.DB.prepare("SELECT * FROM audit").all()).results;
  assert.ok(audit.some((a) => a.action === "account-deleted" && a.account_id === aid));
  assert.ok(!JSON.stringify(audit).includes("gone@x.test"));
  assert.throws(() => env.DB.sqlite.exec("UPDATE audit SET reason = 'x'"), /append-only/);
  assert.throws(() => env.DB.sqlite.exec("DELETE FROM audit"), /append-only/);
});

// ---------------------------------------------------------------- pages

async function adminCsrf(cookie) {
  const page = await (await call("GET", "/admin", { cookie })).text();
  return /name="csrf" value="([^"]+)"/.exec(page)?.[1] ?? (await (await call("GET", "/dashboard", { cookie })).text()).match(/name="csrf" value="([^"]+)"/)[1];
}

test("admin: only ADMIN_EMAILS, re-read on every request; 8-hour sessions; CSRF, Origin and a reason on every action", async () => {
  const user = await webLogin("user@x.test", "admin");
  const page = await call("GET", "/admin", { cookie: user.cookie });
  assert.equal(page.status, 403);
  assert.equal((await call("GET", "/admin")).status, 303, "not signed in → sign-in");
  const adm = await webLogin("admin@x.test", "admin");
  assert.equal(adm.res.headers.get("Location"), "/admin");
  assert.equal((await call("GET", "/admin", { cookie: adm.cookie })).status, 200);
  const csrf = await adminCsrf(adm.cookie);
  const aid = await accountId("user@x.test");
  const plan = (form, o = {}) => call("POST", `/admin/accounts/${aid}/plan`, { cookie: adm.cookie, form, ...o });
  assert.equal((await plan({ plan: "cloud", reason: "x" })).status, 403, "no CSRF token");
  assert.equal((await plan({ csrf: "A".repeat(32), plan: "cloud", reason: "x" })).status, 403, "wrong token");
  assert.equal((await plan({ csrf, plan: "cloud", reason: "x" }, { origin: "https://evil.test" })).status, 403, "foreign Origin");
  assert.equal((await plan({ csrf, plan: "cloud", reason: "x" }, { origin: null, headers: { "Sec-Fetch-Site": "cross-site" } })).status, 403);
  assert.equal((await plan({ csrf, plan: "cloud", reason: "x" }, { origin: null })).status, 403, "neither Origin nor Sec-Fetch-Site");
  assert.equal((await plan({ csrf, plan: "cloud", reason: "x" }, { origin: "null" })).status, 403, "Origin null alone");
  assert.equal((await plan({ csrf, plan: "cloud", reason: "x" }, { origin: "null", headers: { "Sec-Fetch-Site": "cross-site" } })).status, 403);
  // Origin "null" from our own page (strict referrer rules) passes on Sec-Fetch-Site: the reason check is reached
  assert.equal((await plan({ csrf, plan: "cloud", reason: "   " }, { origin: "null", headers: { "Sec-Fetch-Site": "same-origin" } })).status, 400);
  assert.equal((await plan({ csrf, plan: "cloud", reason: "   " })).status, 400, "a reason is required");
  assert.equal((await plan({ csrf, plan: "cloud", until: "2020-01-01", reason: "past" })).status, 400);
  assert.equal((await env.DB.prepare("SELECT plan FROM accounts WHERE id = ?1").bind(aid).first()).plan, "free");
  assert.equal((await plan({ csrf, plan: "cloud", reason: "Trial, studio of one" })).status, 303);
  assert.equal((await env.DB.prepare("SELECT plan FROM accounts WHERE id = ?1").bind(aid).first()).plan, "cloud");
  assert.equal(env.__mailSink.at(-1).to, "user@x.test");
  // A user's session cannot do admin actions even with its own CSRF token
  assert.equal((await call("POST", `/admin/accounts/${aid}/plan`, { cookie: user.cookie, form: { csrf: user.csrf, plan: "free", reason: "x" } })).status, 403);
  // Removed from ADMIN_EMAILS: refused at once (no redeploy of sessions needed)
  env.ADMIN_EMAILS = "second@x.test";
  assert.equal((await call("GET", "/admin", { cookie: adm.cookie })).status, 403);
  env.ADMIN_EMAILS = "admin@x.test";
  // 8 hours on: back to sign-in
  clock += 8 * 60 * 60 * 1000 + 1000;
  const stale = await call("GET", "/admin", { cookie: adm.cookie });
  assert.equal(stale.status, 303);
  assert.equal(stale.headers.get("Location"), "/auth/google?next=admin");
  assert.equal((await plan({ csrf, plan: "free", reason: "late" })).status, 403);
});

test("pages: names are escaped, every page has a strict CSP, the dashboard acts only on the session's own canvases", async () => {
  const { token } = await appLogin("p@x.test");
  await setPlanSql("p@x.test", "cloud");
  const up = await upload(token, undefined, { name: `<img src=x onerror=alert(1)>"'` });
  const web = await webLogin("p@x.test");
  const page = await call("GET", "/dashboard", { cookie: web.cookie });
  const htmlText = await page.text();
  assert.ok(!htmlText.includes("<img src=x"));
  assert.ok(htmlText.includes("&lt;img src=x onerror=alert(1)&gt;&quot;&#39;"));
  const csp = page.headers.get("Content-Security-Policy");
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(page.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(page.headers.get("Strict-Transport-Security"), "max-age=63072000; includeSubDomains");
  const other = await webLogin("q@x.test");
  assert.equal((await call("POST", `/dashboard/canvases/${up.id}/takedown`, { cookie: other.cookie, form: { csrf: other.csrf } })).status, 404);
  assert.equal((await call("POST", `/dashboard/canvases/${up.id}/takedown`, { cookie: web.cookie, form: { csrf: other.csrf } })).status, 403, "another session's token");
  assert.equal((await call("POST", `/dashboard/canvases/${up.id}/takedown`, { cookie: web.cookie, form: { csrf: web.csrf } })).status, 303);
  assert.equal((await (await call("GET", `/g/${up.id}`)).json()).status, "owner");
  // The admin sees the name (plain, decision b as changed), escaped
  const adm = await webLogin("admin@x.test", "admin");
  const ap = await (await call("GET", `/admin/canvases?f=all&c=${up.id}`, { cookie: adm.cookie })).text();
  assert.ok(ap.includes("&lt;img src=x"));
  assert.ok(!ap.includes("<img src=x"));
  // style-src 'self' blocks inline style attributes: none may be relied on
  for (const [p, cookie] of [["/dashboard", web.cookie], ["/dashboard/delete", web.cookie], ["/admin", adm.cookie], [`/admin/canvases?f=all&c=${up.id}`, adm.cookie], ["/admin/audit", adm.cookie], ["/report", ""], ["/terms", ""]]) {
    const body = await (await call("GET", p, { cookie })).text();
    assert.ok(!/\sstyle="/.test(body), `${p} has an inline style attribute`);
  }
});

test("reports: anyone may file one (link optional, must be a cloud link on the link page), rate-limited; opening the link is logged", async () => {
  const { token } = await appLogin("r@x.test");
  await setPlanSql("r@x.test", "cloud");
  const up = await upload(token);
  const link = `https://link.test/live/#${cloudFragment(up.id, up.secret)}`;
  assert.equal((await call("GET", `/report?c=${up.id}`)).status, 200);
  assert.equal((await call("POST", "/report", { form: { c: up.id, kind: "phishing", text: "x" }, origin: "https://evil.test" })).status, 403);
  assert.equal((await call("POST", "/report", { form: { c: up.id, kind: "phishing", text: "x" }, origin: "null" })).status, 403, "Origin null without Sec-Fetch-Site");
  assert.equal((await call("POST", "/report", { form: { c: up.id, kind: "phishing", link: "https://evil.test/#c.x", text: "x" } })).status, 400);
  assert.equal((await call("POST", "/report", { form: { c: up.id, kind: "phishing", link: "javascript:alert(1)", text: "x" } })).status, 400);
  assert.equal((await call("POST", "/report", { form: { kind: "phishing", link, text: "Looks like a bank login" } })).status, 200);
  const rep = await env.DB.prepare("SELECT * FROM reports").first();
  assert.equal(rep.canvas_id, up.id);
  const adm = await webLogin("admin@x.test", "admin");
  const csrf = await adminCsrf(adm.cookie);
  assert.equal((await call("POST", `/admin/reports/${rep.id}/open`, { cookie: adm.cookie, form: { csrf } })).status, 400, "reason needed");
  const open = await call("POST", `/admin/reports/${rep.id}/open`, { cookie: adm.cookie, form: { csrf, reason: "Checking the report" } });
  assert.equal(open.headers.get("Location"), link);
  assert.ok(await env.DB.prepare("SELECT 1 FROM audit WHERE action = 'open-report-link' AND actor = 'admin:admin@x.test'").first());
  let last;
  for (let i = 0; i < 11; i++) last = await call("POST", "/report", { form: { kind: "other", text: "x" }, ip: "192.0.2.50" });
  assert.equal(last.status, 429);
});

test("rate limit on sign-in", async () => {
  let last;
  for (let i = 0; i < 31; i++) last = await call("GET", "/auth/google", { ip: "192.0.2.9" });
  assert.equal(last.status, 429);
  assert.equal((await call("GET", "/auth/google", { ip: "192.0.2.10" })).status, 303);
});

// ---------------------------------------------------------------- terms, privacy, consent, retention

const KO = { "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8" };
const EN = { "Accept-Language": "en-US,en;q=0.9" };
const PLACEHOLDER = /\[[^\]]*\]|🔀|TODO|confirm|Coming soon|준비 중|곧 올라와요/;

test("legal pages: /privacy and /terms in Korean and English with their required sections, the operator, the strict CSP and no placeholders", async () => {
  const want = {
    privacy: {
      ko: ["처리 목적", "처리 항목과 보유 기간", "쿠키", "파기", "제3자 제공", "처리 위탁과 국외 이전", "정보주체의 권리", "안전성 확보 조치", "만 14세 미만", "개인정보 보호책임자", "권익침해 구제", "변경", "시행일"],
      en: ["Purposes", "What is processed and for how long", "Cookies", "Destruction", "Disclosure to third parties", "Processors and transfers abroad", "Your rights", "Security", "Children", "Privacy officer", "Remedies", "Changes", "Effective date"],
    },
    terms: {
      ko: ["제1조 서비스", "제2조 계정", "제3조 요금제", "제4조 한도", "제5조 콘텐츠의 권리", "제6조 금지 행위", "제7조 신고와 내림", "제8조", "제9조", "제10조 책임", "제11조 약관의 변경", "제12조 준거법과 관할", "제13조 운영자와 연락처", "부칙"],
      en: ["1. The service", "2. Accounts", "3. Plans", "4. Limits", "5. Your content", "6. Prohibited use", "7. Reports and take-downs", "10. Liability", "11. Changes to these terms", "12. Governing law and jurisdiction", "Effective date"],
    },
  };
  for (const kind of ["privacy", "terms"]) {
    for (const [lang, headers] of [["ko", KO], ["en", EN]]) {
      const r = await call("GET", `/${kind}`, { headers });
      assert.equal(r.status, 200);
      const body = await r.text();
      assert.match(body, new RegExp(`<html lang="${lang}">`));
      const h2 = [...body.matchAll(/<h2>(.*?)<\/h2>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""));
      for (const h of want[kind][lang]) assert.ok(h2.some((x) => x.includes(h)), `${kind} ${lang}: ${h}`);
      const text = body.replace(/<[^>]+>/g, " ");
      assert.ok(!PLACEHOLDER.test(text), `${kind} ${lang} has a placeholder: ${text.match(PLACEHOLDER)?.[0]}`);
      for (const fact of ["d-t-it", "807-42-01337", "Nambusunhwan-ro", "hello@d-t-it.com"]) assert.ok(text.includes(fact), `${kind} ${lang}: ${fact}`);
      assert.ok(!/\sstyle="|<script(?![^>]*src=)/.test(body), "no inline style or script");
      const csp = r.headers.get("Content-Security-Policy");
      assert.match(csp, /default-src 'none'/);
      assert.match(csp, /script-src 'self'/);
      assert.match(csp, /style-src 'self'/);
      assert.match(csp, /frame-ancestors 'none'/);
      // The footer links both, and each document links the other
      assert.ok(body.includes('href="/privacy"') && body.includes('href="/terms"'));
    }
  }
  // The document itself (the page's frame, such as the language control, is UI copy in 해요체)
  const article = (h) => /<article[\s\S]*<\/article>/.exec(h)[0].replace(/<[^>]+>/g, " ");
  const pk = article(await (await call("GET", "/privacy", { headers: KO })).text());
  for (const s of ["Cloudflare, Inc.", "Google LLC", "Resend", "30일", "1년", "박현", "118"]) assert.ok(pk.includes(s), s);
  // Korean legal text is in the plain "-다" form, not 해요체
  assert.ok(!/[가-힣](요|세요)\./.test(pk), "privacy (ko) uses 해요체");
  const tk = article(await (await call("GET", "/terms", { headers: KO })).text());
  assert.ok(!/[가-힣](요|세요)\./.test(tk), "terms (ko) uses 해요체");
  for (const s of ["캔버스 20개", "100MB", "2GB", "30일", "대한민국 법"]) assert.ok(tk.includes(s), s);
  // The contact comes from the deployment
  env.CONTACT = "legal@x.test";
  assert.ok((await (await call("GET", "/terms", { headers: EN })).text()).includes("legal@x.test"));
});

test("consent: the sign-in page and a failed sign-in say signing in accepts the terms; the account records the version and the time", async () => {
  for (const [headers, words] of [[KO, ["로그인하면 ", "이용약관", "개인정보처리방침"]], [EN, ["By signing in, you agree to the ", "Terms", "Privacy Policy"]]]) {
    const page = await (await call("GET", "/dashboard", { headers })).text();
    const line = /<p class="consent">(.*?)<\/p>/.exec(page)?.[1] ?? "";
    for (const w of words) assert.ok(line.includes(w), w);
    assert.ok(line.includes('href="/terms"') && line.includes('href="/privacy"'));
    // It comes before the user continues to Google: on the page that holds the Google button
    assert.ok(page.indexOf("/auth/google?next=dashboard") < page.indexOf('class="consent"'));
  }
  const start = await call("GET", "/auth/google?next=dashboard");
  const state = new URL(start.headers.get("Location")).searchParams.get("state");
  const failed = await (await call("GET", `/auth/callback?error=access_denied&state=${state}`, { cookie: cookieVal(start, "__Host-easel_l") })).text();
  assert.ok(failed.includes('class="consent"'), "the retry button leads to Google too");

  // Web and app sign-ups record the terms; the admin entry (no consent line) does not
  const { TERMS_VERSION } = await import("../cloud/src/util.mjs");
  await webLogin("web@x.test");
  await appLogin("app@x.test");
  await webLogin("admin@x.test", "admin");
  const row = (e) => env.DB.prepare("SELECT terms_version, terms_at FROM accounts WHERE email = ?1").bind(e).first();
  assert.deepEqual(await row("web@x.test"), { terms_version: TERMS_VERSION, terms_at: clock });
  assert.deepEqual(await row("app@x.test"), { terms_version: TERMS_VERSION, terms_at: clock });
  assert.deepEqual(await row("admin@x.test"), { terms_version: null, terms_at: null });
  // Same version at the next sign-in: unchanged; an older version: recorded again, with an audit row
  clock += 1000;
  await webLogin("web@x.test");
  assert.equal((await row("web@x.test")).terms_at, clock - 1000);
  await env.DB.prepare("UPDATE accounts SET terms_version = '2000-01-01' WHERE email = 'web@x.test'").run();
  await webLogin("web@x.test");
  assert.deepEqual(await row("web@x.test"), { terms_version: TERMS_VERSION, terms_at: clock });
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM audit WHERE action = 'terms-accepted' AND account_id = ?1 AND detail = ?2").bind(await accountId("web@x.test"), TERMS_VERSION).first("n");
  assert.equal(n, 2);
});

test("retention: rate counters end with their window, views after 30 days, reports and audit rows after a year (younger audit rows still cannot be deleted)", async () => {
  await call("GET", "/auth/google", { ip: "192.0.2.77" });
  const { token } = await appLogin("keep@x.test");
  await setPlanSql("keep@x.test", "cloud");
  const up = await upload(token);
  await call("GET", `/g/${up.id}`);
  assert.ok((await env.DB.prepare("SELECT COUNT(*) AS n FROM rate").first("n")) > 0);
  const old = clock - 400 * DAY_MS;
  await env.DB.prepare("INSERT INTO reports (id, canvas_id, kind, text, created_at) VALUES ('oldoldoldoldoldo', ?1, 'other', 'old', ?2), ('newnewnewnewnewn', ?1, 'other', 'new', ?3)").bind(up.id, old, clock).run();
  await env.DB.prepare("INSERT INTO audit (at, actor, action) VALUES (?1, 'system', 'ancient')").bind(Date.parse("2025-01-01T00:00:00Z")).run();
  await env.DB.prepare("INSERT INTO views (canvas_id, day, n) VALUES (?1, ?2, 5)").bind(up.id, Math.floor(clock / DAY_MS) - 31).run();
  clock += 2 * 60 * 60 * 1000;
  await scheduled(env, { digestHour: 99 });
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM rate").first("n"), 0, "every window (at most an hour) has ended");
  assert.deepEqual((await env.DB.prepare("SELECT text FROM reports").all()).results, [{ text: "new" }]);
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM audit WHERE action = 'ancient'").first("n"), 0);
  assert.ok((await env.DB.prepare("SELECT COUNT(*) AS n FROM audit").first("n")) > 0);
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM views WHERE day < ?1").bind(Math.floor(clock / DAY_MS) - 30).first("n"), 0);
  assert.throws(() => env.DB.sqlite.exec("DELETE FROM audit"), /append-only/);
  assert.throws(() => env.DB.sqlite.exec("UPDATE audit SET reason = 'x'"), /append-only/);
});

test("admin copy: actor labels name the admin by email, never 'me'; Korean notes are 해요체", async () => {
  const user = await webLogin("u2@x.test");
  const adm = await webLogin("admin@x.test", "admin");
  const csrf = await adminCsrf(adm.cookie);
  const aid = await accountId("u2@x.test");
  await call("POST", `/admin/accounts/${aid}/plan`, { cookie: adm.cookie, form: { csrf, plan: "cloud", reason: "Trial" } });
  await call("POST", "/report", { form: { kind: "other", text: "x" } });
  const en = (await (await call("GET", "/admin/audit", { cookie: adm.cookie, headers: EN })).text()).replace(/<[^>]+>/g, "|");
  assert.ok(en.includes("Admin admin@x.test"));
  assert.ok(en.includes("Account owner"));
  assert.ok(en.includes("Guest (anonymous)"));
  const ko = (await (await call("GET", "/admin/audit", { cookie: adm.cookie, headers: KO })).text()).replace(/<[^>]+>/g, "|");
  assert.ok(ko.includes("관리자 admin@x.test"));
  assert.ok(ko.includes("계정 주인"));
  assert.ok(!ko.includes("|본인|"));
  for (const p of ["/admin", `/admin?a=${aid}`, "/admin/canvases?f=all", "/admin/audit"]) {
    const t = (await (await call("GET", p, { cookie: adm.cookie, headers: KO })).text()).replace(/<[^>]+>/g, "|");
    assert.ok(!/[가-힣]다\./.test(t), `${p} has a -다 sentence: ${t.match(/[^|]*[가-힣]다\.[^|]*/)?.[0]}`);
  }
  const dash = (await (await call("GET", "/dashboard", { cookie: user.cookie, headers: KO })).text()).replace(/<[^>]+>/g, "|");
  assert.ok(!/[가-힣]다\./.test(dash));
});

test("language: the control on every page offers each language in its own script; a saved choice wins over Accept-Language; next stays on this host", async () => {
  const page = await (await call("GET", "/privacy", { headers: KO })).text();
  assert.match(page, /<details class="lang">/);
  assert.ok(page.includes('lang="en" hreflang="en"') && page.includes(">English<") && page.includes(">한국어<"));
  assert.ok(page.includes(`href="/lang?to=en&amp;next=%2Fprivacy"`));
  const set = await call("GET", "/lang?to=en&next=%2Fprivacy");
  assert.equal(set.status, 303);
  assert.equal(set.headers.get("Location"), "/privacy");
  assert.match(cookieOf(set, "__Host-easel_lang"), /^__Host-easel_lang=en; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=31536000/);
  const en = await (await call("GET", "/privacy", { headers: { ...KO, Cookie: "__Host-easel_lang=en" } })).text();
  assert.match(en, /<html lang="en">/);
  const ko = await (await call("GET", "/terms", { headers: { ...EN, Cookie: "__Host-easel_lang=ko" } })).text();
  assert.match(ko, /<html lang="ko">/);
  assert.ok(ko.includes("/fonts/pretendard-1.3.9/pretendard.css"), "Korean pages load the Pretendard subsets");
  assert.ok(!en.includes("pretendard.css"), "English pages do not");
  assert.match((await call("GET", "/terms", { headers: { ...EN, Cookie: "__Host-easel_lang=xx" } }).then((r) => r.text())), /<html lang="en">/, "an unknown saved value falls back");
  for (const next of ["//evil.test/x", "https://evil.test/", "/\\evil.test", "/auth/callback?code=x", "/lang?to=ko"]) {
    assert.equal((await call("GET", `/lang?to=ko&next=${encodeURIComponent(next)}`)).headers.get("Location"), "/dashboard", next);
  }
  const bad = await call("GET", "/lang?to=xx&next=%2Fterms");
  assert.equal(bad.headers.get("Location"), "/terms");
  assert.equal(cookieOf(bad, "__Host-easel_lang"), undefined);
  assert.match((await call("GET", "/terms")).headers.get("Content-Security-Policy"), /font-src 'self'/);
});

test("account tab: its own page with the plan, the mail setting, sign-out and the way to delete; no blue anywhere in the stylesheet", async () => {
  const web = await webLogin("acct@x.test");
  const r = await call("GET", "/dashboard/account", { cookie: web.cookie, headers: EN });
  assert.equal(r.status, 200);
  const body = await r.text();
  assert.ok(body.includes('href="/dashboard/account" aria-current="page"'));
  assert.ok(body.includes('action="/dashboard/signout"') && body.includes('href="/dashboard/delete"') && body.includes('action="/dashboard/digest"'));
  assert.equal((await call("POST", "/dashboard/digest", { cookie: web.cookie, form: { csrf: web.csrf, digest: "0" } })).headers.get("Location"), "/dashboard/account");
  assert.equal((await call("GET", "/dashboard/account")).status, 200, "signed out: the sign-in page");
  const css = await (await call("GET", "/static/cloud.css")).text();
  for (const blue of ["#155eef", "#1f5fd6", "#0f4fd6", "--select", "--blue"]) assert.ok(!css.includes(blue), blue);
  // Copy never promises a mail that is not sent yet
  const dash = await (await call("GET", "/dashboard", { cookie: web.cookie, headers: EN })).text();
  assert.ok(!/you('|&#39;)ll get an email|gets an email|in your email/i.test(dash + body));
});

// ---------------------------------------------------------------- dashboard frames

test("sealed: the owner's session gets its canvas's manifest and waiting comments as ciphertext, with no view counted, down or not", async () => {
  const { token } = await appLogin("f@x.test");
  await setPlanSql("f@x.test", "cloud");
  const up = await upload(token, undefined, { name: "Frames" });
  const ct = b64u(await sealJson(up.key, commentAad(up.id), { file: "a.html", text: "Nice", author: "Jiwoo" }));
  assert.equal((await call("POST", `/g/${up.id}/comments`, { body: ct, headers: { "X-Easel-Write": b64u(up.write) } })).status, 200);
  const web = await webLogin("f@x.test");
  const views = async () => (await (await call("GET", `/api/canvases/${up.id}`, { token })).json()).views7;
  const sealed = (cookie, id = up.id) => call("GET", `/dashboard/canvases/${id}/sealed`, { cookie });
  const before = await views();

  const r = await sealed(web.cookie);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("Content-Type"), /^application\/json/);
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  const body = await r.json();
  assert.deepEqual(Object.keys(body).sort(), ["comments", "ct", "id", "n", "version"]);
  assert.equal(body.id, up.id);
  assert.equal(body.version, up.version);
  assert.equal(body.n, 0);
  // Ciphertext only: it opens with the link key in the browser, and is exactly what R2 holds
  const raw = Uint8Array.from(Buffer.from(body.ct, "base64url"));
  assert.deepEqual(raw, new Uint8Array(await (await env.BLOBS.get(`c/${up.id}/${up.version}/0`)).arrayBuffer()));
  const manifest = await openJson(up.key, fileAad(up.id, body.version, body.n), raw);
  assert.equal(manifest.title, "Frames");
  assert.deepEqual(Object.keys(manifest.board.boards), ["a.html"]);
  assert.equal(body.comments.length, 1);
  assert.deepEqual(Object.keys(body.comments[0]).sort(), ["ct", "id"]);
  assert.equal((await openJson(up.key, commentAad(up.id), Uint8Array.from(Buffer.from(body.comments[0].ct, "base64url")))).file, "a.html");
  await sealed(web.cookie);
  assert.equal(await views(), before, "the dashboard counts no view");
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM views WHERE canvas_id = ?1").bind(up.id).first("n"), 0);

  // Refused: no session (JSON 401, not the sign-in page), a Bearer token alone, another account, unknown or malformed ids
  const anon = await sealed("");
  assert.equal(anon.status, 401);
  assert.match(anon.headers.get("Content-Type"), /^application\/json/);
  assert.equal((await call("GET", `/dashboard/canvases/${up.id}/sealed`, { token })).status, 401, "a token is not a session");
  const other = await webLogin("g@x.test");
  assert.equal((await sealed(other.cookie)).status, 404);
  assert.equal((await sealed(web.cookie, "A".repeat(16))).status, 404);
  assert.equal((await sealed(web.cookie, "..%2F..")).status, 404);
  assert.equal((await call("GET", `/dashboard/canvases/${up.id}/sealed/x`, { cookie: web.cookie })).status, 404);
  // A canvas with no copy yet has nothing to hand out
  const bare = await (await call("POST", "/api/canvases", { token, body: { name: "Empty", writeHash: await writeHash(randomBytes(16)) } })).json();
  assert.equal((await sealed(web.cookie, bare.id)).status, 404);

  // Down: the guest route says 410, the owner still gets the ciphertext (taken down by the owner, then by the operator)
  assert.equal((await call("POST", `/api/canvases/${up.id}/takedown`, { token })).status, 200);
  assert.equal((await call("GET", `/g/${up.id}`)).status, 410);
  assert.equal((await sealed(web.cookie)).status, 200);
  await env.DB.prepare("UPDATE canvases SET down_by = 'admin' WHERE id = ?1").bind(up.id).run();
  assert.equal((await sealed(web.cookie)).status, 200);
  assert.equal(await views(), before);

  // Rate-limited per account, like its neighbours
  let last;
  for (let i = 0; i < 600; i++) last = await sealed(web.cookie);
  assert.equal(last.status, 429);
});

test("dashboard rows carry what the frames need; the frames' scripts are same-origin files; headlines never end '….' or put a particle after '…'", async () => {
  const { token } = await appLogin("h@x.test");
  await setPlanSql("h@x.test", "cloud");
  const long = "Intercut No.14 — city film festival posters and ticket flow";
  assert.equal(long.length, 59);
  const name60 = `${long}s`;
  const up = await upload(token, undefined, { name: name60 });
  const ct = b64u(await sealJson(up.key, commentAad(up.id), { file: "a.html", text: "Nice", author: "Jiwoo" }));
  await call("POST", `/g/${up.id}/comments`, { body: ct, headers: { "X-Easel-Write": b64u(up.write) } });
  await call("POST", `/g/${up.id}/comments`, { body: ct, headers: { "X-Easel-Write": b64u(up.write) } });
  const web = await webLogin("h@x.test");
  const en = await (await call("GET", "/dashboard", { cookie: web.cookie, headers: { "Accept-Language": "en-US" } })).text();
  assert.ok(en.includes(`data-id="${up.id}" data-v="${up.version}" data-n="2"`));
  assert.ok(en.includes('<script src="/static/js/k.js"></script></head>'), "k.js runs before the body");
  assert.ok(en.includes('<script type="module" src="/static/js/frames.js"></script></body>'));
  assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/.test(en), "no inline script");
  const words = JSON.parse(/data-t="([^"]+)"/.exec(en)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&"));
  assert.deepEqual(Object.keys(words).sort(), ["alt", "failed", "none", "onBoard", "onBoards", "open", "other"]);
  assert.match(en, /data-frames="Layouts are opened in this tab/);
  const h1en = /<h1 class="t40 head">(.*?)<\/h1>/.exec(en)[1];
  assert.match(h1en, /2 new comments on Intercut No\.14 — city film…</);
  assert.ok(!h1en.includes("…."), h1en);
  const ko = await (await call("GET", "/dashboard", { cookie: web.cookie, headers: { "Accept-Language": "ko-KR" } })).text();
  const h1ko = /<h1 class="t40 head">(.*?)<\/h1>/.exec(ko)[1];
  assert.match(h1ko, /새 댓글 2개가 달렸어요: Intercut No\.14 — city film…</);
  assert.ok(!/…[에을를이가은는의.]/.test(h1ko), h1ko);
  // A short name keeps its period in English
  await call("PATCH", `/api/canvases/${up.id}`, { token, body: { name: "Short" } });
  const en2 = await (await call("GET", "/dashboard", { cookie: web.cookie, headers: { "Accept-Language": "en-US" } })).text();
  assert.match(en2, /2 new comments on Short\.</);
  // No canvases: no frame scripts at all
  const { token: t2 } = await appLogin("i@x.test");
  await setPlanSql("i@x.test", "cloud");
  const web2 = await webLogin("i@x.test");
  const empty = await (await call("GET", "/dashboard", { cookie: web2.cookie })).text();
  assert.ok(!empty.includes("frames.js") && !empty.includes("k.js"));
  assert.ok(t2);
});
