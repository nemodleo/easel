// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Live-share relay on Cloudflare: a Worker routes /live/ws/<room> to one Durable Object per room, which uses the WebSocket
// Hibernation API (no duration billed while nobody sends). Same protocol and decisions as relay/node.mjs (both use relay/core.mjs).
// Not deployed by this repo: see docs/live-share-deploy.md. Sockets carry their role in tags and attachments, so a woken object
// rebuilds everything from ctx.getWebSockets(); the owner token's hash and the next guest number are kept in storage. After Stop,
// storage holds only { endedAt } for ENDED_MS, so a guest who was away then is told it ended; an alarm clears it.
import { DurableObject } from "cloudflare:workers";

import { CLOSE, ENDED_MS, GRACE_MS, MAX_GUESTS } from "../server/live/proto.mjs";
import { away, back, fromGuest, fromOwner, hashToken, join, leave, parseConnect, welcome } from "./core.mjs";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/live/ws/")) return new Response("not found", { status: 404 });
    if (request.headers.get("Upgrade") !== "websocket") return new Response("expected a WebSocket", { status: 426 });
    const c = parseConnect(url.pathname + url.search);
    if (!c) return new Response("bad address", { status: 400 });
    return env.ROOMS.get(env.ROOMS.idFromName(c.room)).fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    // Pings are answered by Cloudflare without waking the object (free, and keeps idle connections open)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  owner() {
    return this.ctx.getWebSockets("owner")[0] ?? null;
  }
  guest(conn) {
    return this.ctx.getWebSockets(`g:${conn}`)[0] ?? null;
  }
  guests() {
    return this.ctx.getWebSockets("guest");
  }
  send(ws, data) {
    try {
      // bufferedAmount is not exposed on hibernatable sockets; Cloudflare buffers, and the owner side paces itself
      ws.send(data);
    } catch {
      /* closed */
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const c = parseConnect(url.pathname + url.search);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    if (!c) {
      this.ctx.acceptWebSocket(server, ["refused"]);
      server.close(CLOSE.NO_ROOM, "bad address");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (await this.ctx.storage.get("endedAt")) {
      this.ctx.acceptWebSocket(server, ["refused"]);
      server.close(CLOSE.ENDED, "room ended");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (c.as === "owner") {
      const h = await hashToken(c.token);
      const known = await this.ctx.storage.get("tokenHash");
      if (known && known !== h) {
        this.ctx.acceptWebSocket(server, ["refused"]);
        server.close(CLOSE.NO_ROOM, "not the owner");
        return new Response(null, { status: 101, webSocket: client });
      }
      if (!known) await this.ctx.storage.put({ tokenHash: h, next: 1 });
      const fresh = !known;
      const returning = !!(await this.ctx.storage.getAlarm());
      await this.ctx.storage.deleteAlarm();
      this.owner()?.close(1000, "replaced");
      this.ctx.acceptWebSocket(server, ["owner"]);
      server.serializeAttachment({ as: "owner" });
      this.send(server, welcome(this.env.GUEST_URL ?? "", fresh));
      for (const g of this.guests()) {
        this.send(server, join(g.deserializeAttachment().conn));
        if (returning) this.send(g, back());
      }
      return new Response(null, { status: 101, webSocket: client });
    }
    const known = await this.ctx.storage.get("tokenHash");
    if (!known) {
      this.ctx.acceptWebSocket(server, ["refused"]);
      server.close(CLOSE.NO_ROOM, "no such room");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (this.guests().length >= MAX_GUESTS) {
      this.ctx.acceptWebSocket(server, ["refused"]);
      server.close(CLOSE.FULL, "room full");
      return new Response(null, { status: 101, webSocket: client });
    }
    const conn = (await this.ctx.storage.get("next")) ?? 1;
    await this.ctx.storage.put("next", conn + 1);
    this.ctx.acceptWebSocket(server, ["guest", `g:${conn}`]);
    server.serializeAttachment({ as: "guest", conn });
    const o = this.owner();
    if (o) this.send(o, join(conn));
    else this.send(server, away());
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    if (typeof message === "string") return; // pings are handled by the auto-response
    const data = new Uint8Array(message);
    const a = ws.deserializeAttachment();
    if (a?.as === "owner") {
      const act = fromOwner(data);
      if (!act) return;
      if (act.bye) return this.end(CLOSE.ENDED, "owner ended", true);
      const g = this.guest(act.send ?? act.kick);
      if (!g) return;
      if (act.kick) g.close(CLOSE.LINK, "link changed");
      else this.send(g, act.data);
      return;
    }
    if (a?.as === "guest") {
      const out = fromGuest(a.conn, data);
      const o = this.owner();
      if (out && o) this.send(o, out);
    }
  }

  async webSocketClose(ws) {
    const a = ws.deserializeAttachment();
    if (a?.as === "guest") {
      const o = this.owner();
      if (o) this.send(o, leave(a.conn));
    } else if (a?.as === "owner" && !this.owner() && !(await this.ctx.storage.get("endedAt"))) {
      for (const g of this.guests()) this.send(g, away());
      await this.ctx.storage.setAlarm(Date.now() + GRACE_MS);
    }
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }

  /** The owner did not come back in time, or an ended room's memory ran out */
  async alarm() {
    const endedAt = await this.ctx.storage.get("endedAt");
    if (endedAt) {
      if (Date.now() >= endedAt + ENDED_MS) await this.ctx.storage.deleteAll();
      else await this.ctx.storage.setAlarm(endedAt + ENDED_MS);
      return;
    }
    if (!this.owner()) await this.end(CLOSE.GONE, "owner gone");
  }

  /** remember: the owner ended it (Stop), so late guests get ENDED instead of "no such room" */
  async end(code, reason, remember = false) {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(code, reason);
      } catch {
        /* already closed */
      }
    }
    await this.ctx.storage.deleteAll();
    if (remember) {
      const endedAt = Date.now();
      await this.ctx.storage.put("endedAt", endedAt);
      await this.ctx.storage.setAlarm(endedAt + ENDED_MS);
    }
  }
}
