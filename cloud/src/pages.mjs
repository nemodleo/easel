// AI-generated with Claude Code, 2026-12-08, reviewed by Hyun Park
// Server-rendered pages of cloud.easel.d-t-it.com: the owner's dashboard and account tab, the admin pages, the report form and the small
// system pages. Every value from people (names, emails, reasons, report text) goes through esc(). No page shows board content (decision c):
// names and numbers only. Every state-changing form carries the session's CSRF token and is checked with the Origin (auth.mjs csrfOk).
// Layout (docs/design/screens/cloud-redesign-*.html): one 1128 px column of 12; the first line of each page answers why the person came;
// orange once per screen for its one main action; status is a dot and a word; red only where a deletion is confirmed. The wordmark leads
// only on pages without data (sign-in, messages, report); pages with data use the 20 px lockup.
import { adminEmails, adminLeft, csrfOk, fromHere, isAdmin, sessionOf, signOutSession, signedOutCookie } from "./auth.mjs";
import { canvasRow, ownerSealed, usage } from "./api.mjs";
import { WORDMARK } from "./brand.mjs";
import { LANGS, bytes, langName, pick } from "./i18n.mjs";
import { deleteAccount, deleteCanvas, pauseCanvas, restoreCanvas, setPlan } from "./lifecycle.mjs";
import { legalBody } from "./legal.mjs";
import { mail } from "./mail.mjs";
import { parseCloudFragment } from "../../server/cloud/proto.mjs";
import { ACCOUNT_RE, ID_RE, LEGAL_EFFECTIVE, LIMITS, audit, cleanText, clientKey, day, err, esc, html, now, rateOk, readForm, redirect, rid } from "./util.mjs";

const contact = (env) => env.CONTACT ?? "hello@d-t-it.com";
const DAY = 864e5;
const KEEP_DAYS = 30;

const CHEV = `<svg class="chev" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 4.5l3 3 3-3"/></svg>`;
const G_ICON = `<svg class="g" viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

// ------------------------------------------------------------------ frame

/** head: classic scripts that must run before the body is drawn (static/js/k.js); modules: deferred module scripts (cloud/public/static/js) */
function layout(env, t, { title, body, top = "", scripts = [], kind = "", head = [], modules = [] }) {
  return `<!doctype html><html lang="${t.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="same-origin"><meta name="robots" content="noindex"><title>${esc(title)}</title><link rel="icon" href="/static/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/static/cloud.css">${t.lang === "ko" ? '<link rel="stylesheet" href="/fonts/pretendard-1.3.9/pretendard.css">' : ""}${head.map((s) => `<script src="/static/${s}"></script>`).join("")}</head><body${kind ? ` class="${kind}"` : ""}>${top}<main class="w main">${body}</main>${footer(env, t)}${scripts.map((s) => `<script src="/static/${s}"></script>`).join("")}${modules.map((s) => `<script type="module" src="/static/${s}"></script>`).join("")}</body></html>`;
}

/** The language control: every language in LANGS, each named in its own script; a link per language (works without JS), saved in a cookie */
/** The Account tab's language row: every language as a plain choice, the current one marked */
function langChoices(t) {
  return Object.values(LANGS)
    .map((L) => (L.lang === t.lang ? `<span class="btn on" aria-current="true" lang="${L.lang}">${esc(L.native)}</span>` : `<a class="btn" href="${esc(`/lang?to=${L.lang}&next=${encodeURIComponent(t.here ?? "/dashboard/account")}`)}" lang="${L.lang}" hreflang="${L.lang}">${esc(L.native)}</a>`))
    .join("");
}
function langControl(t) {
  const items = Object.values(LANGS)
    .map((L) => {
      const cur = L.lang === t.lang;
      const href = `/lang?to=${L.lang}&next=${encodeURIComponent(t.here ?? "/dashboard")}`;
      return `<li><a href="${esc(href)}" lang="${L.lang}" hreflang="${L.lang}"${cur ? ' aria-current="true"' : ""}><span>${esc(L.native)}</span>${cur ? "" : `<span class="sub" lang="${t.lang}">${esc(langName(L.lang, t.lang))}</span>`}</a></li>`;
    })
    .join("");
  return `<details class="lang"><summary><span class="sr">${esc(t.langLabel)}: </span>${esc(t.native)}${CHEV}</summary><div class="menu"><ul>${items}</ul><p class="note">${esc(t.langSaved)}</p></div></details>`;
}

const footer = (env, t) =>
  `<footer class="w foot"><nav class="links"><a href="/privacy">${esc(t.privacy)}</a><a href="/terms">${esc(t.terms)}</a><a href="/report">${esc(t.reportCanvas)}</a><a href="mailto:${esc(contact(env))}">${esc(contact(env))}</a></nav>${langControl(t)}</footer>`;

function topbar(t, { product, home, tabs = [], current, email = "", chip = "", right = "" }) {
  const nav = tabs.length
    ? `<nav class="tabs" aria-label="${esc(product)}">${tabs.map(([href, label, n]) => `<a href="${href}"${href === current ? ' aria-current="page"' : ""}>${esc(label)}${n ? `<b>${n}</b>` : ""}</a>`).join("")}</nav>`
    : "";
  const me = email ? `${chip}<span class="mail">${esc(email)}</span><span class="av" aria-hidden="true">${esc((email[0] ?? "?").toUpperCase())}</span>` : right;
  return `<header class="w top"><a class="lock" href="${home}" aria-label="Easel ${esc(product)}">${WORDMARK}</a><span class="prod" aria-hidden="true">${esc(product)}</span>${nav}<div class="me">${me}</div></header>`;
}

/** A page with no data (sign-in failures, thanks, guest-facing system pages): the wordmark leads, one sentence answers */
export function message(env, t, { title, body = "", action = "", after = "", status = 200, scripts = [] }) {
  const bodyHtml = body ? `<p class="t16 mut say">${esc(body)}</p>` : "";
  return html(status, layout(env, t, { title: `${title} — Easel`, kind: "bare", scripts, body: `<section class="msg"><div class="wm36">${WORDMARK}</div><h1 class="t28">${esc(title)}</h1>${bodyHtml}${action ? `<div class="acts">${action}</div>` : ""}${after}</section>` }), {}, env);
}

