// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Live share, the owner's side: one outbound WebSocket to the relay, one link (and key) per role, guests' frames opened with the
// key of the link they came by, their requests answered by the allow-list dispatcher (dispatch.mjs), a few canvas events and the
// people's cursors passed on. Everything here is in memory: closing Easel or pressing Stop ends the room; links never touch disk.
import { promisify } from "node:util";
import zlib from "node:zlib";

import { WebSocket } from "ws";

import { dispatch, guestEvent } from "./dispatch.mjs";
import { createGuestEdits } from "./guestEdit.mjs";
import { CHUNK, CLOSE, KIND, b64u, deriveLink, frame, linkFragment, open, randomBytes, seal, untext, unframe } from "./proto.mjs";
import { cleanViewport, viewRate } from "./viewport.mjs";

/** Where owners connect when nothing else is configured: the production relay (see docs/live-share-deploy.md) */
export const DEFAULT_RELAY = "wss://easel.d-t-it.com/live/ws";
/** Roles a link can carry: view < comment < edit (each includes the ones before). The edit link exists only once the owner opens it */
export const ROLES = ["view", "comment", "edit"];
export const LIMITS = {
  /** Requests a guest may have in flight; more wait in a queue of QUEUE, beyond that 429 */
  concurrent: 8,
  queue: 64,
  /** Token bucket per guest: requests per second and burst */
  rate: 50,
  burst: 100,
  /** Cursor updates per second per guest (more are dropped) */
  presence: 20,
  /** Bytes the relay socket may hold before the owner waits */
  buffered: 4 * 1024 * 1024,
  /** A request body (comments) */
  body: 64 * 1024,
  /** Owner start: how long to wait for the relay's welcome */
  connectMs: 6000,
  /** A guest that says nothing after HELLO this long is dropped */
  helloMs: 10000,
};
/** Guest cursor and avatar colours, by order of arrival (the owner is the selection blue) */
export const COLORS = ["#7a5af8", "#0e9384", "#c11574", "#b54708", "#155eef", "#4e5ba6", "#099250", "#dd2590"];

/** Text the owner deflates before sealing (images, fonts and other packed formats go as they are) */
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml|manifest\+json)|image\/svg\+xml)/i;
/** Smaller bodies are not worth a compressed frame */
const COMPRESS_MIN = 1024;
const deflate = promisify(zlib.deflateRaw);

const cleanName = (s) =>
  String(s ?? "")
    .replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, "")
    .trim()
    .slice(0, 40);

/**
 * ctx: the app server's context (store, broadcast, …). relay: wss URL of the relay (…/live/ws). WS: WebSocket class (tests).
 * The app sees changes as { type: "live" } (read GET /api/live) and { type: "live-presence", peers } on its own socket.
 */
