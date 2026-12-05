// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Live share wire protocol, shared by the owner's connector (server/live/live.mjs), the relays (relay/) and the guest shell
// (copied next to it by the build). Plain ESM with Web Crypto only, so it runs in Node 20+, Workers and browsers unchanged.
//
// Wire frame, what the relay sees:  [kind u8][conn u32 big-endian][payload]
//   DATA     1  payload = iv(12) ‖ AES-GCM-256(plaintext), AAD "easel-live:<room>:<g2o|o2g>"; owner→relay: conn = the guest
//   JOIN     2  relay→owner: a guest connected (no payload)
//   LEAVE    3  relay→owner: a guest left
//   HELLO    4  guest→relay→owner: payload = link id (ascii, clear): which link key opens this guest's frames
//   BYE      5  owner→relay: the owner ended the room; every guest is closed with CLOSE.ENDED (and drops what it saw)
//   (an owner that stays away past the grace period closes guests with CLOSE.GONE instead: they keep the last view and retry)
//   KICK     6  owner→relay: close guest `conn` with CLOSE.LINK (unknown or rotated link)
//   WELCOME  7  relay→owner: payload = JSON {guestUrl}: where guests open links on this relay
//   AWAY     8  relay→guest: the owner's connection dropped; the room waits GRACE_MS for it
//   BACK     9  relay→guest: the owner is back
// Plaintext inside DATA: [header length u32][header JSON][body bytes]
export const KIND = { DATA: 1, JOIN: 2, LEAVE: 3, HELLO: 4, BYE: 5, KICK: 6, WELCOME: 7, AWAY: 8, BACK: 9 };
/** WebSocket close codes the guest page tells apart */
export const CLOSE = { ENDED: 4001, GONE: 4002, LINK: 4003, NO_ROOM: 4004, FULL: 4005, SLOW: 4008 };
/** Largest wire frame either side accepts (Cloudflare takes up to 32 MiB; we stay far below) */
export const MAX_FRAME = 1 << 20;
/** Body bytes per DATA frame */
export const CHUNK = 256 * 1024;
/** How long a room waits for an owner whose connection dropped without BYE */
export const GRACE_MS = 30000;
/** How long the relay remembers that a room was ended (its id and when, nothing else), so a guest who was away at the time gets ENDED */
export const ENDED_MS = 24 * 60 * 60 * 1000;
export const MAX_GUESTS = 20;
/** Room ids: 12 random bytes, base64url (16 characters) */
export const ROOM_RE = /^[A-Za-z0-9_-]{16}$/;

const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

export const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

export function b64u(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unb64u(s) {
  const b = atob(String(s).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

/** A link: https://<guest page>#<room>.<secret>. Both parts base64url, so "." cannot occur in them */
export function linkFragment(room, secret) {
  return `${room}.${b64u(secret)}`;
}
export function parseFragment(hash) {
  const m = /^#?([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{22})$/.exec(String(hash ?? ""));
  return m ? { room: m[1], secret: unb64u(m[2]) } : null;
}

/** secret (16 bytes, only ever in the fragment) → { key: AES-GCM-256, linkId: 16 hex characters the relay may see } */
export async function deriveLink(secret, room) {
  const base = await subtle().importKey("raw", secret, "HKDF", false, ["deriveKey", "deriveBits"]);
  const salt = enc.encode(`easel-live:${room}`);
  const key = await subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: enc.encode("enc v1") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const bits = new Uint8Array(await subtle().deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: enc.encode("link id v1") }, base, 64));
  return { key, linkId: [...bits].map((b) => b.toString(16).padStart(2, "0")).join("") };
}

export function frame(kind, conn = 0, payload = new Uint8Array(0)) {
  const out = new Uint8Array(5 + payload.length);
  out[0] = kind;
  new DataView(out.buffer).setUint32(1, conn >>> 0);
  out.set(payload, 5);
  return out;
}
export function unframe(data) {
  const u = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (u.length < 5) return null;
  return { kind: u[0], conn: new DataView(u.buffer, u.byteOffset, u.byteLength).getUint32(1), payload: u.subarray(5) };
}
export const text = (s) => enc.encode(s);
export const untext = (b) => dec.decode(b);

/** dir: "g2o" (guest to owner) or "o2g". The AAD binds a frame to its room and direction */
export async function seal(key, room, dir, hdr, body = new Uint8Array(0)) {
  const h = enc.encode(JSON.stringify(hdr));
  const plain = new Uint8Array(4 + h.length + body.length);
  new DataView(plain.buffer).setUint32(0, h.length);
  plain.set(h, 4);
  plain.set(body, 4 + h.length);
  const iv = randomBytes(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(`easel-live:${room}:${dir}`) }, key, plain));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}
/** Throws when the frame was not sealed with this key, for this room and direction */
export async function open(key, room, dir, data) {
  const plain = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: data.subarray(0, 12), additionalData: enc.encode(`easel-live:${room}:${dir}`) }, key, data.subarray(12)));
  const n = new DataView(plain.buffer).getUint32(0);
  if (n > plain.length - 4) throw new Error("bad header length");
  return { hdr: JSON.parse(dec.decode(plain.subarray(4, 4 + n))), body: plain.subarray(4 + n) };
}
