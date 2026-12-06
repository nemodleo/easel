// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// The owner's Easel Cloud controls, for the canvas page only (inventory.mjs: owner): the state (links included, so even GET needs the
// page's own origin), sign-in and out, Request Cloud, upload, re-upload on save, take down, restore, delete, new links, pull comments,
// and the dashboard address (with this machine's link keys in its fragment). Never reachable by live-share guests.
import { originAllowed, readBody, sendJson } from "../index.mjs";

const fromPage = (req) => !!req.headers.origin && originAllowed(req.headers);
const OFF = { status: "signed-out", account: null, canvas: null, links: null, upload: { phase: "idle" } };

/** [path, handler(ctx, body)] for POST /api/cloud/<path>: every one needs the page's Origin */
const ACTIONS = [
  ["refresh", (c) => c.refresh()],
  ["signin", (c) => c.signIn()],
  ["signin/cancel", (c) => c.cancelSignIn()],
  ["signout", (c) => c.signOut()],
  ["request", (c) => c.request()],
  ["upload", async (c, b) => (await c.upload({ owner: b.owner, auto: b.auto }), c.state())],
  ["auto", (c, b) => c.setAuto(!!b.on)],
  ["takedown", (c) => c.takeDown()],
  ["restore", (c) => c.restore()],
  ["delete", (c) => c.deleteNow()],
  ["rotate", async (c, b) => (await c.rotate({ owner: b.owner }), c.state())],
  ["pull", async (c) => (await c.pull(), c.state())],
  ["dashboard", async (c) => ({ url: await c.dashboardUrl() })],
  ["estimate", (c) => c.estimate()],
];

export function cloudRoutes() {
  return [
    ["GET", "/api/cloud", async (req, res, url, ctx) => (originAllowed(req.headers) ? sendJson(res, 200, ctx.cloud?.state() ?? OFF) : sendJson(res, 403, { error: "Only the canvas page" }))],
    ...ACTIONS.map(([p, fn]) => [
      "POST",
      `/api/cloud/${p}`,
      async (req, res, url, ctx) => {
        if (!fromPage(req)) return sendJson(res, 403, { error: "Only the canvas page can use Easel Cloud" });
        if (!ctx.cloud) return sendJson(res, 503, { error: "Easel Cloud is not available" });
        const b = await readBody(req, 16 * 1024);
        try {
          sendJson(res, 200, await fn(ctx.cloud, b ?? {}));
        } catch (e) {
          sendJson(res, e.status && e.status < 600 ? e.status : 502, { error: String(e.message ?? e), why: e.why ?? null, ...(e.data ? { detail: e.data } : {}) });
        }
      },
    ]),
  ];
}
