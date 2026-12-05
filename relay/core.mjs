// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// What a live-share relay decides, with no transport: the Node relay (relay/node.mjs) and the Cloudflare Durable Object
// (relay/worker.mjs) both call these, so they behave the same. A relay only moves frames; it never sees a key.
import { CLOSE, KIND, MAX_FRAME, ROOM_RE, frame, unframe } from "../server/live/proto.mjs";

export { CLOSE, KIND, MAX_FRAME, ROOM_RE };

/** /live/ws/<room>?as=owner&token=…  |  ?as=guest  → { room, as, token } or null */
export function parseConnect(url) {
  let u;
  try {
    u = new URL(url, "http://relay");
  } catch {
    return null;
  }
  const m = /^\/live\/ws\/([^/]+)$/.exec(u.pathname);
  if (!m || !ROOM_RE.test(m[1])) return null;
  const as = u.searchParams.get("as");
  if (as === "owner") {
    const token = u.searchParams.get("token") ?? "";
    return /^[A-Za-z0-9_-]{22}$/.test(token) ? { room: m[1], as, token } : null;
  }
  return as === "guest" ? { room: m[1], as } : null;
}

/** SHA-256 of the owner token, hex: the relay keeps only this */
export async function hashToken(token) {
  const d = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A frame from guest `conn`: what goes to the owner (the relay writes the conn id; a guest cannot speak for another), or null */
export function fromGuest(conn, data) {
  if (data.byteLength > MAX_FRAME) return null;
  const f = unframe(data);
  if (!f || (f.kind !== KIND.DATA && f.kind !== KIND.HELLO)) return null;
  return frame(f.kind, conn, f.payload);
}

/**
 * A frame from the owner: what to do. { send: conn, data } (DATA to one guest), { kick: conn } (close with CLOSE.LINK),
 * { bye: true } (end the room), or null (dropped)
 */
export function fromOwner(data) {
  if (data.byteLength > MAX_FRAME) return null;
  const f = unframe(data);
  if (!f) return null;
  if (f.kind === KIND.DATA && f.conn > 0) return { send: f.conn, data: data instanceof Uint8Array ? data : new Uint8Array(data) };
  if (f.kind === KIND.KICK && f.conn > 0) return { kick: f.conn };
  if (f.kind === KIND.BYE) return { bye: true };
  return null;
}

export const join = (conn) => frame(KIND.JOIN, conn);
export const leave = (conn) => frame(KIND.LEAVE, conn);
export const away = () => frame(KIND.AWAY);
export const back = () => frame(KIND.BACK);
/** fresh: the relay had no room for this owner (it restarted, or the room timed out), so none of the owner's earlier guests are here */
export const welcome = (guestUrl, fresh = false) => frame(KIND.WELCOME, 0, new TextEncoder().encode(JSON.stringify({ guestUrl, fresh })));
/** A guest whose socket has more than this queued is too slow: it is closed rather than letting the relay buffer without bound */
export const SLOW_BYTES = 8 * MAX_FRAME;
