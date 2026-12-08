// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Server-rendered pages of cloud.easel.d-t-it.com: the owner's dashboard, the admin pages, the report form and the small system pages.
// Every value from people (names, emails, reasons, report text) goes through esc(). No page shows board content (decision c): names and
// numbers only. Every state-changing form carries the session's CSRF token and is checked with the Origin (auth.mjs csrfOk).
import { adminEmails, adminLeft, csrfOk, fromHere, isAdmin, sessionOf, signOutSession, signedOutCookie } from "./auth.mjs";
import { canvasRow, usage } from "./api.mjs";
import { LOCKUP, WORDMARK } from "./brand.mjs";
import { bytes, pick } from "./i18n.mjs";
import { deleteAccount, deleteCanvas, pauseCanvas, restoreCanvas, setPlan } from "./lifecycle.mjs";
import { legalBody } from "./legal.mjs";
import { mail } from "./mail.mjs";
import { parseCloudFragment } from "../../server/cloud/proto.mjs";
import { ACCOUNT_RE, ID_RE, LEGAL_EFFECTIVE, LIMITS, audit, cleanText, clientKey, day, err, esc, html, now, rateOk, readForm, redirect, rid } from "./util.mjs";

const contact = (env) => env.CONTACT ?? "hello@d-t-it.com";
const host = (env) => {
  try {
    return new URL(env.PUBLIC_URL).host;
  } catch {
    return "cloud.easel.d-t-it.com";
  }
};

function layout(env, t, { title, body, top = "", main = true, one = false, scripts = [] }) {
  return `<!doctype html><html lang="${t.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="same-origin"><meta name="robots" content="noindex"><title>${esc(title)}</title><link rel="icon" href="/static/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/static/cloud.css"></head><body>${top}${main ? `<main class="${one ? "one" : ""}">${body}</main>` : body}${
    main ? footer(env, t) : ""
  }${scripts.map((s) => `<script src="/static/${s}"></script>`).join("")}</body></html>`;
}
const footer = (env, t) =>
  `<footer class="site-foot"><nav><a href="/privacy">${esc(t.privacy)}</a><a href="/terms">${esc(t.terms)}</a><a href="mailto:${esc(contact(env))}">${esc(t.reportContact(contact(env)))}</a></nav><span>${esc(host(env))} · ${esc(t.operated)}</span></footer>`;

function topbar(t, { product, tabs, current, email, badge = "", admin = false }) {
  return `<header class="top"><a class="brand" href="${admin ? "/admin" : "/dashboard"}" aria-label="Easel">${LOCKUP}<span class="sep" aria-hidden="true"></span><span class="prod">${esc(product)}</span></a><nav class="tabs">${tabs
    .map(([href, label]) => `<a href="${href}"${href === current ? ' aria-current="page"' : ""}>${esc(label)}</a>`)
    .join("")}</nav><div class="who">${badge}<span class="mail">${esc(email)}</span><span class="av${admin ? " admin" : ""}" aria-hidden="true">${esc((email[0] ?? "?").toUpperCase())}</span></div></header>`;
}

/** A centred message page (sign-in, failures, thanks, guest-facing system pages) */
export function message(env, t, { title, body, action = "", after = "", status = 200 }) {
  return html(status, layout(env, t, { title: `${title} — Easel`, main: false, body: `<div class="center"><div class="msg">${WORDMARK}<h1>${esc(title)}</h1><p>${esc(body)}</p>${action}${after}</div></div>` }), {}, env);
}

/** The line every sign-in entry shows before Google: signing in accepts the terms and acknowledges the privacy policy */
export const consentLine = (t) => `<p class="consent">${esc(t.consent[0])}<a href="/terms">${esc(t.consent[1])}</a>${esc(t.consent[2])}<a href="/privacy">${esc(t.consent[3])}</a>${esc(t.consent[4])}</p>`;

const csrfField = (s) => `<input type="hidden" name="csrf" value="${esc(s.session.csrf)}">`;
const postForm = (action, s, inner, { confirm = null, cls = "inline", id = "" } = {}) => `<form class="${cls}" method="post" action="${action}"${id ? ` id="${id}"` : ""}${confirm ? ` data-confirm="${esc(confirm)}"` : ""}>${csrfField(s)}${inner}</form>`;
const when = (t, env, at) => (at ? (t.ago(now(env) - at) ?? t.date(at)) : "—");

// ------------------------------------------------------------------ dashboard

