// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Google sign-in (authorization code + PKCE + state + nonce, ID token checked against Google's keys), browser sessions, the local
// Easel's sign-in (127.0.0.1 loopback with a one-time code and its own PKCE), API tokens. Nothing here stores a secret as is: session
// cookies, API tokens and one-time codes are kept as SHA-256 hashes.
import { TERMS_VERSION, b64u, CODE_MS, LOGIN_COOKIE, LOGIN_MS, SESSION_COOKIE, SESSION_MS, ADMIN_MS, audit, clearCookie, cookies, err, now, rateOk, clientKey, redirect, rid, same, setCookie, sha256Hex, readJson, json } from "./util.mjs";

export const GOOGLE = {
  auth: "https://accounts.google.com/o/oauth2/v2/auth",
  token: "https://oauth2.googleapis.com/token",
  jwks: "https://www.googleapis.com/oauth2/v3/certs",
  issuers: ["https://accounts.google.com", "accounts.google.com"],
};
/** Google's endpoints, or a test issuer's when the deployment names one (wrangler.toml never does; cloud/dev.mjs and the tests do) */
export function provider(env) {
  if (env.GOOGLE_ISSUER) return { auth: env.GOOGLE_AUTH_URL, token: env.GOOGLE_TOKEN_URL, jwks: env.GOOGLE_JWKS_URL, issuers: [env.GOOGLE_ISSUER] };
  return GOOGLE;
}
const publicUrl = (env) => String(env.PUBLIC_URL ?? "").replace(/\/+$/, "");
const redirectUri = (env) => `${publicUrl(env)}/auth/callback`;
export const adminEmails = (env) =>
  new Set(
    String(env.ADMIN_EMAILS ?? "")
      .split(/[,\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

async function s256(verifier) {
  return b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

/** Web pages that may follow a sign-in (no open redirect: a fixed list) */
const NEXT = { dashboard: "/dashboard", admin: "/admin" };

/** Starts Google sign-in for the browser (next: dashboard | admin) or for a local Easel (app: { port, state, challenge }) */
export async function startLogin(req, env, { next = "dashboard", app = null } = {}) {
  if (!(await rateOk(env, `signin:${await clientKey(req, env)}`, 30, 600))) return err(429, "Too many sign-in attempts. Try again in a few minutes.");
  if (!env.GOOGLE_CLIENT_ID || !publicUrl(env)) return err(503, "Sign-in is not configured");
  const state = rid(24);
  const verifier = rid(48);
  const nonce = rid(16);
  const bind = rid(24);
  await env.DB.prepare("INSERT INTO logins (state, verifier, nonce, bind_hash, kind, next, app_port, app_state, app_challenge, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)")
    .bind(state, verifier, nonce, await sha256Hex(bind), app ? "app" : "web", app ? null : (NEXT[next] ? next : "dashboard"), app?.port ?? null, app?.state ?? null, app?.challenge ?? null, now(env))
    .run();
  const p = provider(env);
  const u = new URL(p.auth);
  u.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(env),
    response_type: "code",
    scope: "openid email",
    state,
    nonce,
    code_challenge: await s256(verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return redirect(u.toString(), { "Set-Cookie": setCookie(LOGIN_COOKIE, bind, LOGIN_MS / 1000) }, env);
}

/** The loopback address an app sign-in returns to: only 127.0.0.1, a port above 1023, path /cb (exact allow-list) */
export const loopback = (port) => `http://127.0.0.1:${port}/cb`;
export function appParams(url) {
  const port = Number(url.searchParams.get("port"));
  const state = url.searchParams.get("state") ?? "";
  const challenge = url.searchParams.get("challenge") ?? "";
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return null;
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(state) || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return null;
  return { port, state, challenge };
}

/** Google came back. Returns a Response (redirect, or the failure page via onFail) */
export async function callback(req, env, url, { onFail }) {
  const state = url.searchParams.get("state") ?? "";
  const login = /^[A-Za-z0-9_-]{32}$/.test(state) ? await env.DB.prepare("SELECT * FROM logins WHERE state = ?1").bind(state).first() : null;
  if (login) await env.DB.prepare("DELETE FROM logins WHERE state = ?1").bind(state).run(); // one use, whatever happens next
  const bind = cookies(req)[LOGIN_COOKIE] ?? "";
  const clear = { "Set-Cookie": clearCookie(LOGIN_COOKIE) };
  if (!login || now(env) - login.created_at > LOGIN_MS || !same(await sha256Hex(bind), login.bind_hash)) return onFail("expired", null, clear);
  const backToApp = (q) => redirect(`${loopback(login.app_port)}?${new URLSearchParams({ ...q, state: login.app_state })}`, clear, env);
  if (url.searchParams.get("error") || !url.searchParams.get("code")) return login.kind === "app" ? backToApp({ error: "cancelled" }) : onFail("cancelled", login, clear);
  let claims;
  try {
    claims = await exchange(env, url.searchParams.get("code"), login);
  } catch (e) {
    if (env.DEBUG) console.log("sign-in failed:", e.message);
    return login.kind === "app" ? backToApp({ error: "failed" }) : onFail("failed", login, clear);
  }
  const account = await upsertAccount(env, claims);
  if (!account) return login.kind === "app" ? backToApp({ error: "failed" }) : onFail("failed", login, clear);
  await audit(env, { actor: "self", account: account.id, action: login.kind === "app" ? "signin-app" : "signin" });
  // Both entries people sign in from (Easel's popover, the dashboard's sign-in page) say, before Google, that signing in accepts the
  // terms. The admin entry goes straight to Google without that line, so it records nothing
  if (login.kind === "app" || login.next !== "admin") await acceptTerms(env, account);
  if (login.kind === "app") {
    const code = rid(32);
    await env.DB.prepare("INSERT INTO app_codes (hash, account_id, challenge, created_at) VALUES (?1, ?2, ?3, ?4)").bind(await sha256Hex(code), account.id, login.app_challenge, now(env)).run();
    return backToApp({ code });
  }
  const sid = rid(32);
  const t = now(env);
  await env.DB.prepare("INSERT INTO sessions (id_hash, account_id, csrf, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(await sha256Hex(sid), account.id, rid(24), t, t + SESSION_MS).run();
  return withCookies(NEXT[login.next] ?? "/dashboard", [clearCookie(LOGIN_COOKIE), setCookie(SESSION_COOKIE, sid, SESSION_MS / 1000)], env);
}
function withCookies(location, list, env) {
  const r = redirect(location, {}, env);
  for (const c of list) r.headers.append("Set-Cookie", c);
  return r;
}

async function exchange(env, code, login) {
  const p = provider(env);
  const res = await fetch(p.token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET ?? "", redirect_uri: redirectUri(env), grant_type: "authorization_code", code_verifier: login.verifier }),
  });
  if (!res.ok) throw new Error(`token endpoint ${res.status}`);
  const body = await res.json();
  return verifyIdToken(env, String(body.id_token ?? ""), { nonce: login.nonce });
}

let jwksCache = { url: "", at: 0, keys: [] };
async function jwks(env, url, force = false) {
  if (!force && jwksCache.url === url && now(env) - jwksCache.at < 60 * 60 * 1000) return jwksCache.keys;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  const keys = (await res.json()).keys ?? [];
  jwksCache = { url, at: now(env), keys };
  return keys;
}
const unb64uJson = (s) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
const unb64uBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** RS256 signature by one of the issuer's keys, then issuer, audience, expiry, issue time, nonce, a verified email */
export async function verifyIdToken(env, token, { nonce }) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("not a JWT");
  const head = unb64uJson(parts[0]);
  const claims = unb64uJson(parts[1]);
  if (head.alg !== "RS256" || typeof head.kid !== "string") throw new Error("unexpected alg");
  const p = provider(env);
  let jwk = (await jwks(env, p.jwks)).find((k) => k.kid === head.kid);
  if (!jwk) jwk = (await jwks(env, p.jwks, true)).find((k) => k.kid === head.kid); // keys rotate
  if (!jwk || jwk.kty !== "RSA") throw new Error("unknown key");
  const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, unb64uBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new Error("bad signature");
  const t = Math.floor(now(env) / 1000);
  if (!p.issuers.includes(claims.iss)) throw new Error("issuer");
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(env.GOOGLE_CLIENT_ID) || (Array.isArray(claims.aud) && claims.azp !== env.GOOGLE_CLIENT_ID)) throw new Error("audience");
  if (!Number.isFinite(claims.exp) || claims.exp < t - 60) throw new Error("expired");
  if (!Number.isFinite(claims.iat) || claims.iat > t + 300) throw new Error("issued in the future");
  if (!nonce || claims.nonce !== nonce) throw new Error("nonce");
  if (claims.email_verified !== true && claims.email_verified !== "true") throw new Error("email not verified");
  if (typeof claims.sub !== "string" || !claims.sub || typeof claims.email !== "string" || !/^[^@\s]+@[^@\s]+$/.test(claims.email)) throw new Error("claims");
  return { sub: claims.sub, email: claims.email.toLowerCase() };
}

async function upsertAccount(env, { sub, email }) {
  const t = now(env);
  let a = await env.DB.prepare("SELECT * FROM accounts WHERE google_sub = ?1").bind(sub).first();
  if (a) {
    if (a.email !== email) {
      const other = await env.DB.prepare("SELECT id FROM accounts WHERE email = ?1").bind(email).first();
      if (other) return null; // that address belongs to another Google account here
    }
    await env.DB.prepare("UPDATE accounts SET email = ?1, seen_at = ?2 WHERE id = ?3").bind(email, t, a.id).run();
    return { ...a, email };
  }
  if (await env.DB.prepare("SELECT id FROM accounts WHERE email = ?1").bind(email).first()) return null;
  const id = `ac_${rid(12)}`;
  await env.DB.prepare("INSERT INTO accounts (id, email, google_sub, plan, created_at, seen_at) VALUES (?1, ?2, ?3, 'free', ?4, ?4)").bind(id, email, sub, t).run();
  await audit(env, { actor: "self", account: id, action: "signup" });
  return { id, email, terms_version: null };
}

/** Records the terms version accepted at this sign-in, when it differs from the one on the account (with the time, and in the audit) */
async function acceptTerms(env, account) {
  if (account.terms_version === TERMS_VERSION) return;
  const t = now(env);
  await env.DB.prepare("UPDATE accounts SET terms_version = ?1, terms_at = ?2 WHERE id = ?3").bind(TERMS_VERSION, t, account.id).run();
  await audit(env, { actor: "self", account: account.id, action: "terms-accepted", detail: TERMS_VERSION });
}

/** POST /api/app/token { code, verifier }: the one-time code from the loopback, for an API token (once) */
export async function appToken(req, env) {
  if (!(await rateOk(env, `token:${await clientKey(req, env)}`, 30, 600))) return err(429, "Too many attempts");
  const b = await readJson(req, 2048);
  const code = String(b?.code ?? "");
  const verifier = String(b?.verifier ?? "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(code) || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier)) return err(400, "bad request");
  const hash = await sha256Hex(code);
  const row = await env.DB.prepare("SELECT * FROM app_codes WHERE hash = ?1").bind(hash).first();
  if (row) await env.DB.prepare("DELETE FROM app_codes WHERE hash = ?1").bind(hash).run();
  if (!row || now(env) - row.created_at > CODE_MS || !same(await s256(verifier), row.challenge)) return err(400, "invalid code");
  const token = `ec_${rid(32)}`;
  await env.DB.prepare("INSERT INTO tokens (hash, account_id, created_at, used_at) VALUES (?1, ?2, ?3, ?3)").bind(await sha256Hex(token), row.account_id, now(env)).run();
  const a = await env.DB.prepare("SELECT email FROM accounts WHERE id = ?1").bind(row.account_id).first();
  return json(200, { token, email: a?.email ?? "" });
}

/** Authorization: Bearer ec_… → the account (null otherwise). Never a cookie: the API cannot be driven from a web page */
export async function tokenAccount(req, env) {
  const m = /^Bearer (ec_[A-Za-z0-9_-]{43})$/.exec(req.headers.get("Authorization") ?? "");
  if (!m) return null;
  const hash = await sha256Hex(m[1]);
  const row = await env.DB.prepare("SELECT a.*, t.hash AS token_hash, t.used_at AS token_used FROM tokens t JOIN accounts a ON a.id = t.account_id WHERE t.hash = ?1").bind(hash).first();
  if (!row) return null;
  const t = now(env);
  if (t - row.token_used > 60 * 60 * 1000) {
    await env.DB.batch([env.DB.prepare("UPDATE tokens SET used_at = ?1 WHERE hash = ?2").bind(t, hash), env.DB.prepare("UPDATE accounts SET seen_at = ?1 WHERE id = ?2").bind(t, row.id)]);
  }
  return row;
}

/** The browser session (cookie) → { account, session } or null */
export async function sessionOf(req, env) {
  const sid = cookies(req)[SESSION_COOKIE];
  if (!sid || !/^[A-Za-z0-9_-]{43}$/.test(sid)) return null;
  const hash = await sha256Hex(sid);
  const row = await env.DB.prepare("SELECT s.id_hash, s.csrf, s.created_at AS s_created, s.expires_at, a.* FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.id_hash = ?1").bind(hash).first();
  if (!row || row.expires_at <= now(env)) return null;
  const { id_hash, csrf, s_created, expires_at, ...account } = row;
  return { account, session: { hash: id_hash, csrf, createdAt: s_created, expiresAt: expires_at } };
}
/** Admin: a session from the last 8 hours, of an address in ADMIN_EMAILS (read again on every request) */
export function isAdmin(env, s) {
  return !!s && adminEmails(env).has(String(s.account.email).toLowerCase()) && now(env) - s.session.createdAt < ADMIN_MS;
}
export const adminLeft = (env, s) => Math.max(0, ADMIN_MS - (now(env) - s.session.createdAt));

/**
 * Did this request come from one of our own pages? Origin when the browser sends a real one; "null" (sent by some browsers under
 * strict referrer rules) and a missing Origin fall back to Sec-Fetch-Site, which must say same-origin. Neither header: refuse.
 */
export function fromHere(req, env) {
  const raw = req.headers.get("Origin");
  const origin = raw === "null" ? null : raw;
  if (origin != null) return origin === publicUrl(env);
  return req.headers.get("Sec-Fetch-Site") === "same-origin";
}

/**
 * State-changing browser requests: the form's CSRF token must match the session's, and the request must come from this origin
 * (fromHere). SameSite=Lax already keeps the cookie off cross-site POSTs; this is the second lock.
 */
export function csrfOk(req, env, s, form) {
  if (!fromHere(req, env)) return false;
  return !!s && same(form?.get("csrf") ?? "", s.session.csrf);
}

export async function signOutSession(env, s) {
  await env.DB.prepare("DELETE FROM sessions WHERE id_hash = ?1").bind(s.session.hash).run();
}
export const signedOutCookie = () => clearCookie(SESSION_COOKIE);
