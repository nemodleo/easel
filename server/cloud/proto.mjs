// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Easel Cloud links and encryption, shared by the owner's Easel (server/cloud/client.mjs), the cloud Worker (cloud/src) and the link page
// (copied next to the shell as cloud-proto.js by tools/live-build.mjs) and the cloud dashboard (committed as cloud/public/static/js/proto.js;
// test/cloud-layout.test.mjs fails until that copy equals this file). Plain ESM with Web Crypto only.
//
// One link family with live share, the type explicit in the fragment so neither can be taken for the other:
//   live share:  https://<link page>#<room 16>.<secret 22>
//   cloud view:  https://<link page>#c.<id 16>.<secret 22>
//   cloud comment: https://<link page>#c.<id 16>.<secret 22>.<write 22>
// The secret never leaves the fragment: browsers do not send it, the Worker never sees it. It derives the content key (HKDF, salted with
// the canvas id and a cloud-only label, so a live-share secret can never open cloud data or the other way round). The write ticket is
// what lets a comment link post: the Worker keeps only its SHA-256 and checks it; a view link has none, so it can read but not post.
// Every blob is AES-GCM-256 with a fresh 12-byte IV and an AAD that names the canvas, the upload version and the file index (or the
// comment box), so the Worker cannot move a blob from one place to another without decryption failing.
export const CLOUD_ID_RE = /^[A-Za-z0-9_-]{16}$/;
export const SECRET_RE = /^[A-Za-z0-9_-]{22}$/;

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
export const randomId = (bytes = 12) => b64u(randomBytes(bytes));

export function cloudFragment(id, secret, write = null) {
  return `c.${id}.${b64u(secret)}${write ? `.${b64u(write)}` : ""}`;
}
/** "#c.<id>.<secret>[.<write>]" → { id, secret, write, role } or null (a live-share fragment is null here) */
export function parseCloudFragment(hash) {
  const m = /^#?c\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{22})(?:\.([A-Za-z0-9_-]{22}))?$/.exec(String(hash ?? ""));
  if (!m) return null;
  return { id: m[1], secret: unb64u(m[2]), write: m[3] ? unb64u(m[3]) : null, role: m[3] ? "comment" : "view" };
}

export async function deriveCloud(secret, id) {
  const base = await subtle().importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt: enc.encode(`easel-cloud:${id}`), info: enc.encode("cloud enc v1") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export const fileAad = (id, version, n) => `easel-cloud:${id}:${version}:${n}`;
export const commentAad = (id) => `easel-cloud:${id}:comment`;

export async function sealBytes(key, aad, plain) {
  const iv = randomBytes(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, plain));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}
/** Throws unless sealed with this key and AAD */
export async function openBytes(key, aad, data) {
  const u = data instanceof Uint8Array ? data : new Uint8Array(data);
  return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: u.subarray(0, 12), additionalData: enc.encode(aad) }, key, u.subarray(12)));
}
export const sealJson = (key, aad, v) => sealBytes(key, aad, enc.encode(JSON.stringify(v)));
export const openJson = async (key, aad, data) => JSON.parse(dec.decode(await openBytes(key, aad, data)));

/** Ciphertext size for a plaintext of n bytes (IV + GCM tag) */
export const sealedSize = (n) => n + 12 + 16;

export async function sha256Hex(bytes) {
  const h = new Uint8Array(await subtle().digest("SHA-256", typeof bytes === "string" ? enc.encode(bytes) : bytes));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** What the Worker stores for a comment link's write ticket */
export const writeHash = (write) => sha256Hex(write);