export async function dashboard(req, env, url) {
  const t = pick(req);
  const s = await sessionOf(req, env);
  if (!s) return signInPage(env, t, "dashboard");
  const parts = url.pathname.split("/").filter(Boolean);
  if (req.method === "POST") return dashboardPost(req, env, t, s, parts.slice(1));
  if (parts[1] === "delete") return deletePage(env, t, s);
  if (parts.length > 1) return message(env, t, { title: t.notFound, body: "", status: 404 });
  const a = s.account;
  const { results } = await env.DB.prepare("SELECT * FROM canvases WHERE account_id = ?1 ORDER BY status = 'down', COALESCE(updated_at, created_at) DESC").bind(a.id).all();
  const rows = await Promise.all(results.map((c) => canvasRow(env, c)));
  const use = await usage(env, a.id);
  const open = rows.filter((r) => r.status === "open").length;
  const status = (r) =>
    r.status === "open"
      ? r.uploaded
        ? `<span class="tag open">${esc(t.open)}</span>`
        : `<span class="tag free">${esc(t.notUploaded)}</span>`
      : `<span class="tag down">${esc(r.downBy === "admin" ? t.downAdmin(t.date(r.deleteAt)) : r.downBy === "plan" ? t.downPlan(t.date(r.deleteAt)) : t.downOwner(t.date(r.deleteAt)))}</span>`;
  const acts = (r) =>
    r.status === "open"
      ? `<button type="button" class="copy" data-copy="${esc(r.id)}" data-done="${esc(t.copied)}" hidden><span>${esc(t.copyLink)}</span></button>${postForm(`/dashboard/canvases/${r.id}/takedown`, s, `<button class="link" type="submit">${esc(t.takeDown)}</button>`)}`
      : `${r.downBy === "owner" && a.plan === "cloud" ? postForm(`/dashboard/canvases/${r.id}/restore`, s, `<button type="submit">${esc(t.restore)}</button>`) : ""}${postForm(`/dashboard/canvases/${r.id}/delete`, s, `<button class="link" type="submit">${esc(t.deleteNow)}</button>`, { confirm: t.confirmDelete })}`;
  const table = rows.length
    ? `<div class="card"><table><thead><tr><th>${esc(t.thCanvas)}</th><th>${esc(t.thUploaded)}</th><th class="num">${esc(t.thViews)}</th><th class="num">${esc(t.thNew)}</th><th>${esc(t.thStatus)}</th><th></th></tr></thead><tbody>${rows
        .map(
          (r) =>
            `<tr><td><div class="name">${esc(r.name)}</div><div class="meta">${esc(t.boardsSize(r.boards, bytes(r.bytes)))}</div></td><td>${esc(when(t, env, r.updatedAt))}</td><td class="num">${r.status === "open" ? r.views7 : "—"}</td><td class="num">${r.status === "open" ? (r.comments ? `<b>${r.comments}</b>` : 0) : "—"}</td><td>${status(r)}</td><td><div class="acts">${acts(r)}</div></td></tr>`,
        )
        .join("")}</tbody></table></div><p class="foot-note">${esc(t.commentsNote)}</p>`
    : `<div class="card empty">${esc(t.noCanvases)}</div>`;
  const planText =
    a.plan === "cloud"
      ? a.plan_until
        ? t.planCloudUntil(esc(t.dateY(a.plan_until)))
        : esc(t.planCloudOpen)
      : esc(t.planFree);
  const pct = (x, y) => Math.min(100, Math.round((x / y) * 100));
  const planCard = `<section class="card pad" aria-labelledby="plan-h"><div class="row"><h2 id="plan-h">${esc(t.plan)}</h2><span class="tag ${a.plan === "cloud" ? "cloud" : "free"}">${esc(a.plan === "cloud" ? t.cloud : t.free)}</span></div><p>${planText}</p>${
    a.plan === "cloud"
      ? `<div class="kv"><span>${esc(t.canvasesUse)}</span><span>${use.canvases} / ${LIMITS.canvases}</span></div><progress class="bar" max="100" value="${pct(use.canvases, LIMITS.canvases)}" aria-label="${esc(t.canvasesUse)}"></progress><div class="kv"><span>${esc(t.storageUse)}</span><span>${esc(bytes(use.bytes))} / 2GB</span></div><progress class="bar" max="100" value="${Math.max(use.bytes ? 1 : 0, pct(use.bytes, LIMITS.accountBytes))}" aria-label="${esc(t.storageUse)}"></progress><p class="hint">${esc(t.noPayment(contact(env)))}</p>`
      : a.requested_at
        ? `<p class="lock">${esc(t.requested(t.date(a.requested_at)))}</p>`
        : postForm("/dashboard/request", s, `<button class="primary wide" type="submit">${esc(t.requestCloud)}</button>`, { cls: "" })
  }</section>`;
  const accountCard = `<section class="card pad" id="account" aria-labelledby="acc-h"><h2 id="acc-h">${esc(t.account)}</h2><div class="kv"><span>${esc(t.googleAccount)}</span><span>${esc(a.email)}</span></div><div class="kv"><span>${esc(t.joined)}</span><span>${esc(t.dateY(a.created_at))}</span></div>${postForm(
    "/dashboard/digest",
    s,
    `<input type="hidden" name="digest" value="${a.digest ? "0" : "1"}"><div class="sw"><button class="switch" type="submit" role="switch" aria-checked="${a.digest ? "true" : "false"}" aria-label="${esc(t.digest)}"></button><span>${esc(t.digest)}</span></div>`,
    { cls: "" },
  )}<div class="row mt12">${postForm("/dashboard/signout", s, `<button type="submit">${esc(t.signOut)}</button>`)}<a class="danger" href="/dashboard/delete">${esc(t.deleteAccount)}</a></div></section>`;
  const body = `<div><h1>${esc(t.myCanvases)} <small>${esc(t.openDown(open, rows.length - open))}</small></h1><p class="note"><span class="dot" aria-hidden="true"></span><span id="lock-note" data-unlocked="${esc(t.unlockedNote)}">${esc(t.lockNote)}</span></p>${table}</div><aside class="stack">${planCard}${accountCard}</aside>`;
  const top = topbar(t, { product: t.cloud, tabs: [["/dashboard", t.myCanvases], ["/dashboard#account", t.account]], current: "/dashboard", email: a.email });
  return html(200, layout(env, t, { title: `${t.myCanvases} — Easel Cloud`, top, body, scripts: ["dash.js"] }), {}, env);
}