export function createLive(ctx, { relay = DEFAULT_RELAY, WS = WebSocket, limits = LIMITS } = {}) {
  let st = fresh();
  function fresh() {
    return { status: "off", error: null, room: null, token: null, links: {}, guestUrl: null, guests: new Map(), owner: "", sock: null, retry: 0, timer: null, ownerCursor: null, ownerSel: null, ownerView: null, reconnecting: false, edit: "off" };
  }
  // edit: "off" (no edit link yet: every room starts so), "on", or "paused" (the link stays, its guests keep view and comment)
  const notify = () => ctx.broadcast({ type: "live" });
  /** Each guest's changes, for their own undo and the owner's Undo all (kept until the room ends) */
  const edits = createGuestEdits(ctx, { onEdited: (e) => edited(e) });
  const editing = (g) => g.link?.role === "edit" && st.edit === "on";

  /** One link per role: a 16-byte secret only ever in the link's fragment, its key and the id the relay sees */
  async function makeLink(role) {
    const secret = randomBytes(16);
    const { key, linkId } = await deriveLink(secret, st.room);
    st.links[role] = { role, secret, key, linkId };
  }
  const linkById = (id) => Object.values(st.links).find((l) => l.linkId === id) ?? null;
  const linkUrl = (role) => (st.guestUrl && st.links[role] ? `${st.guestUrl}#${linkFragment(st.room, st.links[role].secret)}` : null);

  function publicState() {
    return {
      status: st.status,
      error: st.error,
      /** On, but the relay connection dropped: guests see the last state until it is back */
      reconnecting: st.status === "on" && st.reconnecting,
      relay,
      links: st.status === "on" ? Object.fromEntries(ROLES.map((r) => [r, linkUrl(r)])) : {},
      edit: st.status === "on" ? st.edit : "off",
      guests: [...st.guests.values()].filter((g) => g.link && g.name).map((g) => ({ id: g.conn, name: g.name, role: g.link.role, color: g.color })),
    };
  }

  async function sendTo(g, hdr, body) {
    if (!st.sock || st.sock.readyState !== 1 || !g.link) return;
    const ct = await seal(g.link.key, st.room, "o2g", hdr, body);
    while (st.sock && st.sock.bufferedAmount > limits.buffered) await new Promise((r) => setTimeout(r, 10));
    st.sock?.send(frame(KIND.DATA, g.conn, ct));
  }
  const ready = () => [...st.guests.values()].filter((g) => g.link);
  const people = () => [
    { id: 0, name: st.owner || "", owner: true, color: "owner" },
    ...ready()
      .filter((g) => g.name)
      .map((g) => ({ id: g.conn, name: g.name, role: g.link.role, color: g.color })),
  ];
  /** Page ids board.json has, read at most once a second (viewports name a page; one that does not exist is refused) */
  let pagesAt = 0;
  let pagesSet = new Set();
  async function pageIds() {
    if (Date.now() - pagesAt > 1000) {
      const b = await ctx.store.readBoard().catch(() => null);
      pagesSet = new Set((b?.pages ?? []).map((p) => p?.id).filter((id) => typeof id === "string"));
      pagesAt = Date.now();
    }
    return pagesSet;
  }
  const sendPeople = () => {
    for (const g of ready()) void sendTo(g, { t: "people", people: people() });
    notify();
  };

  let presTimer = null;
  /** Cursors go out at most every 50 ms, batched (Cloudflare bills incoming messages; batching keeps both sides cheap) */
  function schedulePresence() {
    if (presTimer) return;
    presTimer = setTimeout(() => {
      presTimer = null;
      const peers = ready()
        .filter((g) => g.name && g.cursor)
        .map((g) => ({ id: g.conn, name: g.name, color: g.color, ...g.cursor }));
      // What each editing person has selected: "(name) is editing" around that element on everyone else's canvas
      const sels = ready()
        .filter((g) => g.name && g.sel && editing(g))
        .map((g) => ({ id: g.conn, name: g.name, color: g.color, ...g.sel }));
      // What each person is looking at (checked on the way in): anyone may follow anyone, the owner included
      const vps = ready()
        .filter((g) => g.name && g.view)
        .map((g) => ({ id: g.conn, name: g.name, color: g.color, ...g.view }));
      ctx.broadcast({ type: "live-presence", peers, sels, vps });
      const all = st.ownerCursor ? [{ id: 0, name: st.owner, color: "owner", ...st.ownerCursor }, ...peers] : peers;
      const allSels = st.ownerSel && st.edit === "on" ? [{ id: 0, name: st.owner, color: "owner", ...st.ownerSel }, ...sels] : sels;
      const allVps = st.ownerView ? [{ id: 0, name: st.owner, color: "owner", ...st.ownerView }, ...vps] : vps;
      for (const g of ready()) void sendTo(g, { t: "pres", peers: all.filter((p) => p.id !== g.conn), sels: allSels.filter((p) => p.id !== g.conn), vps: allVps.filter((p) => p.id !== g.conn) });
    }, 50);
    presTimer.unref?.();
  }

  /** Guest requests: a token bucket, at most `concurrent` in flight, a short queue, then 429 */
  function admit(g) {
    const now = Date.now();
    g.tokens = Math.min(limits.burst, g.tokens + ((now - g.at) / 1000) * limits.rate);
    g.at = now;
    if (g.tokens < 1) return false;
    g.tokens -= 1;
    return true;
  }
  async function runRequest(g, hdr, body, queued = false) {
    // A queued request was admitted when it arrived: it is not charged again (and so always runs, keeping the queue moving)
    if (!queued && !admit(g)) return reply(g, hdr.id, { status: 429, type: "text/plain", body: new TextEncoder().encode("slow down") });
    if (!queued && g.inflight >= limits.concurrent) {
      if (g.queue.length >= limits.queue) return reply(g, hdr.id, { status: 429, type: "text/plain", body: new TextEncoder().encode("too many requests") });
      return void g.queue.push([hdr, body]);
    }
    g.inflight++;
    try {
      const guest = {
        role: g.link.role,
        name: g.name,
        key: `${g.link.linkId}:${g.conn}`,
        color: g.color,
        editing: editing(g),
        edits,
        select: (sel) => {
          g.sel = sel;
          schedulePresence();
        },
        /** What this guest is looking at (any role): checked here, passed on with the cursors, never written */
        pages: pageIds,
        view: (v) => {
          if (!g.viewRate()) return false;
          g.view = v;
          schedulePresence();
          return true;
        },
      };
      const res = await dispatch(ctx, guest, { m: hdr.m, p: hdr.p, body: body.length > limits.body ? null : body, tooBig: body.length > limits.body });
      await reply(g, hdr.id, res);
    } catch (e) {
      await reply(g, hdr.id, { status: 500, type: "text/plain", body: new TextEncoder().encode("error") });
      if (process.env.EASEL_DEBUG) console.error(e);
    } finally {
      g.inflight--;
      const next = g.queue.shift();
      if (next) void runRequest(g, ...next, true);
    }
  }
  async function reply(g, id, res) {
    let body = res.body ?? new Uint8Array(0);
    // Text is deflated before it is sealed (sealed bytes do not compress): the guest shell inflates it once all chunks are in
    let z;
    if (body.length >= COMPRESS_MIN && COMPRESSIBLE.test(res.type ?? "")) {
      const packed = await deflate(body);
      if (packed.length < body.length) (body = new Uint8Array(packed.buffer, packed.byteOffset, packed.length)), (z = "deflate-raw");
    }
    for (let off = 0, seq = 0; off < body.length || seq === 0; off += CHUNK, seq++) {
      await sendTo(g, { t: "res", id, status: res.status, type: res.type, size: body.length, ...(z && { z }), seq, last: off + CHUNK >= body.length }, body.subarray(off, off + CHUNK));
    }
  }

  async function onGuestFrame(f) {
    const g = st.guests.get(f.conn);
    if (f.kind === KIND.JOIN) {
      if (g) return; // the relay lists who is still here after we reconnect: they keep their link and name
      const n = st.guests.size;
      const entry = { conn: f.conn, link: null, name: "", color: COLORS[n % COLORS.length], cursor: null, tokens: limits.burst, at: Date.now(), inflight: 0, queue: [], pres: { n: 0, t: 0 }, view: null, viewRate: viewRate() };
      entry.helloTimer = setTimeout(() => !entry.link && kick(f.conn), limits.helloMs);
      entry.helloTimer.unref?.();
      st.guests.set(f.conn, entry);
      return;
    }
    if (!g) return;
    if (f.kind === KIND.LEAVE) {
      clearTimeout(g.helloTimer);
      st.guests.delete(f.conn);
      if (g.link) {
        sendPeople();
        schedulePresence();
      }
      return;
    }
    if (f.kind === KIND.HELLO) {
      const link = linkById(untext(f.payload));
      if (!link) return kick(f.conn);
      g.link = link;
      clearTimeout(g.helloTimer);
      await sendTo(g, { t: "hello", role: link.role, owner: st.owner, title: (await ctx.store.readBoard().catch(() => ({}))).title ?? "", you: { id: g.conn, color: g.color } });
      await sendTo(g, { t: "people", people: people() });
      return;
    }
    if (f.kind !== KIND.DATA || !g.link) return;
    let msg;
    try {
      msg = await open(g.link.key, st.room, "g2o", f.payload);
    } catch {
      return; // not sealed with this guest's link key: dropped
    }
    const h = msg.hdr ?? {};
    if (h.t === "req" && Number.isInteger(h.id)) return runRequest(g, h, msg.body);
    if (h.t === "join") {
      const name = cleanName(h.name);
      if (!name) return;
      g.name = name;
      return sendPeople();
    }
    if (h.t === "pres") {
      const now = Date.now();
      if (now - g.pres.t > 1000) g.pres = { n: 0, t: now };
      if (++g.pres.n > limits.presence) return;
      g.cursor = h.at && Number.isFinite(h.at.x) && Number.isFinite(h.at.y) ? { x: Math.round(h.at.x), y: Math.round(h.at.y) } : null;
      schedulePresence();
    }
  }

  /** An element changed (by a guest, or by the owner in the app): people who have it selected hear who changed it */
  function edited({ file, path, name, key }) {
    if (st.status !== "on") return;
    const by = key ? (ready().find((g) => `${g.link.linkId}:${g.conn}` === key)?.conn ?? -1) : 0;
    ctx.broadcast({ type: "live-edited", file, path, name, guest: !!key });
    for (const g of ready()) if (g.conn !== by) void sendTo(g, { t: "ev", ev: { type: "live-edited", file, path, name } });
  }
  /** Tells the edit link's guests whether they can edit now */
  function sendEditState() {
    for (const g of ready()) if (g.link.role === "edit") void sendTo(g, { t: "ev", ev: { type: "live-edit", editing: st.edit === "on" } });
  }

  function kick(conn) {
    st.guests.delete(conn);
    if (st.sock?.readyState === 1) st.sock.send(frame(KIND.KICK, conn));
  }

  /** Opens (or reopens) the relay socket. Resolves once the relay welcomed us, rejects when it cannot be reached */
  function connect() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const sock = new WS(`${relay}/${st.room}?as=owner&token=${st.token}`);
      sock.binaryType = "nodebuffer";
      st.sock = sock;
      const fail = (why) => {
        if (settled) return;
        settled = true;
        clearTimeout(t);
        try {
          sock.terminate?.() ?? sock.close();
        } catch {
          /* gone */
        }
        reject(new Error(why));
      };
      const t = setTimeout(() => fail("The live share relay did not answer"), limits.connectMs);
      sock.on("error", (e) => fail(e?.message || "The live share relay cannot be reached"));
      sock.on("message", (data) => {
        const f = unframe(new Uint8Array(data));
        if (!f) return;
        if (f.kind === KIND.WELCOME) {
          let url = "";
          let freshRoom = false;
          try {
            const w = JSON.parse(untext(f.payload));
            url = w.guestUrl ?? "";
            freshRoom = w.fresh === true;
          } catch {
            /* none */
          }
          // Back on a relay that had to make the room anew (it restarted, or we were away past the grace period): the guests we knew
          // are not on it; they come back as new connections, and their old entries would be ghosts in the people list
          if (freshRoom && st.guests.size) {
            for (const g of st.guests.values()) clearTimeout(g.helloTimer);
            st.guests.clear();
            sendPeople();
            schedulePresence();
          }
          // Links must point at https, or at a loopback page for a local relay
          st.guestUrl = /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//.test(url) ? url : null;
          if (!settled) {
            settled = true;
            clearTimeout(t);
            if (!st.guestUrl) return reject(new Error("The relay did not say where guests open links"));
            resolve();
          }
          return;
        }
        void onGuestFrame(f).catch(() => {});
      });
      sock.on("close", (code) => {
        if (!settled) return fail(`The live share relay closed the connection (${code})`);
        if (st.sock !== sock || st.status !== "on") return;
        // Dropped: try again (the relay keeps the room for 30 s and tells guests to wait; after that they keep the last state and retry)
        st.sock = null;
        if (!st.reconnecting) (st.reconnecting = true), notify();
        const wait = Math.min(30000, 1000 * 2 ** st.retry++);
        st.timer = setTimeout(() => {
          if (st.status !== "on") return;
          connect().then(
            () => {
              st.retry = 0;
              st.reconnecting = false;
              notify();
            },
            () => {},
          );
        }, wait);
        st.timer.unref?.();
      });
    });
  }

  return {
    state: publicState,
    /** Starts a room (or returns the one that is on). owner: the name guests see */
    async start({ owner } = {}) {
      if (st.status === "on" || st.status === "connecting") return publicState();
      st = fresh();
      st.status = "connecting";
      st.owner = cleanName(owner);
      st.room = b64u(randomBytes(12));
      st.token = b64u(randomBytes(16));
      edits.clear();
      // The edit link is made only when the owner opens editing (after a confirmation), for each room anew
      for (const r of ["view", "comment"]) await makeLink(r);
      notify();
      try {
        await connect();
        st.status = "on";
      } catch (e) {
        st = { ...fresh(), status: "unavailable", error: String(e.message ?? e) };
      }
      notify();
      return publicState();
    },
    /** Ends the room: every guest sees "ended" at once */
    stop() {
      if (st.sock?.readyState === 1) st.sock.send(frame(KIND.BYE));
      const s = st.sock;
      clearTimeout(st.timer);
      st = fresh();
      st.sock = null;
      edits.clear();
      try {
        s?.close(1000, "stopped");
      } catch {
        /* gone */
      }
      ctx.broadcast({ type: "live-presence", peers: [] });
      notify();
      return publicState();
    },
    /** The name guests see, changed while on: they get it in the next people list (the shell and canvas take the owner's entry) */
    rename(owner) {
      const name = cleanName(owner);
      if (st.status === "on" && name !== st.owner) {
        st.owner = name;
        sendPeople();
      }
      return publicState();
    },
    /** A new link for this role: the old one stops working now and the guests who came by it are closed */
    async rotate(role) {
      if (st.status !== "on" || !ROLES.includes(role) || !st.links[role]) return publicState();
      const old = st.links[role];
      await makeLink(role);
      for (const g of [...st.guests.values()]) if (g.link === old) kick(g.conn);
      sendPeople();
      return publicState();
    },
    /** Editing for the edit link: "on" opens it (the first time, the link is made), "paused" stops it: guests who came by it stay and keep
     *  view and comment, their edit tools go until it is on again */
    async setEdit(state) {
      if (st.status !== "on" || !["on", "paused"].includes(state)) return publicState();
      if (st.edit === "off" && state === "paused") return publicState();
      if (state === "on" && !st.links.edit) await makeLink("edit");
      st.edit = state;
      if (state !== "on") for (const g of st.guests.values()) g.sel = null;
      sendEditState();
      sendPeople();
      schedulePresence();
      return publicState();
    },
    /** The owner's Undo all for one guest (History) */
    undoGuest: (key) => edits.undoAll(key),
    /** Guests' changes still standing, per guest (History groups them) */
    guestGroups: () => edits.groups(),
    /** The name guests see for the owner */
    ownerName: () => st.owner,
    /** An element the owner changed in the app (routes.mjs /api/edit): guests who have it selected hear it */
    edited: (e) => edited({ ...e, name: st.owner, key: null }),
    /** The owner's selected element ({ file, path } or null), from the app's socket */
    ownerSelect(sel) {
      if (st.status !== "on") return;
      const ok = sel && typeof sel.file === "string" && sel.file.length <= 200 && typeof sel.path === "string" && /^(\d{1,4}(\/\d{1,4}){0,63})?$/.test(sel.path);
      st.ownerSel = ok ? { file: sel.file, path: sel.path } : null;
      schedulePresence();
    },
    /** A canvas event: passed on (filtered, see dispatch.mjs guestEvent) to every guest */
    forward(msg) {
      if (st.status !== "on") return;
      const ev = guestEvent(msg);
      if (ev) for (const g of ready()) void sendTo(g, { t: "ev", ev });
    },
    /** The owner's own cursor on the canvas (world coordinates), from the app's socket; null when it leaves the canvas */
    ownerCursor(at) {
      if (st.status !== "on") return;
      st.ownerCursor = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { x: Math.round(at.x), y: Math.round(at.y) } : null;
      schedulePresence();
    },
    /** What the owner is looking at ({ x, y, zoom, w, h, page } or null), from the app's socket: checked like a guest's */
    async ownerView(v) {
      if (st.status !== "on") return;
      const room = st.room;
      const clean = v == null ? null : cleanViewport(v, await pageIds());
      if (st.status !== "on" || st.room !== room || (v != null && !clean)) return;
      st.ownerView = clean;
      schedulePresence();
    },
    close() {
      if (st.status === "on") this.stop();
    },
    /** Tests: the guest frames' close codes */
    CLOSE,
  };
}
