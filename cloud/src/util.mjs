// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Small helpers for the cloud Worker: time, ids, hashing, responses with the security headers every page and answer gets, cookies,
// HTML escaping, limits.
import { b64u, randomBytes, sha256Hex } from "../../server/cloud/proto.mjs";

export { b64u, randomBytes, sha256Hex };

/** Plan limits (decision f). Enforced here; the app and the pages only show them */
export const LIMITS = {
  canvases: 20,
  canvasBytes: 100 * 1024 * 1024,
  accountBytes: 2 * 1024 * 1024 * 1024,
  files: 4000,
  /** Guest comment ciphertext, and how many may wait per canvas */
  commentBytes: 8 * 1024,
  commentsWaiting: 500,
  reportText: 2000,
  reportLink: 600,
  nameLength: 120,
  reasonLength: 500,
};
export const DAY = 24 * 60 * 60 * 1000;
export const KEEP_MS = 30 * DAY;
export const SESSION_MS = 30 * DAY;
export const ADMIN_MS = 8 * 60 * 60 * 1000;
export const LOGIN_MS = 10 * 60 * 1000;
export const CODE_MS = 2 * 60 * 1000;
/** Reports and audit rows are deleted this long after they were made (the privacy policy states it) */
export const RECORD_MS = 365 * DAY;

/** The terms and privacy policy in force (cloud/src/legal.mjs). Raising TERMS_VERSION asks for acceptance again at the next sign-in */
export const TERMS_VERSION = "2026-12-08";
export const LEGAL_EFFECTIVE = "2026-12-08";

/** Unit tests set env.__now to a function; nothing in wrangler.toml can (vars are strings) */
export const now = (env) => (typeof env.__now === "function" ? env.__now() : Date.now());
export const rid = (n = 12) => b64u(randomBytes(n));

/** Content-Security-Policy for every page this Worker renders: own scripts and styles only, no frames, forms back to itself */
export const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const BASE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-site",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
};
export const STRICT = "max-age=63072000; includeSubDomains";

export function headers(extra = {}, env = {}) {
  const h = new Headers({ ...BASE_HEADERS, "Content-Security-Policy": PAGE_CSP, ...extra });
  if (String(env.PUBLIC_URL ?? "").startsWith("https://")) h.set("Strict-Transport-Security", STRICT);
  return h;
}
export const json = (status, body, extra = {}, env) => new Response(JSON.stringify(body), { status, headers: headers({ "Content-Type": "application/json; charset=utf-8", ...extra }, env) });
export const err = (status, error, extra) => json(status, { error }, extra);
export const html = (status, body, extra = {}, env) => new Response(body, { status, headers: headers({ "Content-Type": "text/html; charset=utf-8", ...extra }, env) });
export const redirect = (location, extra = {}, env) => new Response(null, { status: 303, headers: headers({ Location: location, ...extra }, env) });

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function cookies(req) {
  const out = {};
  for (const part of String(req.headers.get("Cookie") ?? "").split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i)] = part.slice(i + 1);
  }
  return out;
}
/** __Host- cookies: Secure, Path=/, no Domain (so only this exact host gets them), HttpOnly, SameSite=Lax */
export const setCookie = (name, value, maxAgeSec) => `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
export const clearCookie = (name) => `${name}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
export const SESSION_COOKIE = "__Host-easel_s";
export const LOGIN_COOKIE = "__Host-easel_l";

/** Constant-time comparison of two hex or ascii strings */
export function same(a, b) {
  a = String(a ?? "");
  b = String(b ?? "");
  if (a.length !== b.length || !a.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Text from people (names, reasons): no control or direction characters, trimmed, capped */
export const cleanText = (s, max) =>
  String(s ?? "")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f‎‏‪-‮⁦-⁩]/g, "")
    .trim()
    .slice(0, max);

export const ID_RE = /^[A-Za-z0-9_-]{16}$/;
export const ACCOUNT_RE = /^ac_[A-Za-z0-9_-]{16}$/;

/** The hashed client address for rate limits (never stored as is) */
export async function clientKey(req, env) {
  const ip = req.headers.get("CF-Connecting-IP") ?? req.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ?? "local";
  return (await sha256Hex(`${env.RATE_SALT ?? "easel"}:${ip}`)).slice(0, 32);
}

/** Fixed-window counter: true while under max in this window */
export async function rateOk(env, key, max, windowSec) {
  const t = now(env);
  const win = Math.floor(t / (windowSec * 1000));
  const k = (await sha256Hex(key)).slice(0, 40);
  const row = await env.DB.prepare("INSERT INTO rate (k, win, n, until) VALUES (?1, ?2, 1, ?3) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN rate.win = excluded.win THEN rate.n + 1 ELSE 1 END, win = excluded.win, until = excluded.until RETURNING n")
    .bind(k, win, (win + 1) * windowSec * 1000)
    .first();
  return (row?.n ?? 1) <= max;
}

/** One audit row. actor: "self" (the account's owner) | "admin:<email>" | "guest" (an anonymous report) | "system" (the hourly job) */
export async function audit(env, { actor, account = null, canvas = null, action, detail = null, reason = null }) {
  await env.DB.prepare("INSERT INTO audit (at, actor, account_id, canvas_id, action, detail, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
    .bind(now(env), actor, account, canvas, action, detail == null ? null : typeof detail === "string" ? detail : JSON.stringify(detail), reason)
    .run();
}

/** Body as JSON, at most `limit` bytes (counted while reading) */
export async function readJson(req, limit = 16 * 1024) {
  const buf = await readCapped(req, limit);
  if (buf == null) return null;
  try {
    const v = JSON.parse(new TextDecoder().decode(buf) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
/** Bytes of a body, null when it is longer than limit */
export async function readCapped(req, limit) {
  if (!req.body) return new Uint8Array(0);
  const len = Number(req.headers.get("Content-Length") ?? NaN);
  if (Number.isFinite(len) && len > limit) return null;
  const reader = req.body.getReader();
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) out.set(p, o), (o += p.length);
  return out;
}
/** application/x-www-form-urlencoded body, capped */
export async function readForm(req, limit = 16 * 1024) {
  const buf = await readCapped(req, limit);
  if (buf == null) return null;
  return new URLSearchParams(new TextDecoder().decode(buf));
}

export const day = (t) => Math.floor(t / DAY);