function deletePage(env, t, s) {
  return (async () => {
    const a = s.account;
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM canvases WHERE account_id = ?1").bind(a.id).first();
    const m = await env.DB.prepare("SELECT COUNT(*) AS n FROM comments m JOIN canvases c ON c.id = m.canvas_id WHERE c.account_id = ?1").bind(a.id).first();
    const body = `<div class="center"><div class="msg card pad w480"><h1>${esc(t.delTitle)}</h1><p>${esc(t.delBody(n.n, m.n))}</p><p class="hint">${esc(t.delAudit)}</p>${postForm(
      "/dashboard/account/delete",
      s,
      `<label class="field" for="del-email">${esc(t.delConfirm)}</label><input type="email" id="del-email" name="email" autocomplete="off" placeholder="${esc(a.email)}" data-match="${esc(a.email.toLowerCase())}" data-for="del-go" required><div class="acts mt16"><a class="btn" href="/dashboard">${esc(t.cancel)}</a><button id="del-go" class="primary danger-fill" type="submit">${esc(t.delButton)}</button></div>`,
      { cls: "" },
    )}</div></div>`;
    return html(200, layout(env, t, { title: `${t.delTitle} — Easel Cloud`, main: false, body, scripts: ["dash.js"] }), {}, env);
  })();
}

async function dashboardPost(req, env, t, s, parts) {
  const form = await readForm(req);
  if (!form || !csrfOk(req, env, s, form)) return message(env, t, { title: t.forbidden, body: "", status: 403 });
  const a = s.account;
  if (parts[0] === "signout") {
    await signOutSession(env, s);
    return redirect("/dashboard", { "Set-Cookie": signedOutCookie() }, env);
  }
  if (parts[0] === "request") {
    if (a.plan !== "cloud" && !a.requested_at) {
      await env.DB.prepare("UPDATE accounts SET requested_at = ?1 WHERE id = ?2").bind(now(env), a.id).run();
      await audit(env, { actor: "self", account: a.id, action: "request-cloud" });
    }
    return redirect("/dashboard", {}, env);
  }
  if (parts[0] === "digest") {
    await env.DB.prepare("UPDATE accounts SET digest = ?1 WHERE id = ?2").bind(form.get("digest") === "1" ? 1 : 0, a.id).run();
    return redirect("/dashboard#account", {}, env);
  }
  if (parts[0] === "account" && parts[1] === "delete") {
    if (String(form.get("email") ?? "").trim().toLowerCase() !== a.email.toLowerCase()) return redirect("/dashboard/delete", {}, env);
    await deleteAccount(env, a, { actor: "self" });
    return new Response(layout(env, t, { title: t.deleted, main: false, body: `<div class="center"><div class="msg">${WORDMARK}<h1>${esc(t.deleted)}</h1><p>${esc(t.deletedBody)}</p></div></div>` }), { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Set-Cookie": signedOutCookie(), "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self'; frame-ancestors 'none'" } });
  }
  if (parts[0] === "canvases" && ID_RE.test(parts[1] ?? "")) {
    const c = await env.DB.prepare("SELECT * FROM canvases WHERE id = ?1 AND account_id = ?2").bind(parts[1], a.id).first();
    if (!c) return message(env, t, { title: t.notFound, body: "", status: 404 });
    if (parts[2] === "takedown" && c.status === "open") await pauseCanvas(env, c, { by: "owner", actor: "self" });
    else if (parts[2] === "restore" && c.status === "down" && c.down_by === "owner" && a.plan === "cloud") {
      const use = await usage(env, a.id, c.id);
      if (use.canvases < LIMITS.canvases && use.bytes + c.bytes <= LIMITS.accountBytes) await restoreCanvas(env, c, { actor: "self" });
    } else if (parts[2] === "delete") await deleteCanvas(env, c, { actor: "self", why: "delete-now" });
    return redirect("/dashboard", {}, env);
  }
  return message(env, t, { title: t.notFound, body: "", status: 404 });
}

function signInPage(env, t, next) {
  return message(env, t, { title: t.signInTitle, body: t.signInBody, action: `<a class="btn primary" href="/auth/google?next=${next}">${esc(t.signInGoogle)}</a>`, after: consentLine(t) });
}

// ------------------------------------------------------------------ admin

export async function admin(req, env, url) {
  const t = pick(req);
  const s = await sessionOf(req, env);
  // Not signed in, or the admin session is older than 8 hours: a fresh Google sign-in. Signed in but not on the list: refused
  if (!s || (!isAdmin(env, s) && adminEmails(env).has(String(s.account.email).toLowerCase()))) {
    if (req.method !== "GET") return message(env, t, { title: t.forbidden, body: "", status: 403 });
    return redirect("/auth/google?next=admin", {}, env);
  }
  if (!isAdmin(env, s)) return message(env, t, { title: t.notAdmin, body: t.notAdminBody, status: 403 });
  const parts = url.pathname.split("/").filter(Boolean).slice(1);
  const actor = `admin:${s.account.email}`;
  if (req.method === "POST") {
    const form = await readForm(req, 8 * 1024);
    if (!form || !csrfOk(req, env, s, form)) return message(env, t, { title: t.forbidden, body: "", status: 403 });
    const reason = cleanText(form.get("reason"), LIMITS.reasonLength);
    if (!reason) return message(env, t, { title: t.needReason, body: "", status: 400 });
    // /admin/accounts/:id/plan
    if (parts[0] === "accounts" && ACCOUNT_RE.test(parts[1] ?? "") && parts[2] === "plan") {
      const a = await env.DB.prepare("SELECT * FROM accounts WHERE id = ?1").bind(parts[1]).first();
      if (!a) return message(env, t, { title: t.notFound, body: "", status: 404 });
      const plan = form.get("plan") === "cloud" ? "cloud" : "free";
      const u = String(form.get("until") ?? "");
      let until = null;
      if (plan === "cloud" && u) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(u)) return message(env, t, { title: t.forbidden, body: "", status: 400 });
        until = Date.parse(`${u}T23:59:59+09:00`);
        if (!Number.isFinite(until) || until <= now(env)) return message(env, t, { title: t.forbidden, body: "", status: 400 });
      }
      await setPlan(env, a, { plan, until, actor, reason });
      return redirect(`/admin?a=${a.id}`, {}, env);
    }
    if (parts[0] === "canvases" && ID_RE.test(parts[1] ?? "")) {
      const c = await env.DB.prepare("SELECT c.*, a.email FROM canvases c JOIN accounts a ON a.id = c.account_id WHERE c.id = ?1").bind(parts[1]).first();
      if (!c) return message(env, t, { title: t.notFound, body: "", status: 404 });
      if (parts[2] === "takedown") {
        const kind = ["phishing", "illegal", "copyright", "other"].includes(form.get("kind")) ? form.get("kind") : "other";
        if (c.status === "open" || c.down_by !== "admin") {
          const r = await pauseCanvas(env, c, { by: "admin", kind, actor, reason });
          await env.DB.prepare("UPDATE reports SET status = 'actioned' WHERE canvas_id = ?1 AND status = 'new'").bind(c.id).run();
          await mail(env, c.email, { kind: "takedown", name: c.name, reason: kind, at: now(env), deleteAt: r.deleteAt });
        }
      } else if (parts[2] === "restore" && c.status === "down") {
        const owner = await env.DB.prepare("SELECT plan FROM accounts WHERE id = ?1").bind(c.account_id).first();
        // An admin restore of a canvas whose owner is no longer on Cloud leaves it paused by the plan (it comes back if the plan does)
        if (owner?.plan === "cloud") await restoreCanvas(env, c, { actor, reason });
        else {
          await env.DB.prepare("UPDATE canvases SET down_by = 'plan', down_kind = NULL WHERE id = ?1").bind(c.id).run();
          await audit(env, { actor, account: c.account_id, canvas: c.id, action: "restore", detail: "paused by plan", reason });
        }
        await mail(env, c.email, { kind: "restore", name: c.name });
      } else if (parts[2] === "close-reports") {
        await env.DB.prepare("UPDATE reports SET status = 'closed' WHERE canvas_id = ?1 AND status = 'new'").bind(c.id).run();
        await audit(env, { actor, account: c.account_id, canvas: c.id, action: "report-closed", reason });
      }
      return redirect(`/admin/canvases?c=${c.id}`, {}, env);
    }
    if (parts[0] === "reports" && ID_RE.test(parts[1] ?? "") && parts[2] === "open") {
      const r = await env.DB.prepare("SELECT * FROM reports WHERE id = ?1").bind(parts[1]).first();
      if (!r?.link) return message(env, t, { title: t.notFound, body: "", status: 404 });
      await audit(env, { actor, canvas: r.canvas_id, action: "open-report-link", detail: r.id, reason });
      return redirect(r.link, {}, env);
    }
    return message(env, t, { title: t.notFound, body: "", status: 404 });
  }
  const badge = `<span class="badge">${esc(t.sessionLeft(Math.max(1, Math.ceil(adminLeft(env, s) / 3600e3))))}</span>`;
  const tabs = [
    ["/admin", t.accounts],
    ["/admin/canvases", t.canvases],
    ["/admin/audit", t.audit],
  ];
  const top = (cur) => topbar(t, { product: t.adminTitle, tabs, current: cur, email: s.account.email, badge, admin: true });
  if (!parts.length || parts[0] === "accounts") return adminAccounts(env, t, s, url, top("/admin"));
  if (parts[0] === "canvases") return adminCanvases(env, t, s, url, top("/admin/canvases"));
  if (parts[0] === "audit") return adminAudit(env, t, url, top("/admin/audit"));
  return message(env, t, { title: t.notFound, body: "", status: 404 });
}