/** The line every sign-in entry shows before Google: signing in accepts the terms and acknowledges the privacy policy */
export const consentLine = (t) => `<p class="consent">${esc(t.consent[0])}<a href="/terms">${esc(t.consent[1])}</a>${esc(t.consent[2])}<a href="/privacy">${esc(t.consent[3])}</a>${esc(t.consent[4])}</p>`;

const csrfField = (s) => `<input type="hidden" name="csrf" value="${esc(s.session.csrf)}">`;
const postForm = (action, s, inner, { confirm = null, cls = "inline", id = "", attrs = "" } = {}) =>
  `<form class="${cls}" method="post" action="${action}"${id ? ` id="${id}"` : ""}${attrs ? ` ${attrs}` : ""}${confirm ? ` data-confirm="${esc(confirm)}"` : ""}>${csrfField(s)}${inner}</form>`;
const when = (t, env, at) => (at ? (t.ago(now(env) - at) ?? t.date(at)) : "—");
const size = (t, n) => t.size(bytes(n));
/** A name inside a sentence: long names are cut at a word with "…" so the headline stays two lines (the row shows it whole) */
const short = (s, n = 28) => (s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, "").replace(/[\s—–·,-]+$/, "")}…`);
const capGB = (t) => t.size(`${Math.round(LIMITS.accountBytes / 1073741824)}GB`);

// ------------------------------------------------------------------ dashboard

const ownerTop = (t, a, current) =>
  topbar(t, {
    product: t.cloud,
    home: "/dashboard",
    tabs: [
      ["/dashboard", t.myCanvases],
      ["/dashboard/account", t.account],
    ],
    current,
    email: a.email,
  });

export async function dashboard(req, env, url) {
  const t = pick(req);
  const s = await sessionOf(req, env);
  const parts = url.pathname.split("/").filter(Boolean);
  // The tab's frames read their own canvas's ciphertext here (JSON, never a page): GET /dashboard/canvases/<id>/sealed
  if (req.method === "GET" && parts[1] === "canvases" && parts[3] === "sealed" && parts.length === 4) return s ? ownerSealed(env, s.account, parts[2]) : err(401, "Sign in again");
  if (!s) return signInPage(env, t, "dashboard");
  if (req.method === "POST") return dashboardPost(req, env, t, s, parts.slice(1));
  if (parts[1] === "delete") return deletePage(env, t, s);
  if (parts[1] === "account" && parts.length === 2) return accountPage(env, t, s);
  if (parts.length > 1) return message(env, t, { title: t.notFound, body: t.notFoundBody, status: 404 });
  const a = s.account;
  const { results } = await env.DB.prepare("SELECT * FROM canvases WHERE account_id = ?1 ORDER BY status = 'down', COALESCE(updated_at, created_at) DESC").bind(a.id).all();
  const rows = await Promise.all(results.map((c) => canvasRow(env, c)));
  const versions = new Map(results.map((c) => [c.id, c.version ?? ""]));
  const use = await usage(env, a.id);
  const cloud = a.plan === "cloud";
  const live = rows.filter((r) => r.status === "open" && r.uploaded);
  const withNew = live.filter((r) => r.comments > 0);
  const newN = withNew.reduce((n, r) => n + r.comments, 0);
  const downN = rows.filter((r) => r.status === "down").length;
  const pct = (x, y) => Math.min(100, Math.round((x / y) * 100));

  const planLine = cloud ? t.planLineCloud(a.plan_until ? t.dateY(a.plan_until) : null) : a.requested_at ? t.planLineRequested : t.planLineFree;
  const meters = `<div class="c9-12 meters">${meter(t.canvasesUse, t.ofCount(use.canvases, LIMITS.canvases), pct(use.canvases, LIMITS.canvases))}${meter(
    t.storageUse,
    t.of(use.bytes ? size(t, use.bytes) : "0", capGB(t)),
    Math.max(use.bytes ? 1 : 0, pct(use.bytes, LIMITS.accountBytes)),
  )}</div>`;
  const band = (h1, h2, right) => `<section class="g12 band"><div class="c1-8"><p class="t13 mut">${esc(planLine)}</p><h1 class="t40 head">${esc(h1)}<br><span class="mut">${esc(h2)}</span></h1></div>${right}</section>`;

  let top;
  let after = "";
  if (cloud && !rows.length) {
    top = band(t.cloudOpenHead, t.cloudOpenSub, meters);
    after = `<section class="how" aria-labelledby="how-h"><h2 class="t13s" id="how-h">${esc(t.howHead)}</h2><ol class="g12">${t.how
      .map(([h, p], i) => `<li class="c4"><span class="no">0${i + 1}</span><p class="t16s">${esc(h)}</p><p class="t16 mut">${esc(p)}</p></li>`)
      .join("")}</ol></section>`;
  } else if (cloud) {
    const second = newN ? (withNew.length === 1 ? t.newOn(newN, short(withNew[0].name)) : t.newOnMany(newN, withNew.length)) : !live.length && downN ? t.downCount(downN) : t.noNew;
    top = band(t.liveHead(live.length), second, meters);
  } else if (a.requested_at) {
    const d = t.date(a.requested_at);
    top = band(
      t.reqHead(d),
      t.reqSub,
      `<ol class="c9-12 steps"><li class="done"><span class="rail" aria-hidden="true"><span class="dot ink"></span><i></i></span><span><b class="t16s">${esc(t.stepRequested)}</b><span class="t13 mut">${esc(d)}</span></span></li><li><span class="rail" aria-hidden="true"><span class="dot off"></span></span><span><b class="t16s mut">${esc(t.stepOpened)}</b><span class="t13 mut">${esc(t.stepOpenedSub(contact(env)))}</span></span></li></ol>`,
    );
  } else {
    top = band(t.freeHead, t.freeSub, `<div class="c9-12 ask">${postForm("/dashboard/request", s, `<button class="btn lg acc" type="submit">${esc(t.requestCloud)}</button>`, { cls: "" })}<p class="t13 mut">${esc(t.requestNote)}</p></div>`);
    after = `<section class="sheet bleed gives"><ul class="g12">${t.gives.map(([n, h, p]) => `<li class="c4"><span class="t40 big">${esc(n)}</span><p class="t16s">${esc(h)}</p><p class="t16 mut">${esc(p)}</p></li>`).join("")}</ul></section><p class="now t16"><b class="t16s">${esc(t.freeToday)}</b> <span class="mut">${esc(t.freeTodayBody)}</span></p>`;
  }

  let list = "";
  if (rows.length) {
    const copyable = cloud && live.length;
    const lock = copyable ? `<p class="lk t13 mut"><span class="dot off" aria-hidden="true"></span><span id="lock-note" data-unlocked="${esc(t.unlockedNote)}">${esc(t.lockNote)}</span></p>` : "";
    const planPaused = rows.some((r) => r.status === "down" && r.downBy === "plan") && a.plan_changed_at;
    // data-t: the words static/js/frames.js needs when this tab can open layouts (it then turns the rows into frames)
    const words = { open: t.frameOpen, alt: t.frameAlt, other: t.frameOther, none: t.frameNone, failed: t.frameFailed, onBoard: t.onBoard, onBoards: t.onBoards };
    list = `<section class="list-sec" aria-labelledby="list-h"><div class="lh"><h2 class="t13s" id="list-h">${esc(t.listCount(rows.length))}</h2>${lock}</div><ul class="sheet bleed list" data-t="${esc(JSON.stringify(words))}">${rows.map((r) => canvasLi(t, env, s, a, r, versions.get(r.id))).join("")}</ul><p class="fn t13 mut"${planPaused ? "" : ` data-frames="${esc(t.framesNote)}"`}>${esc(planPaused ? t.planEnded(t.date(a.plan_changed_at)) : t.serverSees)}</p></section>`;
  }
  const body = top + (rows.length && !cloud ? list + after : after + list);
  return html(200, layout(env, t, { title: `${t.myCanvases} — Easel Cloud`, top: ownerTop(t, a, "/dashboard"), body, scripts: ["dash.js"], ...(rows.length ? { head: ["js/k.js"], modules: ["js/frames.js"] } : {}) }), {}, env);
}

/** A labelled meter: the words carry the number; the bar repeats it (its label says the same) */
const meter = (label, text, pct) => `<div class="meter"><p class="h"><span>${esc(label)}</span><span class="v">${esc(text)}</span></p><progress max="100" value="${pct}" aria-label="${esc(`${label}: ${text}`)}"></progress></div>`;

/** One canvas as a row (no script, or no link keys in this tab). data-*: what frames.js needs to draw it as a frame instead */
function canvasLi(t, env, s, a, r, version = "") {
  const down = r.status === "down";
  const d = r.deleteAt ? t.date(r.deleteAt) : "";
  const meta = r.uploaded ? t.rowMeta(r.boards, size(t, r.bytes), t.uploadedAt(when(t, env, r.updatedAt))) : "";
  let l1;
  let l2;
  if (!down && r.uploaded) {
    l1 = `<span class="dot"></span>${esc(t.liveLine(r.views7))}`;
    l2 = r.comments ? `<span class="new">${esc(t.newPill(r.comments))}</span><span class="t13 mut">${esc(t.newTail)}</span>` : `<span class="t13 mut">${esc(t.noNewComments)}</span>`;
  } else if (!down) {
    l1 = `<span class="dot off"></span>${esc(t.notUploadedLine)}`;
    l2 = `<span class="t13 mut">${esc(t.notUploadedSub)}</span>`;
  } else if (r.downBy === "plan") {
    l1 = `<span class="dot wait"></span>${esc(t.pausedLine)}`;
    l2 = `<span class="t13 mut">${esc(t.pausedSub(d))}</span>`;
  } else if (r.downBy === "admin") {
    l1 = `<span class="dot off"></span>${esc(t.adminDownLine)}`;
    l2 = `<span class="t13 mut">${esc(t.adminDownSub(d, contact(env)))}</span>`;
  } else {
    l1 = `<span class="dot off"></span>${esc(t.downLine)}`;
    l2 = `<span class="t13 mut">${esc(a.plan === "cloud" ? t.downRestore(d) : t.downDelete(d))}</span>`;
  }
  const acts = !down
    ? `<button type="button" class="btn sm copy" data-copy="${esc(r.id)}" data-done="${esc(t.copied)}" hidden><span>${esc(t.copyLink)}</span></button>${postForm(`/dashboard/canvases/${r.id}/takedown`, s, `<button class="btn sm q" type="submit">${esc(t.takeDown)}</button>`)}`
    : `${r.downBy === "owner" && a.plan === "cloud" ? postForm(`/dashboard/canvases/${r.id}/restore`, s, `<button class="btn sm" type="submit">${esc(t.restore)}</button>`) : ""}${postForm(`/dashboard/canvases/${r.id}/delete`, s, `<button class="btn sm q" type="submit">${esc(t.deleteNow)}</button>`, { confirm: t.confirmDelete })}`;
  return `<li class="row${down ? " down" : ""}" data-id="${esc(r.id)}" data-v="${esc(version)}" data-n="${r.comments}"><div class="c-nm"><h3 class="nm">${esc(r.name)}</h3>${meta ? `<p class="t13 mut">${esc(meta)}</p>` : ""}</div><div class="c-st"><p class="l1${down ? " mut" : ""}">${l1}</p><p class="l2">${l2}</p></div><div class="c-ac acts">${acts}</div></li>`;
}

async function accountPage(env, t, s) {
  const a = s.account;
  const plan =
    a.plan === "cloud"
      ? `<span>${esc(a.plan_until ? t.planCloudUntil(t.dateY(a.plan_until)) : t.planCloudOpen)}</span><span class="t13 mut">${esc(t.noPayment(contact(env)))}</span>`
      : `<span>${esc(a.requested_at ? t.planRequested(t.date(a.requested_at)) : t.planFree)}</span>`;
  const digest = postForm(
    "/dashboard/digest",
    s,
    `<input type="hidden" name="digest" value="${a.digest ? "0" : "1"}"><span class="sw"><button class="switch" type="submit" role="switch" aria-checked="${a.digest ? "true" : "false"}" aria-labelledby="digest-l"></button><span id="digest-l">${esc(t.digest)}</span></span>`,
    { cls: "" },
  );
  const body = `<section class="band"><p class="t13 mut">${esc(t.account)}</p><h1 class="t40 head">${esc(t.accountHead(a.email))}</h1></section><section class="sheet bleed kvs"><dl><div class="kv"><dt>${esc(t.googleAccount)}</dt><dd>${esc(a.email)}</dd></div><div class="kv"><dt>${esc(t.joined)}</dt><dd>${esc(t.dateY(a.created_at))}</dd></div><div class="kv"><dt>${esc(t.plan)}</dt><dd class="stack">${plan}</dd></div><div class="kv"><dt>${esc(t.langLabel)}</dt><dd class="stack"><span class="langs">${langChoices(t)}</span><span class="t13 mut">${esc(t.langSaved)}</span></dd></div><div class="kv"><dt>${esc(t.mailH)}</dt><dd class="stack">${digest}<span class="t13 mut">${esc(t.digestNote)}</span></dd></div></dl></section><div class="acct-acts">${postForm("/dashboard/signout", s, `<button class="btn" type="submit">${esc(t.signOut)}</button>`)}<span class="del"><a class="btn q" href="/dashboard/delete">${esc(t.deleteAccount)}</a><span class="t13 mut">${esc(t.deleteAccountNote)}</span></span></div>`;
  return html(200, layout(env, t, { title: `${t.account} — Easel Cloud`, top: ownerTop(t, a, "/dashboard/account"), body }), {}, env);
}

async function deletePage(env, t, s) {
  const a = s.account;
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM canvases WHERE account_id = ?1").bind(a.id).first();
  const m = await env.DB.prepare("SELECT COUNT(*) AS n FROM comments m JOIN canvases c ON c.id = m.canvas_id WHERE c.account_id = ?1").bind(a.id).first();
  const body = `<section class="band confirm"><h1 class="t40 head">${esc(t.delTitle)}</h1><p class="t20r mut lead">${esc(t.delBody(n.n, m.n))}</p><p class="t13 mut">${esc(t.delAudit)}</p>${postForm(
    "/dashboard/account/delete",
    s,
    `<label class="lbl" for="del-email">${esc(t.delConfirm)}</label><input class="field" type="email" id="del-email" name="email" autocomplete="off" placeholder="${esc(a.email)}" data-match="${esc(a.email.toLowerCase())}" data-for="del-go" required><div class="acts"><a class="btn" href="/dashboard/account">${esc(t.cancel)}</a><button id="del-go" class="btn red" type="submit">${esc(t.delButton)}</button></div>`,
    { cls: "delform" },
  )}</section>`;
  return html(200, layout(env, t, { title: `${t.delTitle} — Easel Cloud`, top: ownerTop(t, a, "/dashboard/account"), body, scripts: ["dash.js"] }), {}, env);
}

async function dashboardPost(req, env, t, s, parts) {
  const form = await readForm(req);
  if (!form || !csrfOk(req, env, s, form)) return message(env, t, { title: t.forbidden, status: 403 });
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
    return redirect("/dashboard/account", {}, env);
  }
  if (parts[0] === "account" && parts[1] === "delete") {
    if (String(form.get("email") ?? "").trim().toLowerCase() !== a.email.toLowerCase()) return redirect("/dashboard/delete", {}, env);
    await deleteAccount(env, a, { actor: "self" });
    const page = layout(env, t, { title: t.deleted, kind: "bare", body: `<section class="msg"><div class="wm36">${WORDMARK}</div><h1 class="t28">${esc(t.deleted)}</h1><p class="t16 mut say">${esc(t.deletedBody)}</p></section>` });
    return new Response(page, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Set-Cookie": signedOutCookie(), "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; frame-ancestors 'none'" } });
  }
  if (parts[0] === "canvases" && ID_RE.test(parts[1] ?? "")) {
    const c = await env.DB.prepare("SELECT * FROM canvases WHERE id = ?1 AND account_id = ?2").bind(parts[1], a.id).first();
    if (!c) return message(env, t, { title: t.notFound, status: 404 });
    if (parts[2] === "takedown" && c.status === "open") await pauseCanvas(env, c, { by: "owner", actor: "self" });
    else if (parts[2] === "restore" && c.status === "down" && c.down_by === "owner" && a.plan === "cloud") {
      const use = await usage(env, a.id, c.id);
      if (use.canvases < LIMITS.canvases && use.bytes + c.bytes <= LIMITS.accountBytes) await restoreCanvas(env, c, { actor: "self" });
    } else if (parts[2] === "delete") await deleteCanvas(env, c, { actor: "self", why: "delete-now" });
    return redirect("/dashboard", {}, env);
  }
  return message(env, t, { title: t.notFound, status: 404 });
}

/** Sign-in: the wordmark leads (no data yet); the card holds the one way in; the three facts answer "what is this" */
function signInPage(env, t, next) {
  const cmd = "npx easel-canvas@latest";
  const card = `<div class="c9-12 sheet card"><h2 class="t20">${esc(t.signInCard)}</h2><p class="t16 mut">${esc(t.signInBody)}</p><a class="btn lg ink full" href="/auth/google?next=${next}">${G_ICON}${esc(t.signInGoogle)}</a>${consentLine(t)}<div class="hr"></div><div class="newto"><p class="t13s">${esc(t.newTo)}</p><p class="t13 mut">${esc(t.newToBody)}</p><div class="cmd"><span class="p" aria-hidden="true">$</span><code>${cmd}</code><button type="button" class="btn sm acc" data-copy-text="${cmd}" data-done="${esc(t.copied)}" hidden><span>${esc(t.copy)}</span></button></div></div></div>`;
  const body = `<section class="g12 hero"><div class="c1-7"><div class="wm96">${WORDMARK}</div><h1 class="t40 say">${esc(t.signInHead)}</h1><p class="t20r mut lead">${esc(t.signInLead)}</p></div>${card}</section><section class="g12 facts">${t.facts
    .map(([h, p], i) => `<div class="c4"><span class="no">0${i + 1}</span><h2 class="t16s">${esc(h)}</h2><p class="t16 mut">${esc(p)}</p></div>`)
    .join("")}</section>`;
  return html(200, layout(env, t, { title: `${t.signInTitle}`, kind: "bare signin", body, scripts: ["dash.js"] }), {}, env);
}

// ------------------------------------------------------------------ admin

export async function admin(req, env, url) {
  const t = pick(req);
  const s = await sessionOf(req, env);
  // Not signed in, or the admin session is older than 8 hours: a fresh Google sign-in. Signed in but not on the list: refused
  if (!s || (!isAdmin(env, s) && adminEmails(env).has(String(s.account.email).toLowerCase()))) {
    if (req.method !== "GET") return message(env, t, { title: t.forbidden, status: 403 });
    return redirect("/auth/google?next=admin", {}, env);
  }
  if (!isAdmin(env, s)) return message(env, t, { title: t.notAdmin, body: t.notAdminBody, status: 403 });
  const parts = url.pathname.split("/").filter(Boolean).slice(1);
  const actor = `admin:${s.account.email}`;
  if (req.method === "POST") {
    const form = await readForm(req, 8 * 1024);
    if (!form || !csrfOk(req, env, s, form)) return message(env, t, { title: t.forbidden, status: 403 });
    const reason = cleanText(form.get("reason"), LIMITS.reasonLength);
    if (!reason) return message(env, t, { title: t.needReason, status: 400 });
    // /admin/accounts/:id/plan
    if (parts[0] === "accounts" && ACCOUNT_RE.test(parts[1] ?? "") && parts[2] === "plan") {
      const a = await env.DB.prepare("SELECT * FROM accounts WHERE id = ?1").bind(parts[1]).first();
      if (!a) return message(env, t, { title: t.notFound, status: 404 });
      const plan = form.get("plan") === "cloud" ? "cloud" : "free";
      const u = String(form.get("until") ?? "");
      let until = null;
      if (plan === "cloud" && u) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(u)) return message(env, t, { title: t.forbidden, status: 400 });
        until = Date.parse(`${u}T23:59:59+09:00`);
        if (!Number.isFinite(until) || until <= now(env)) return message(env, t, { title: t.forbidden, status: 400 });
      }
      await setPlan(env, a, { plan, until, actor, reason });
      return redirect(`/admin?a=${a.id}`, {}, env);
    }
    if (parts[0] === "canvases" && ID_RE.test(parts[1] ?? "")) {
      const c = await env.DB.prepare("SELECT c.*, a.email FROM canvases c JOIN accounts a ON a.id = c.account_id WHERE c.id = ?1").bind(parts[1]).first();
      if (!c) return message(env, t, { title: t.notFound, status: 404 });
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
      if (!r?.link) return message(env, t, { title: t.notFound, status: 404 });
      await audit(env, { actor, canvas: r.canvas_id, action: "open-report-link", detail: r.id, reason });
      return redirect(r.link, {}, env);
    }
    return message(env, t, { title: t.notFound, status: 404 });
  }
  const waiting = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM accounts WHERE requested_at IS NOT NULL AND plan = 'free') AS req, (SELECT COUNT(DISTINCT canvas_id) FROM reports WHERE status = 'new') AS rep").first();
  const chip = `<span class="chip"><span class="dot" aria-hidden="true"></span>${esc(t.sessionLeft(Math.max(1, Math.ceil(adminLeft(env, s) / 3600e3))))}</span>`;
  const tabs = [
    ["/admin", t.accounts, waiting.req],
    ["/admin/canvases", t.canvases, waiting.rep],
    ["/admin/audit", t.audit, 0],
  ];
  const top = (cur) => topbar(t, { product: t.adminTitle, home: "/admin", tabs, current: cur, email: s.account.email, chip });
  if (!parts.length || parts[0] === "accounts") return adminAccounts(env, t, s, url, top("/admin"));
  if (parts[0] === "canvases") return adminCanvases(env, t, s, url, top("/admin/canvases"));
  if (parts[0] === "audit") return adminAudit(env, t, url, top("/admin/audit"));
  return message(env, t, { title: t.notFound, status: 404 });
}

const planTag = (t, a) =>
  a.plan === "cloud"
    ? `<span class="tag soft">${esc(a.plan_until ? t.cloudUntil(t.date(a.plan_until)) : t.cloudNoEnd)}</span>`
    : a.requested_at
      ? `<span class="tag ink">${esc(t.stepRequested)}</span>`
      : `<span class="tag">${esc(a.plan_changed_at ? t.freeLowered(t.date(a.plan_changed_at)) : t.free)}</span>`;

async function auditList(env, t, where, arg) {
  const { results } = await env.DB.prepare(`SELECT * FROM audit WHERE ${where} ORDER BY seq DESC LIMIT 30`).bind(arg).all();
  return `<ul class="log">${results.map((r) => `<li><span class="t13 mut">${esc(t.dateTime(r.at))}</span><span class="t13">${esc(actorName(t, r.actor))} · ${esc(actionText(t, r))}${r.reason ? `<br><span class="mut">${esc(r.reason)}</span>` : ""}</span></li>`).join("")}</ul>`;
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

/** The filter links above a list: a segmented control made of links (each a GET, so it works without JS) */
const segLinks = (items, cur) => `<nav class="seg sm">${items.map(([k, href, label, n]) => `<a href="${href}"${cur === k ? ' aria-current="true"' : ""}>${esc(label)}<b>${n ?? 0}</b></a>`).join("")}</nav>`;
const searchBox = (action, f, q, label) => `<form class="search" method="get" action="${action}" role="search"><input type="hidden" name="f" value="${esc(f)}"><input class="field" type="search" name="q" value="${esc(q)}" placeholder="${esc(label)}" aria-label="${esc(label)}"></form>`;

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
  const qs = q ? `&q=${encodeURIComponent(q)}` : "";
  const meta = (a) => {
    const sz = a.bytes ? size(t, a.bytes) : null;
    if (a.plan === "cloud") return [t.acctCanvases(a.open_n, LIMITS.canvases), sz, t.active(when(t, env, a.seen_at))];
    const cv = a.down_n ? t.paused(a.down_n) : t.acctOpen(a.open_n);
    if (a.requested_at) return [t.acctReqMeta(t.date(a.requested_at), t.date(a.created_at)), cv, sz];
    return [cv, sz, t.active(when(t, env, a.seen_at))];
  };
  const list = results.length
    ? `<ul class="sheet alist">${results
        .map(
          (a) =>
            `<li><a class="ar${sel?.id === a.id ? " sel" : ""}" href="/admin?f=${esc(f)}${esc(qs)}&a=${esc(a.id)}"${sel?.id === a.id ? ' aria-current="true"' : ""}><span class="txt"><span class="e">${esc(a.email)}</span><span class="t13 mut">${esc(meta(a).filter(Boolean).join(" · "))}</span></span>${planTag(t, a)}</a></li>`,
        )
        .join("")}</ul>`
    : `<p class="sheet empty t16 mut">${esc(t.noAccounts)}</p>`;
  const tools = `<div class="tools">${segLinks(
    [
      ["req", `/admin?f=req${qs}`, t.requestedF, counts.req],
      ["cloud", `/admin?f=cloud${qs}`, t.cloud, counts.cloud],
      ["free", `/admin?f=free${qs}`, t.free, counts.free],
      ["all", `/admin?f=all${qs}`, t.all, counts.all_n],
    ],
    f,
  )}${searchBox("/admin", f, q, t.findEmail)}</div>`;
  let panel = `<aside class="c8-12 pn quiet"><p class="t16 mut">${esc(t.pickAccount)}</p></aside>`;
  if (sel) {
    const until = sel.plan_until ? new Date(sel.plan_until).toISOString().slice(0, 10) : "";
    const target = sel.plan === "cloud" ? "free" : "cloud";
    const pickDay = (n) => `<button type="button" class="chipb" data-days="${n}" data-for="until">${esc(t.dayPick(n, t.date(now(env) + n * DAY)))}</button>`;
    const form = postForm(
      `/admin/accounts/${sel.id}/plan`,
      s,
      `<fieldset><legend class="lbl">${esc(t.planH)}</legend><div class="seg">${["free", "cloud"].map((p) => `<label><input type="radio" name="plan" value="${p}"${p === target ? " checked" : ""}><span>${esc(p === "cloud" ? t.cloud : t.free)}</span></label>`).join("")}</div></fieldset><div class="until"><label class="lbl" for="until">${esc(t.untilH)}</label><div class="pick">${pickDay(30)}${pickDay(90)}<button type="button" class="chipb" data-days="none" data-for="until">${esc(t.noEnd)}</button></div><input class="field" type="date" id="until" name="until" value="${esc(until)}"></div><div><label class="lbl" for="reason">${esc(t.reason)}</label><textarea class="field area" id="reason" name="reason" maxlength="${LIMITS.reasonLength}" required></textarea></div><p class="cons c-cloud">${esc(t.consCloud)}</p><p class="cons c-free">${esc(t.consFree(KEEP_DAYS))}</p><button class="btn lg acc full go" type="submit" data-cloud="${esc(t.toCloud)}" data-free="${esc(t.toFree)}">${esc(target === "cloud" ? t.toCloud : t.toFree)}</button>`,
      { cls: "planf", id: "plan-form", attrs: "data-plan" },
    );
    panel = `<aside class="c8-12 sheet pn" aria-labelledby="pn-h"><div class="hd"><h2 class="t20" id="pn-h">${esc(sel.email)}</h2><p class="t13 mut">${esc(t.accountMeta(t.date(sel.created_at), sel.requested_at && sel.plan === "free" ? t.date(sel.requested_at) : null))}</p></div><div class="hr"></div>${form}<div class="hr"></div><section><h3 class="t13s">${esc(t.accountLog)}</h3>${await auditList(env, t, "account_id = ?1", sel.id)}<p class="t13 mut">${esc(t.logImmutable)}</p></section></aside>`;
  }
  const body = `<section class="band adm"><h1 class="t40 head">${esc(t.reqWaiting(counts.req ?? 0))}<span class="mut">${esc(t.accountsSum(counts.all_n, counts.cloud ?? 0))}</span></h1></section><section class="g12 md"><div class="c1-7">${tools}${list}<p class="t13 mut fn">${esc(t.accountsNote)}</p></div>${panel}</section><p class="t13 mut adminfoot">${esc(t.adminFoot)}</p>`;
  return html(200, layout(env, t, { title: `${t.accounts} — ${t.adminTitle}`, top, body, scripts: ["admin.js"] }), {}, env);
}

async function adminCanvases(env, t, s, url, top) {
  const q = cleanText(url.searchParams.get("q"), 120).replace(/^cv_/, "");
  const f = url.searchParams.get("f") ?? "reports";
  const counts = await env.DB.prepare(
    "SELECT (SELECT COUNT(DISTINCT canvas_id) FROM reports WHERE status = 'new') AS rep, (SELECT COUNT(*) FROM reports WHERE status = 'new') AS rep_n, (SELECT COUNT(*) FROM canvases) AS all_n, (SELECT COUNT(*) FROM canvases WHERE status = 'down' AND down_by = 'admin') AS down",
  ).first();
  const cond = f === "all" ? "1 = 1" : f === "down" ? "c.status = 'down' AND c.down_by = 'admin'" : "EXISTS (SELECT 1 FROM reports r WHERE r.canvas_id = c.id)";
  const { results } = await env.DB.prepare(
    `SELECT c.*, a.email, (SELECT COUNT(*) FROM reports r WHERE r.canvas_id = c.id AND r.status = 'new') AS rep_new, (SELECT COUNT(*) FROM reports r WHERE r.canvas_id = c.id) AS rep_all, (SELECT kind FROM reports r WHERE r.canvas_id = c.id ORDER BY created_at DESC LIMIT 1) AS rep_kind, (SELECT COUNT(*) FROM reports r WHERE r.canvas_id = c.id AND r.link IS NOT NULL) AS rep_link, (SELECT COALESCE(SUM(n), 0) FROM views v WHERE v.canvas_id = c.id AND v.day > ?2) AS views7 FROM canvases c JOIN accounts a ON a.id = c.account_id WHERE ${cond} AND (?1 = '' OR instr(c.id, ?1) > 0 OR instr(a.email, lower(?1)) > 0) ORDER BY rep_new DESC, c.updated_at DESC LIMIT 200`,
  )
    .bind(q, day(now(env)) - 7)
    .all();
  const selId = url.searchParams.get("c") ?? "";
  const sel = ID_RE.test(selId) ? await env.DB.prepare("SELECT c.*, a.email, a.plan, a.created_at AS joined FROM canvases c JOIN accounts a ON a.id = c.account_id WHERE c.id = ?1").bind(selId).first() : null;
  const downText = (c) => (c.down_by === "admin" ? t.removedUntil(t.date(c.delete_at)) : c.down_by === "plan" ? t.pausedLine : t.downLine);
  const state = (c) =>
    c.status === "down"
      ? `<span class="tag">${esc(downText(c))}</span>`
      : c.rep_new
        ? `<span class="tag ink">${esc(t.repTag(c.rep_new, t.kinds[c.rep_kind] ?? t.kinds.other))}</span>`
        : c.rep_all
          ? `<span class="tag">${esc(t.closedReport)}</span>`
          : "";
  const qs = q ? `&q=${encodeURIComponent(q)}` : "";
  const list = results.length
    ? `<ul class="sheet alist">${results
        .map(
          (c) =>
            `<li><a class="ar${sel?.id === c.id ? " sel" : ""}" href="/admin/canvases?f=${esc(f)}${esc(qs)}&c=${esc(c.id)}"${sel?.id === c.id ? ' aria-current="true"' : ""}><span class="txt"><span class="idm">cv_${esc(c.id)}</span><span class="t13 mut">${esc(c.email)} · ${esc(c.name)} · ${esc(size(t, c.bytes))}</span></span><span class="r"><span class="n">${esc(t.views(c.views7))}</span>${state(c)}</span></a></li>`,
        )
        .join("")}</ul>`
    : `<p class="sheet empty t16 mut">${esc(f === "reports" ? t.noReports : t.noCanvasRows)}</p>`;
  const tools = `<div class="tools">${segLinks(
    [
      ["reports", "/admin/canvases?f=reports", t.reportsF, counts.rep],
      ["all", "/admin/canvases?f=all", t.allCanvases, counts.all_n],
      ["down", "/admin/canvases?f=down", t.downF, counts.down],
    ],
    f,
  )}${searchBox("/admin/canvases", f, q, t.findCanvas)}</div>`;
  let panel = `<aside class="c8-12 pn quiet"><p class="t16 mut">${esc(t.pickCanvas)}</p></aside>`;
  if (sel) {
    const { results: reps } = await env.DB.prepare("SELECT * FROM reports WHERE canvas_id = ?1 ORDER BY created_at DESC LIMIT 20").bind(sel.id).all();
    const views7 = (await env.DB.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM views WHERE canvas_id = ?1 AND day > ?2").bind(sel.id, day(now(env)) - 7).first()).n;
    const repHtml = reps.length
      ? `<div class="reps">${reps
          .map((r, i) =>
            i > 0 && !r.link
              ? `<div class="rep c"><p class="h"><span class="t13s">${esc(t.kinds[r.kind])}</span><span class="t13 mut">${esc(t.dateTime(r.created_at))} · ${esc(t.noLink)}${r.text ? ` · “${esc(r.text.length > 60 ? `${r.text.slice(0, 60)}…` : r.text)}”` : ""}${r.status !== "new" ? ` · ${esc(t.closedReport)}` : ""}</span></p></div>`
              :
              `<div class="rep"><p class="h"><span class="t13s">${esc(t.kinds[r.kind])}</span><span class="t13 mut">${esc(t.dateTime(r.created_at))} · ${esc(r.link ? t.linkAttached : t.noLink)}${r.status !== "new" ? ` · ${esc(t.closedReport)}` : ""}</span></p>${r.text ? `<p class="t16">${esc(r.text)}</p>` : ""}${
                r.link
                  ? postForm(
                      `/admin/reports/${r.id}/open`,
                      s,
                      `<input class="field sm" type="text" name="reason" maxlength="${LIMITS.reasonLength}" placeholder="${esc(t.reasonShort)}" aria-label="${esc(t.reason)}" required><button class="btn sm" type="submit">${esc(t.openReportLink)}</button>`,
                      { cls: "openf" },
                    )
                  : ""
              }</div>`,
          )
          .join("")}</div>${reps.some((r) => r.link) ? `<p class="t13 mut">${esc(t.openLinkNote)}</p>` : ""}`
      : `<p class="t13 mut">${esc(t.noReports)}</p>`;
    const reasonField = `<div><label class="lbl" for="reason">${esc(t.reason)}</label><textarea class="field area" id="reason" name="reason" maxlength="${LIMITS.reasonLength}" required></textarea></div>`;
    const action =
      sel.status === "down" && sel.down_by === "admin"
        ? postForm(`/admin/canvases/${sel.id}/restore`, s, `${reasonField}<button class="btn lg acc full" type="submit">${esc(t.restoreH)}</button><p class="t13 mut">${esc(t.restoreNote)}</p>`, { cls: "actf" })
        : postForm(
            `/admin/canvases/${sel.id}/takedown`,
            s,
            `<fieldset><legend class="lbl">${esc(t.kindH)}</legend><div class="pick">${Object.entries(t.kinds)
              .map(([k, v]) => `<label><input type="radio" name="kind" value="${k}"${k === (reps.find((r) => r.status === "new")?.kind ?? "phishing") ? " checked" : ""}><span>${esc(v)}</span></label>`)
              .join("")}</div></fieldset>${reasonField}<div class="dec"><button class="btn lg" type="submit" formaction="/admin/canvases/${sel.id}/close-reports">${esc(t.closeReports)}</button><button class="btn lg red" type="submit">${esc(t.takedownH)}</button></div><p class="t13 mut">${esc(t.takedownNote)}</p>`,
            { cls: "actf" },
          );
    const stat = (k, v) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`;
    panel = `<aside class="c8-12 sheet pn" aria-labelledby="pn-h"><div class="hd"><h2 class="idm lg" id="pn-h">cv_${esc(sel.id)}</h2><p class="t16">${esc(sel.name)}</p><p class="t13 mut">${esc(sel.email)} · ${esc(sel.plan === "cloud" ? t.cloud : t.free)} · ${esc(t.joinedOn(t.date(sel.joined)))} · ${esc(size(t, sel.bytes))} · ${esc(t.files)} ${sel.files}</p></div><dl class="two">${stat(t.thUploaded, sel.updated_at ? t.date(sel.updated_at) : "—")}${stat(t.views7, Number(views7).toLocaleString(t.lang === "ko" ? "ko-KR" : "en-US"))}</dl><section><h3 class="t13s">${esc(t.reports)}</h3>${repHtml}</section><div class="hr"></div>${action}<div class="hr"></div><section><h3 class="t13s">${esc(t.canvasLog)}</h3>${await auditList(env, t, "canvas_id = ?1", sel.id)}</section></aside>`;
  }
  const body = `<section class="band adm"><h1 class="t40 head">${esc(t.reportedHead(counts.rep ?? 0))}<span class="mut">${esc(t.reportedSum(counts.rep_n ?? 0, counts.all_n ?? 0))}</span></h1></section><section class="g12 md"><div class="c1-7">${tools}${list}<p class="t13 mut fn">${esc(t.canvasesNote)}</p></div>${panel}</section><p class="t13 mut adminfoot">${esc(t.adminFoot)}</p>`;
  return html(200, layout(env, t, { title: `${t.canvases} — ${t.adminTitle}`, top, body, scripts: ["admin.js"] }), {}, env);
}

