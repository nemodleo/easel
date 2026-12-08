// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Easel Cloud Worker (cloud.easel.d-t-it.com): Google sign-in, the owner API, the guest API, the dashboard, the admin pages, the report
// form, and the hourly job. D1 (env.DB) holds accounts, sessions, canvases, comments (ciphertext), reports and the audit log; R2
// (env.BLOBS) holds ciphertext only. This origin never renders board content: guests read through the link page, which decrypts and hands
// boards to the cookie-less board host (decision c). docs/cloud-deploy.md has the bindings, secrets and routes.
import { ownerApi, guestApi } from "./api.mjs";
import { appParams, appToken, callback, startLogin, tokenAccount } from "./auth.mjs";
import { FAVICON } from "./brand.mjs";
import { LANGS, LANG_COOKIE, pick } from "./i18n.mjs";
import { scheduled } from "./lifecycle.mjs";
import { admin, consentLine, dashboard, legal, message, report } from "./pages.mjs";
import { ADMIN_JS, CSS, DASH_JS } from "./static.mjs";
import { LIMITS, err, esc, headers, json, redirect, setCookie } from "./util.mjs";

const STATIC = {
  "/static/cloud.css": [CSS, "text/css; charset=utf-8"],
  "/static/dash.js": [DASH_JS, "text/javascript; charset=utf-8"],
  "/static/admin.js": [ADMIN_JS, "text/javascript; charset=utf-8"],
  "/static/favicon.svg": [FAVICON, "image/svg+xml"],
};

export async function handle(req, env) {
  const url = new URL(req.url);
  const p = url.pathname;
  const m = req.method;
  const t = () => pick(req);

  if (STATIC[p] && m === "GET") return new Response(STATIC[p][0], { headers: headers({ "Content-Type": STATIC[p][1], "Cache-Control": "public, max-age=300" }, env) });
  if (p === "/" && m === "GET") return redirect("/dashboard", {}, env);
  // The language control: a saved choice (a language code only, a year), then back to the page it was picked on (a path on this host)
  if (p === "/lang" && m === "GET") {
    const to = url.searchParams.get("to") ?? "";
    const want = url.searchParams.get("next") ?? "";
    const next = /^\/(?![/\\])[^\s\\]*$/.test(want) && !want.startsWith("/lang") && !want.startsWith("/auth/") ? want : "/dashboard";
    if (!Object.hasOwn(LANGS, to)) return redirect(next, {}, env);
    return redirect(next, { "Set-Cookie": setCookie(LANG_COOKIE, to, 365 * 24 * 3600) }, env);
  }
  if (p === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: headers({ "Content-Type": "text/plain" }, env) });

  // ---- sign-in
  if (p === "/auth/google" && m === "GET") return startLogin(req, env, { next: url.searchParams.get("next") === "admin" ? "admin" : "dashboard" });
  if (p === "/auth/app" && m === "GET") {
    const app = appParams(url);
    if (!app) return message(env, t(), { title: t().loginFailed, body: t().loginFailedBody, status: 400 });
    return startLogin(req, env, { app });
  }
  if (p === "/auth/callback" && m === "GET")
    return callback(req, env, url, {
      onFail: (why, login, extra) => {
        const next = login?.next ?? "dashboard";
        const r = message(env, t(), { title: t().loginFailed, body: t().loginFailedBody, action: `<a class="btn acc" href="/auth/google?next=${esc(next)}">${esc(t().retry)}</a><a class="btn q" href="/${esc(next)}">${esc(t().backToCloud)}</a>`, after: next === "admin" ? "" : consentLine(t()), status: 400 });
        for (const [k, v] of Object.entries(extra ?? {})) r.headers.append(k, v);
        return r;
      },
    });
  // Easel's loopback could not finish (the code expired, the cloud was unreachable from it): it sends the browser here
  if (p === "/auth/app/failed" && m === "GET") return message(env, t(), { title: t().appFailed, body: t().appFailedBody });
  if (p === "/auth/app/done" && m === "GET") return message(env, t(), { title: t().appDone, body: t().appDoneBody });

  // ---- the owner's API (Bearer only) and the guests' API (link id only)
  if (p === "/api/app/token" && m === "POST") return appToken(req, env);
  if (p === "/api/config" && m === "GET") return json(200, { guestUrl: env.GUEST_URL ?? "https://easel.d-t-it.com/live/", contact: env.CONTACT ?? "hello@d-t-it.com", limits: { canvases: LIMITS.canvases, canvasBytes: LIMITS.canvasBytes, accountBytes: LIMITS.accountBytes, files: LIMITS.files } }, {}, env);
  if (p.startsWith("/api/")) {
    const a = await tokenAccount(req, env);
    if (!a) return err(401, "Sign in again");
    return ownerApi(req, env, a, p.slice(5).split("/").filter(Boolean));
  }
  if (p.startsWith("/g/")) return guestApi(req, env, p.slice(3).split("/").filter(Boolean));

  // ---- pages
  if (p === "/dashboard" || p.startsWith("/dashboard/")) return dashboard(req, env, url);
  if (p === "/admin" || p.startsWith("/admin/")) return admin(req, env, url);
  if (p === "/report" && (m === "GET" || m === "POST")) return report(req, env, url);
  if (p === "/privacy" && m === "GET") return legal(req, env, "privacy");
  if (p === "/terms" && m === "GET") return legal(req, env, "terms");
  return message(env, t(), { title: t().notFound, body: t().notFoundBody, status: 404 });
}

export default {
  async fetch(req, env) {
    try {
      return await handle(req, env);
    } catch (e) {
      console.log("error:", e?.stack ?? e);
      return err(500, "Something went wrong");
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(scheduled(env).then((r) => console.log("scheduled:", JSON.stringify(r))));
  },
};