const planTag = (t, a, env) =>
  a.plan === "cloud"
    ? `<span class="tag cloud">${esc(a.plan_until ? t.cloudUntil(t.date(a.plan_until)) : t.cloud)}</span>`
    : a.requested_at
      ? `<span class="tag req">${esc(t.requestedTag(t.date(a.requested_at)))}</span>`
      : `<span class="tag free">${esc(a.plan_changed_at ? t.freeLowered(t.date(a.plan_changed_at)) : t.free)}</span>`;

async function auditList(env, t, where, arg) {
  const { results } = await env.DB.prepare(`SELECT * FROM audit WHERE ${where} ORDER BY seq DESC LIMIT 30`).bind(arg).all();
  return `<ul class="log">${results.map((r) => `<li><span class="meta">${esc(t.dateTime(r.at))}</span><span>${esc(actorName(t, r.actor))} · ${esc(actionText(t, r))}${r.reason ? `<br><span class="meta">${esc(r.reason)}</span>` : ""}</span></li>`).join("")}</ul>`;
}
/** Who did it: the account's owner, an admin (named by email, never "me"), an anonymous guest, or the scheduled job */
const actorName = (t, a) => (a === "self" ? t.self : a === "guest" ? t.guest : a === "system" ? t.system : a.startsWith("admin:") ? t.adminActor(a.slice(6)) : a);
function actionText(t, r) {
  const base = t.actions[r.action] ?? r.action;
  if (r.action === "plan" && r.detail) {
    try {
      const d = JSON.parse(r.detail);
      const name = (p) => (p === "cloud" ? t.cloud : t.free);
      return `${name(d.from)} → ${name(d.to)}${d.until ? ` (${t.date(d.until)})` : ""}`;
    } catch {
      return base;
    }
  }
  if ((r.action === "takedown" || r.action === "pause-plan") && r.detail && t.kinds[r.detail]) return `${base} · ${t.kinds[r.detail]}`;
  return base;
}