async function adminAudit(env, t, url, top) {
  const before = Number(url.searchParams.get("before")) || Number.MAX_SAFE_INTEGER;
  const { results } = await env.DB.prepare("SELECT l.*, a.email FROM audit l LEFT JOIN accounts a ON a.id = l.account_id WHERE l.seq < ?1 ORDER BY l.seq DESC LIMIT 100").bind(before).all();
  const rows = results
    .map(
      (r) =>
        `<tr><td class="mut nowrap">${esc(t.dateTime(r.at))}</td><td>${esc(actorName(t, r.actor))}</td><td>${r.account_id ? (r.email ? esc(r.email) : `<span class="mono">${esc(r.account_id)}</span>`) : "—"}${r.canvas_id ? `<br><span class="mono mut">cv_${esc(r.canvas_id)}</span>` : ""}</td><td>${esc(actionText(t, r))}</td><td>${esc(r.reason ?? "")}</td></tr>`,
    )
    .join("");
  const last = results.at(-1);
  const body = `<section class="band adm"><h1 class="t40 head">${esc(t.auditH)}<span class="mut"> ${esc(t.auditNote)}</span></h1></section><div class="sheet bleed logw"><table class="logt"><thead><tr><th>${esc(t.thAt)}</th><th>${esc(t.thActor)}</th><th>${esc(t.thAccount)}</th><th>${esc(t.thWhat)}</th><th>${esc(t.thWhy)}</th></tr></thead><tbody>${rows}</tbody></table></div>${results.length === 100 ? `<p class="more"><a class="btn" href="/admin/audit?before=${last.seq}">${esc(t.older)}</a></p>` : ""}`;
  return html(200, layout(env, t, { title: `${t.auditH} — ${t.adminTitle}`, top, body }), {}, env);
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
        kind: "bare",
        body: `<section class="msg rpt"><div class="wm36">${WORDMARK}</div><h1 class="t28">${esc(t.reportTitle)}</h1><p class="t16 mut say">${esc(t.reportBody)}</p>${errText ? `<p class="err t13" role="alert">${esc(errText)}</p>` : ""}<form class="rform" method="post" action="/report"><input type="hidden" name="c" value="${esc(cid)}"><fieldset><legend class="lbl">${esc(t.reportKind)}</legend><div class="pick">${Object.entries(t.kinds)
          .map(([k, v], i) => `<label><input type="radio" name="kind" value="${k}"${i === 0 ? " checked" : ""}><span>${esc(v)}</span></label>`)
          .join("")}</div></fieldset><div><label class="lbl" for="link">${esc(t.reportLink)}</label><input class="field" type="url" id="link" name="link" maxlength="${LIMITS.reportLink}" autocomplete="off" aria-describedby="link-h"><p class="t13 mut hint" id="link-h">${esc(t.reportLinkHint)}</p></div><div><label class="lbl" for="text">${esc(t.reportText)}</label><textarea class="field area" id="text" name="text" maxlength="${LIMITS.reportText}"></textarea></div><p><button class="btn lg acc" type="submit">${esc(t.reportSend)}</button></p></form></section>`,
      }),
      {},
      env,
    );
  if (req.method === "GET") return formHtml(ID_RE.test(url.searchParams.get("c") ?? "") ? url.searchParams.get("c") : "");
  // A form from this origin only (no session to tie a token to: the Origin check and a rate limit stand in)
  if (!fromHere(req, env)) return message(env, t, { title: t.forbidden, status: 403 });
  if (!(await rateOk(env, `report:${await clientKey(req, env)}`, 10, 3600))) return message(env, t, { title: t.tooMany, status: 429 });
  const form = await readForm(req, 8 * 1024);
  if (!form) return message(env, t, { title: t.forbidden, status: 413 });
  const cid = ID_RE.test(form.get("c") ?? "") ? form.get("c") : "";
  const l = reportLink(env, form.get("link"));
  if (!l) return formHtml(cid, t.reportBad);
  const kind = ["phishing", "illegal", "copyright", "other"].includes(form.get("kind")) ? form.get("kind") : "other";
  const canvas = l.id ?? (cid || null);
  const id = rid(12);
  await env.DB.prepare("INSERT INTO reports (id, canvas_id, kind, link, text, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(id, canvas, kind, l.link, cleanText(form.get("text"), LIMITS.reportText), now(env)).run();
  await audit(env, { actor: "guest", canvas, action: "report-filed", detail: kind });
  return message(env, t, { title: t.reportThanks, body: t.reportThanksBody(contact(env)) });
}

/** /privacy and /terms (cloud/src/legal.mjs), in the language pick() chooses: a contents column and the document */
export function legal(req, env, kind) {
  const t = pick(req);
  const other = kind === "privacy" ? ["/terms", t.terms] : ["/privacy", t.privacy];
  const body = legalBody(kind, t.lang, contact(env), { effectiveLabel: t.effective(t.dateY(Date.parse(`${LEGAL_EFFECTIVE}T03:00:00Z`))), contentsLabel: t.contents });
  const top = topbar(t, { product: t.cloud, home: "/dashboard", right: `<a class="other" href="${other[0]}">${esc(other[1])}</a>` });
  return html(200, layout(env, t, { title: `${kind === "privacy" ? t.privacy : t.terms} — Easel Cloud`, top, body }), {}, env);
}
export { signInPage, err };
