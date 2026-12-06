// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// The owner's live-share controls, for the canvas page only: state (links included, so the Host must be local even for GET),
// start, stop, a new link for a role, opening or stopping the edit link, and a guest's Undo all. Never reachable by guests (inventory.mjs: owner).
import { originAllowed, readBody, sendJson } from "../index.mjs";

/** POSTs need the page's own Origin (like the one-click update): no other site and no plain script starts a room */
const fromPage = (req) => !!req.headers.origin && originAllowed(req.headers);

export function liveRoutes() {
  return [
    ["GET", "/api/live", async (req, res, url, ctx) => (originAllowed(req.headers) ? sendJson(res, 200, ctx.live?.state() ?? { status: "off", links: {}, guests: [] }) : sendJson(res, 403, { error: "Only the canvas page" }))],
    [
      "POST",
      "/api/live/start",
      async (req, res, url, ctx) => {
        if (!fromPage(req)) return sendJson(res, 403, { error: "Only the canvas page can start live share" });
        const b = await readBody(req);
        sendJson(res, 200, await ctx.live.start({ owner: b.owner }));
      },
    ],
    [
      "POST",
      "/api/live/stop",
      async (req, res, url, ctx) => {
        if (!fromPage(req)) return sendJson(res, 403, { error: "Only the canvas page can stop live share" });
        await readBody(req);
        sendJson(res, 200, ctx.live.stop());
      },
    ],
    [
      "POST",
      "/api/live/owner",
      async (req, res, url, ctx) => {
        if (!fromPage(req)) return sendJson(res, 403, { error: "Only the canvas page can change the name" });
        const b = await readBody(req);
        sendJson(res, 200, ctx.live.rename(b.owner));
      },
    ],
    [
      "POST",
      "/api/live/edit",
      async (req, res, url, ctx) => {
        if (!fromPage(req)) return sendJson(res, 403, { error: "Only the canvas page can open or stop editing" });
        const b = await readBody(req);
        sendJson(res, 200, await ctx.live.setEdit(String(b.state ?? "")));
      },
    ],
    // History › a guest's group › Undo all: every change of theirs still standing, as one step of the owner's
    [
      "POST",
      "/api/live/undo-guest",
      async (req, res, url, ctx) => {
        if (!fromPage(req)) return sendJson(res, 403, { error: "Only the canvas page can undo a guest's changes" });
        const b = await readBody(req);
        const r = await ctx.live.undoGuest(String(b.key ?? ""));
        ctx.broadcast({ type: "history-changed" });
        sendJson(res, 200, { ok: true, ...r });
      },
    ],
    [
      "POST",
      "/api/live/rotate",
      async (req, res, url, ctx) => {
        if (!fromPage(req)) return sendJson(res, 403, { error: "Only the canvas page can change a link" });
        const b = await readBody(req);
        sendJson(res, 200, await ctx.live.rotate(String(b.role ?? "")));
      },
    ],
  ];
}