async function adminAccounts(env, t, s, url, top) {
  const q = cleanText(url.searchParams.get("q"), 120).toLowerCase();
  const f = url.searchParams.get("f") ?? "all";
  const counts = await env.DB.prepare("SELECT COUNT(*) AS all_n, SUM(CASE WHEN requested_at IS NOT NULL AND plan = 'free' THEN 1 ELSE 0 END) AS req, SUM(CASE WHEN plan = 'cloud' THEN 1 ELSE 0 END) AS cloud, SUM(CASE WHEN plan = 'free' THEN 1 ELSE 0 END) AS free FROM accounts").first();
  const cond = f === "req" ? "a.requested_at IS NOT NULL AND a.plan = 'free'" : f === "cloud" ? "a.plan = 'cloud'" : f === "free" ? "a.plan = 'free'" : "1 = 1";
  const { results } = await env.DB.prepare(
    `SELECT a.*, (SELECT COUNT(*) FROM canvases c WHERE c.account_id = a.id AND c.status = 'open') AS open_n, (SELECT COUNT(*) FROM canvases c WHERE c.account_id = a.id AND c.status = 'down') AS down_n, (SELECT COALESCE(SUM(bytes), 0) FROM canvases c WHERE c.account_id = a.id) AS bytes FROM accounts a WHERE ${cond} AND (?1 = '' OR instr(a.email, ?1) > 0) ORDER BY (a.requested_at IS NOT NULL AND a.plan = 'free') DESC, a.requested_at DESC, a.seen_at DESC LIMIT 200`,
  )
    .bind(q)
    .all();
  const sel = ACCOUNT_RE.test(url.searchParams.get("a") ?? "") ? await env.DB.prepare("SELECT * FROM accounts WHERE id = ?1").bind(url.searchParams.get("a")).first() : null;
  const link = (ff) => `/admin?f=${ff}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const table = `<div class="card"><table><thead><tr><th>${esc(t.thAccount)}</th><th>${esc(t.thPlan)}</th><th class="num">${esc(t.thCanvases)}</th><th class="num">${esc(t.thStorage)}</th><th>${esc(t.thJoined)}</th><th>${esc(t.thSeen)}</th></tr></thead><tbody>${results
    .map(
      (a) =>
        `<tr class="click${sel?.id === a.id ? " sel" : ""}"><td><a class="rowlink" href="/admin?f=${esc(f)}${q ? `&q=${esc(encodeURIComponent(q))}` : ""}&a=${esc(a.id)}">${esc(a.email)}</a></td><td>${planTag(t, a, env)}</td><td class="num">${a.plan === "cloud" ? `${a.open_n} / ${LIMITS.canvases}` : a.down_n ? esc(t.paused(a.down_n)) : a.open_n}</td><td class="num">${esc(bytes(a.bytes))}</td><td>${esc(t.date(a.created_at))}</td><td>${esc(when(t, env, a.seen_at))}</td></tr>`,
    )
    .join("")}</tbody></table></div><p class="foot-note">${esc(t.accountsNote)}</p>`;
  const filters = `<nav class="filters">${[
    ["all", t.all, counts.all_n],
    ["req", t.requestedF, counts.req ?? 0],
    ["cloud", t.cloud, counts.cloud ?? 0],
    ["free", t.free, counts.free ?? 0],
  ]
    .map(([k, label, n]) => `<a href="${link(k)}"${f === k ? ' aria-current="true"' : ""}>${esc(label)} ${k === "req" && n ? `<b>${n}</b>` : n}</a>`)
    .join("")}</nav>`;
  let panel = "";
  if (sel) {
    const until = sel.plan_until ? new Date(sel.plan_until).toISOString().slice(0, 10) : "";
    const target = sel.plan === "cloud" ? "free" : "cloud";
    panel = `<aside class="card panel"><section><h3>${esc(sel.email)} ${planTag(t, sel, env)}</h3><p class="meta m8">${esc(t.accountHead(t.date(sel.created_at), sel.requested_at && sel.plan === "free" ? t.dateTime(sel.requested_at) : null))}</p></section><section><h2>${esc(t.changePlan)}</h2>${postForm(
      `/admin/accounts/${sel.id}/plan`,
      s,
      `<div class="seg" role="radiogroup">${["free", "cloud"].map((p) => `<label><input type="radio" name="plan" value="${p}"${p === target ? " checked" : ""}><span>${esc(p === "cloud" ? t.cloud : t.free)}</span></label>`).join("")}</div><div class="grid2"><div><label class="field" for="until">${esc(t.endsOn)}</label><input type="date" id="until" name="until" value="${esc(until)}"></div><div><span class="field">${esc(t.quick)}</span><div class="seg"><button type="button" data-days="30" data-for="until">${esc(t.d30)}</button><button type="button" data-days="90" data-for="until">${esc(t.d90)}</button><button type="button" data-days="none" data-for="until">${esc(t.noEnd)}</button></div></div></div><label class="field" for="reason">${esc(t.reason)}</label><textarea id="reason" name="reason" maxlength="${LIMITS.reasonLength}" required></textarea><div class="row start mt12"><button class="primary" type="submit" data-cloud="${esc(t.toCloud)}" data-free="${esc(t.toFree)}">${esc(target === "cloud" ? t.toCloud : t.toFree)}</button><span class="hint">${esc(t.mailAndLog)}</span></div>`,
      { cls: "", id: "plan-form" },
    ).replace("<form ", "<form data-plan ")}</section><section><h2>${esc(t.accountLog)}</h2>${await auditList(env, t, "account_id = ?1", sel.id)}<p class="small">${esc(t.logImmutable)}</p></section></aside>`;
  }
  const body = `<div><div class="row start g16"><h1>${esc(t.accounts)}</h1><form class="search" method="get" action="/admin"><input type="hidden" name="f" value="${esc(f)}"><input type="search" name="q" value="${esc(q)}" placeholder="${esc(t.findEmail)}" aria-label="${esc(t.findEmail)}"></form></div>${filters}${table}</div>${panel || "<div></div>"}`;
  return html(200, layout(env, t, { title: `${t.accounts} — ${t.adminTitle}`, top, body: body + `<p class="small span-all">${esc(t.adminFoot)}</p>`, one: !panel, scripts: ["admin.js"] }), {}, env);
}

async function adminCanvases(env, t, s, url, top) {
  const q = cleanText(url.searchParams.get("q"), 120).replace(/^cv_/, "");
  const f = url.searchParams.get("f") ?? "reports";
  const counts = await env.DB.prepare("SELECT (SELECT COUNT(DISTINCT canvas_id) FROM reports WHERE status = 'new') AS rep, (SELECT COUNT(*) FROM canvases) AS all_n, (SELECT COUNT(*) FROM canvases WHERE status = 'down' AND down_by = 'admin') AS down").first();
  const cond = f === "all" ? "1 = 1" : f === "down" ? "c.status = 'down' AND c.down_by = 'admin'" : "EXISTS (SELECT 1 FROM reports r WHERE r.canvas_id = c.id)";
  const { results } = await env.DB.prepare(
    `SELECT c.*, a.email, (SELECT COUNT(*) FROM reports r WHERE r.canvas_id = c.id AND r.status = 'new') AS rep_new, (SELECT COUNT(*) FROM reports r WHERE r.canvas_id = c.id) AS rep_all, (SELECT kind FROM reports r WHERE r.canvas_id = c.id ORDER BY created_at DESC LIMIT 1) AS rep_kind, (SELECT COUNT(*) FROM reports r WHERE r.canvas_id = c.id AND r.link IS NOT NULL) AS rep_link, (SELECT COALESCE(SUM(n), 0) FROM views v WHERE v.canvas_id = c.id AND v.day > ?2) AS views7 FROM canvases c JOIN accounts a ON a.id = c.account_id WHERE ${cond} AND (?1 = '' OR instr(c.id, ?1) > 0 OR instr(a.email, lower(?1)) > 0) ORDER BY rep_new DESC, c.updated_at DESC LIMIT 200`,
  )
    .bind(q, day(now(env)) - 7)
    .all();
  const selId = url.searchParams.get("c") ?? "";
  const sel = ID_RE.test(selId) ? await env.DB.prepare("SELECT c.*, a.email, a.plan, a.created_at AS joined FROM canvases c JOIN accounts a ON a.id = c.account_id WHERE c.id = ?1").bind(selId).first() : null;
  const state = (c) =>
    c.status === "down"
      ? `<span class="tag down">${esc(c.down_by === "admin" ? t.removedUntil(t.date(c.delete_at)) : c.down_by === "plan" ? t.downPlan(t.date(c.delete_at)) : t.downOwner(t.date(c.delete_at)))}</span>`
      : c.rep_new
        ? `<span class="tag new">${esc(t.newReport)}</span>`
        : c.rep_all
          ? `<span class="tag closed">${esc(t.closedReport)}</span>`
          : `<span class="tag open">${esc(t.open)}</span>`;
  const table = `<div class="card"><table><thead><tr><th>${esc(t.thCanvasOwner)}</th><th>${esc(t.thReason)}</th><th class="num">${esc(t.thReports)}</th><th class="num">${esc(t.thSize)}</th><th>${esc(t.thUploaded)}</th><th class="num">${esc(t.thViews)}</th><th>${esc(t.thLink)}</th><th>${esc(t.thStatus)}</th></tr></thead><tbody>${results
    .map(
      (c) =>
        `<tr class="click${sel?.id === c.id ? " sel" : ""}"><td><a class="rowlink" href="/admin/canvases?f=${esc(f)}&c=${esc(c.id)}"><span class="mono">cv_${esc(c.id)}</span><br><span class="meta">${esc(c.email)} · ${esc(c.name)}</span></a></td><td>${c.rep_kind ? esc(t.kinds[c.rep_kind]) : "—"}</td><td class="num">${c.rep_all || "—"}</td><td class="num">${esc(bytes(c.bytes))}</td><td>${esc(c.updated_at ? t.date(c.updated_at) : "—")}</td><td class="num">${c.views7}</td><td>${c.rep_all ? esc(c.rep_link ? t.yes : t.no) : "—"}</td><td>${state(c)}</td></tr>`,
    )
    .join("")}</tbody></table>${results.length ? "" : `<p class="empty">${esc(t.noReports)}</p>`}</div><p class="foot-note">${esc(t.canvasesNote)}</p>`;
  const filters = `<nav class="filters">${[
    ["reports", t.reportsF, counts.rep],
    ["all", t.allCanvases, counts.all_n],
    ["down", t.downF, counts.down],
  ]
    .map(([k, label, n]) => `<a href="/admin/canvases?f=${k}"${f === k ? ' aria-current="true"' : ""}>${esc(label)} ${k === "reports" && n ? `<b>${n}</b>` : n}</a>`)
    .join("")}</nav>`;
  let panel = "";
  if (sel) {
    const { results: reps } = await env.DB.prepare("SELECT * FROM reports WHERE canvas_id = ?1 ORDER BY created_at DESC LIMIT 20").bind(sel.id).all();
    const views7 = (await env.DB.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM views WHERE canvas_id = ?1 AND day > ?2").bind(sel.id, day(now(env)) - 7).first()).n;
    const newN = reps.filter((r) => r.status === "new").length;
    const repHtml = reps.length
      ? reps
          .map(
            (r) =>
              `<div class="report"><b>${esc(t.kinds[r.kind])}</b> <span class="meta">${esc(t.dateTime(r.created_at))} · ${esc(t.thLink)} ${esc(r.link ? t.yes : t.no)}${r.status !== "new" ? ` · ${esc(t.closedReport)}` : ""}</span><p>${esc(r.text)}</p>${
                r.link ? postForm(`/admin/reports/${r.id}/open`, s, `<div class="grid2 mt8"><input type="text" name="reason" maxlength="${LIMITS.reasonLength}" placeholder="${esc(t.reason)}" aria-label="${esc(t.reason)}" required><button type="submit">${esc(t.openReportLink)}</button></div>`, { cls: "" }) : ""
              }</div>`,
          )
          .join("") + `<p class="small">${esc(t.openLinkNote)}</p>`
      : `<p class="hint">${esc(t.noReports)}</p>`;
    const action =
      sel.status === "down" && sel.down_by === "admin"
        ? `<section><h2>${esc(t.restoreH)}</h2>${postForm(`/admin/canvases/${sel.id}/restore`, s, `<label class="field" for="reason">${esc(t.reason)}</label><textarea id="reason" name="reason" maxlength="${LIMITS.reasonLength}" required></textarea><div class="row start mt12"><button class="primary" type="submit">${esc(t.restoreH)}</button><span class="hint">${esc(t.restoreNote)}</span></div>`, { cls: "" })}</section>`
        : `<section><h2>${esc(t.takedownH)}</h2>${postForm(
            `/admin/canvases/${sel.id}/takedown`,
            s,
            `<div class="seg">${Object.entries(t.kinds)
              .map(([k, v], i) => `<label><input type="radio" name="kind" value="${k}"${i === 0 ? " checked" : ""}><span>${esc(v)}</span></label>`)
              .join("")}</div><label class="field" for="reason">${esc(t.reason)}</label><textarea id="reason" name="reason" maxlength="${LIMITS.reasonLength}" required></textarea><div class="acts start mt12"><button class="primary" type="submit">${esc(t.takedownH)}</button><button type="submit" formaction="/admin/canvases/${sel.id}/close-reports">${esc(t.closeReports)}</button></div><p class="hint">${esc(t.takedownNote)}</p>`,
            { cls: "" },
          )}</section>`;
    panel = `<aside class="card panel"><section><h3><span class="mono">cv_${esc(sel.id)}</span> ${newN ? `<span class="tag new">${esc(t.newReport)} ${newN}</span>` : sel.status === "down" ? `<span class="tag down">${esc(t.downF)}</span>` : ""}</h3><p class="meta m6">${esc(sel.name)}</p><p class="meta m2">${esc(sel.email)} · ${esc(sel.plan === "cloud" ? t.cloud : t.free)} · ${esc(t.date(sel.joined))} ${esc(t.thJoined)}</p></section><section><div class="stats"><div><span class="meta">${esc(t.thSize)}</span><b>${esc(bytes(sel.bytes))}</b></div><div><span class="meta">${esc(t.files)}</span><b>${sel.files}</b></div><div><span class="meta">${esc(t.thUploaded)}</span><b>${esc(sel.updated_at ? t.date(sel.updated_at) : "—")}</b></div><div><span class="meta">${esc(t.views7)}</span><b>${views7}</b></div></div></section><section><h2>${esc(t.reports)}</h2>${repHtml}</section>${action}<section><h2>${esc(t.accountLog)}</h2>${await auditList(env, t, "canvas_id = ?1", sel.id)}</section></aside>`;
  }
  const body = `<div><div class="row start g16"><h1>${esc(t.canvases)}</h1><form class="search" method="get" action="/admin/canvases"><input type="hidden" name="f" value="${esc(f)}"><input type="search" name="q" value="${esc(q)}" placeholder="${esc(t.findCanvas)}" aria-label="${esc(t.findCanvas)}"></form></div>${filters}${table}</div>${panel || "<div></div>"}`;
  return html(200, layout(env, t, { title: `${t.canvases} — ${t.adminTitle}`, top, body: body + `<p class="small span-all">${esc(t.adminFoot)}</p>`, one: !panel, scripts: ["admin.js"] }), {}, env);
}

async function adminAudit(env, t, url, top) {
  const before = Number(url.searchParams.get("before")) || Number.MAX_SAFE_INTEGER;
  const { results } = await env.DB.prepare("SELECT l.*, a.email FROM audit l LEFT JOIN accounts a ON a.id = l.account_id WHERE l.seq < ?1 ORDER BY l.seq DESC LIMIT 100").bind(before).all();
  const rows = results
    .map(
      (r) =>
        `<tr><td class="meta">${esc(t.dateTime(r.at))}</td><td>${esc(actorName(t, r.actor))}</td><td>${r.account_id ? (r.email ? esc(r.email) : `<span class="mono">${esc(r.account_id)}</span>`) : "—"}${r.canvas_id ? `<br><span class="mono meta">cv_${esc(r.canvas_id)}</span>` : ""}</td><td>${esc(actionText(t, r))}</td><td>${esc(r.reason ?? "")}</td></tr>`,
    )
    .join("");
  const last = results.at(-1);
  const body = `<h1>${esc(t.auditH)} <small>${esc(t.auditNote)}</small></h1><div class="card mt16"><table><thead><tr><th>${esc(t.thAt)}</th><th>${esc(t.thActor)}</th><th>${esc(t.thAccount)}</th><th>${esc(t.thWhat)}</th><th>${esc(t.thWhy)}</th></tr></thead><tbody>${rows}</tbody></table></div>${results.length === 100 ? `<p><a class="btn" href="/admin/audit?before=${last.seq}">${esc(t.older)}</a></p>` : ""}`;
  return html(200, layout(env, t, { title: `${t.auditH} — ${t.adminTitle}`, top, body, one: true }), {}, env);
}

// ------------------------------------------------------------------ report, system pages

/** A pasted link must be a cloud link on the link page (it then opens the canvas for the admin); returns { link, id } or null */
function reportLink(env, raw) {
  const s = String(raw ?? "").trim();
  if (!s) return { link: null, id: null };
  const base = String(env.GUEST_URL ?? "https://easel.d-t-it.com/live/");
  if (s.length > LIMITS.reportLink || !s.startsWith(base)) return null;
  const hash = s.slice(base.length);
  const f = parseCloudFragment(hash);
  return f ? { link: s, id: f.id } : null;
}

export async function report(req, env, url) {
  const t = pick(req);
  const formHtml = (cid, errText = "") =>
    html(
      errText ? 400 : 200,
      layout(env, t, {
        title: `${t.reportTitle} — Easel`,
        main: false,
        body: `<div class="center"><div class="msg card pad w520">${WORDMARK}<h1>${esc(t.reportTitle)}</h1><p>${esc(t.reportBody)}</p>${errText ? `<p class="err" role="alert">${esc(errText)}</p>` : ""}<form method="post" action="/report"><input type="hidden" name="c" value="${esc(cid)}"><span class="field">${esc(t.reportKind)}</span><div class="seg">${Object.entries(t.kinds)
          .map(([k, v], i) => `<label><input type="radio" name="kind" value="${k}"${i === 0 ? " checked" : ""}><span>${esc(v)}</span></label>`)
          .join("")}</div><label class="field" for="link">${esc(t.reportLink)}</label><input type="url" id="link" name="link" maxlength="${LIMITS.reportLink}" autocomplete="off"><p class="small">${esc(t.reportLinkHint)}</p><label class="field" for="text">${esc(t.reportText)}</label><textarea id="text" name="text" maxlength="${LIMITS.reportText}"></textarea><p class="mt16"><button class="primary" type="submit">${esc(t.reportSend)}</button></p></form><p class="small">${esc(t.reportContact(contact(env)))}</p></div></div>`,
      }),
      {},
      env,
    );
  if (req.method === "GET") return formHtml(ID_RE.test(url.searchParams.get("c") ?? "") ? url.searchParams.get("c") : "");
  // A form from this origin only (no session to tie a token to: the Origin check and a rate limit stand in)
  if (!fromHere(req, env)) return message(env, t, { title: t.forbidden, body: "", status: 403 });
  if (!(await rateOk(env, `report:${await clientKey(req, env)}`, 10, 3600))) return message(env, t, { title: t.tooMany, body: "", status: 429 });
  const form = await readForm(req, 8 * 1024);
  if (!form) return message(env, t, { title: t.forbidden, body: "", status: 413 });
  const cid = ID_RE.test(form.get("c") ?? "") ? form.get("c") : "";
  const l = reportLink(env, form.get("link"));
  if (!l) return formHtml(cid, t.reportBad);
  const kind = ["phishing", "illegal", "copyright", "other"].includes(form.get("kind")) ? form.get("kind") : "other";
  const canvas = l.id ?? (cid || null);
  const id = rid(12);
  await env.DB.prepare("INSERT INTO reports (id, canvas_id, kind, link, text, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(id, canvas, kind, l.link, cleanText(form.get("text"), LIMITS.reportText), now(env)).run();
  await audit(env, { actor: "guest", canvas, action: "report-filed", detail: kind });
  return message(env, t, { title: t.reportThanks, body: t.reportThanksBody });
}

/** /privacy and /terms (cloud/src/legal.mjs), in the language pick() chooses, with the site footer */
export function legal(req, env, kind) {
  const t = pick(req);
  const other = kind === "privacy" ? ["/terms", t.terms] : ["/privacy", t.privacy];
  const body = legalBody(kind, t.lang, contact(env), { effectiveLabel: t.effective(t.dateY(Date.parse(`${LEGAL_EFFECTIVE}T03:00:00Z`))), otherHref: other[0], otherLabel: other[1] });
  const top = `<header class="top"><a class="brand" href="/dashboard" aria-label="Easel">${LOCKUP}<span class="sep" aria-hidden="true"></span><span class="prod">${esc(t.cloud)}</span></a></header>`;
  return html(200, layout(env, t, { title: `${kind === "privacy" ? t.privacy : t.terms} — Easel Cloud`, top, body, one: true }), {}, env);
}
export { signInPage, err };
