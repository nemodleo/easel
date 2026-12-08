// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Easel Cloud, the owner's side: sign-in (the browser opens the cloud's Google sign-in; it comes back to a one-off listener on 127.0.0.1
// with a one-time code, exchanged with this side's PKCE verifier), the API token and the canvases' link keys in the user's config folder
// (~/.easel/cloud.json, 0600, never the project folder), uploads (bundle → AES-GCM per file → PUT per file → commit), re-upload after 30 s
// of quiet while "re-upload on save" is on, guest comments pulled into comments.json on open, take down / restore / delete, new links.
// The cloud only ever gets ciphertext and the canvas name (decision b).
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";

import { cloudBundle } from "../export.mjs";
import { projectName } from "../fsutil.mjs";
import { easelHome } from "../registry.mjs";
import { readComments, writeComments } from "../routes.mjs";
import { b64u, cloudFragment, commentAad, deriveCloud, fileAad, openJson, randomBytes, sealBytes, sealedSize, unb64u, writeHash } from "./proto.mjs";

export const DEFAULT_CLOUD = "https://cloud.easel.d-t-it.com";
export const QUIET_MS = 30000;
const LOGIN_MS = 10 * 60 * 1000;
const PARALLEL = 4;
/** How long one request to the cloud may take, and one file's PUT before its size is counted in; how often a file is tried */
const REQUEST_MS = 60_000;
const PUT_MS = 30_000;
const PUT_TRIES = 3;
const MIME = { ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".txt": "text/plain; charset=utf-8" };

const cleanName = (s, n = 40) =>
  String(s ?? "")
    .replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, "")
    .trim()
    .slice(0, n);

function openBrowser(url) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try {
    spawn(cmd, args, { stdio: "ignore", detached: true }).unref();
  } catch {
    /* the popover shows the address to open by hand */
  }
}

/** The config file: one entry per cloud address, the token and, per account email, each design folder's canvas and link keys */
export function configStore(home = easelHome()) {
  const file = path.join(home, "cloud.json");
  return {
    file,
    async read() {
      try {
        return JSON.parse(await fs.readFile(file, "utf8"));
      } catch {
        return {};
      }
    },
    async write(v) {
      await fs.mkdir(home, { recursive: true, mode: 0o700 });
      const tmp = `${file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(v, null, 2), { mode: 0o600 });
      await fs.chmod(tmp, 0o600);
      await fs.rename(tmp, file);
    },
  };
}

/**
 * ctx: the app server's context. api: the cloud's address. open: how a URL is opened in the browser (tests pass their own).
 * The app reads GET /api/cloud and hears { type: "cloud" } when it changes.
 */
// Tests that run Easel as its own process: EASEL_CLOUD_NO_OPEN keeps sign-in from opening the system browser (the popover's
// "open the sign-in page again" link and GET /api/cloud carry the address), EASEL_CLOUD_QUIET_MS shortens the 30 s re-upload wait
const envOpen = process.env.EASEL_CLOUD_NO_OPEN ? () => {} : openBrowser;
const envQuiet = Number(process.env.EASEL_CLOUD_QUIET_MS) > 0 ? Number(process.env.EASEL_CLOUD_QUIET_MS) : QUIET_MS;
export function createCloud(ctx, { api = DEFAULT_CLOUD, home, open = envOpen, quietMs = envQuiet, fetchImpl = (...a) => fetch(...a), requestMs = REQUEST_MS, putMs = PUT_MS } = {}) {
  api = api.replace(/\/+$/, "");
  const cfg = configStore(home);
  const notify = () => ctx.broadcast({ type: "cloud" });
  let dirKey = ctx.dir;
  fs.realpath(ctx.dir).then((p) => (dirKey = p), () => {});
  const st = {
    token: null,
    email: null,
    status: "signed-out", // signed-out | signing-in | signin-failed | ready | offline
    signInUrl: null,
    account: null,
    canvas: null, // the server's view of this folder's canvas
    keys: null, // { id, secret, write, auto, owner }
    guestUrl: null,
    contact: null, // where the operator is reached (takedown notices)
    upload: { phase: "idle", sent: 0, total: 0, error: null, why: null, at: null },
    pulled: 0,
    pending: null, // the loopback listener while signing in
  };
  let quietTimer = null;
  let retryTimer = null;
  let uploading = null;
  let pulling = false; // comments.json written by a pull is not a save of the owner's

  async function load() {
    const all = await cfg.read();
    const me = all[api] ?? {};
    st.token = typeof me.token === "string" ? me.token : null;
    st.email = me.email ?? null;
    const k = me.canvases?.[st.email ?? ""]?.[dirKey] ?? null;
    st.keys = k && /^[A-Za-z0-9_-]{16}$/.test(k.id) ? k : null;
  }
  async function save(mut) {
    const all = await cfg.read();
    all[api] ??= {};
    mut(all[api]);
    await cfg.write(all);
  }
  const saveKeys = (keys) =>
    save((me) => {
      me.canvases ??= {};
      me.canvases[st.email] ??= {};
      if (keys) me.canvases[st.email][dirKey] = keys;
      else delete me.canvases[st.email][dirKey];
    });

  /** timeout: no request waits for ever (a connection that stalls half-way would leave an upload stuck with no error) */
  async function call(method, p, body, { raw = false, headers = {}, timeout = requestMs } = {}) {
    const res = await fetchImpl(`${api}${p}`, {
      method,
      signal: AbortSignal.timeout(timeout),
      headers: { ...(st.token ? { Authorization: `Bearer ${st.token}` } : {}), ...(body != null && !raw ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body == null ? undefined : raw ? body : JSON.stringify(body),
      ...(raw ? { duplex: "half" } : {}),
    });
    if (res.status === 401 && st.token) {
      await forgetToken();
      throw Object.assign(new Error("Sign in again"), { status: 401, why: "signin" });
    }
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* no body */
    }
    if (!res.ok) throw Object.assign(new Error(data?.error ?? `Cloud answered ${res.status}`), { status: res.status, why: data?.why ?? null, data });
    return data;
  }
  async function forgetToken() {
    st.token = null;
    st.status = "signed-out";
    st.account = null;
    st.canvas = null;
    await save((me) => {
      delete me.token;
    });
    notify();
  }

  async function config() {
    if (st.guestUrl) return st.guestUrl;
    const c = await call("GET", "/api/config");
    st.contact = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}$/.test(String(c?.contact ?? "")) ? c.contact : null;
    const url = String(c?.guestUrl ?? "");
    // Links must point at https, or at a loopback page for a local cloud
    st.guestUrl = /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//.test(url) ? url : null;
    return st.guestUrl;
  }
  const linkFor = (keys, role) => (st.guestUrl && keys ? `${st.guestUrl}#${cloudFragment(keys.id, unb64u(keys.secret), role === "comment" ? unb64u(keys.write) : null)}` : null);

  /** Asks the cloud for the account and this folder's canvas (a canvas deleted elsewhere is forgotten here) */
  async function refresh() {
    await load();
    if (!st.token) {
      if (st.status !== "signing-in" && st.status !== "signin-failed") st.status = "signed-out";
      return publicState();
    }
    try {
      st.account = await call("GET", "/api/me");
      await config().catch(() => null);
      if (st.keys) {
        try {
          st.canvas = await call("GET", `/api/canvases/${st.keys.id}`);
        } catch (e) {
          if (e.status !== 404) throw e;
          st.canvas = null;
          st.keys = null;
          await saveKeys(null);
        }
      } else st.canvas = null;
      st.status = "ready";
    } catch (e) {
      if (e.status !== 401) st.status = st.account ? "ready" : "offline";
    }
    notify();
    return publicState();
  }

  /** Boards, size and the largest file of what an upload would send (before signing anything) */
  async function estimate() {
    const b = await cloudBundle({ dir: ctx.dir, store: ctx.store });
    let bytes = 0;
    let biggest = { name: "", bytes: 0 };
    for (const [rel, buf] of b.files) {
      bytes += sealedSize(buf.length);
      if (buf.length > biggest.bytes) biggest = { name: rel.split("/").pop(), bytes: buf.length };
    }
    return { boards: b.data.files.length, bytes, biggest, files: b.files.size };
  }

  function publicState() {
    const c = st.canvas;
    const open = c && c.status === "open" && c.uploaded;
    return {
      api,
      status: st.status,
      signInUrl: st.status === "signing-in" ? st.signInUrl : null,
      email: st.email,
      account: st.account,
      canvas: c,
      links: open && st.keys ? { view: linkFor(st.keys, "view"), comment: linkFor(st.keys, "comment") } : null,
      auto: st.keys ? st.keys.auto !== false : true,
      upload: st.upload,
      pulled: st.pulled,
      contact: st.contact,
    };
  }

  // ---- sign-in
  async function signIn() {
    if (st.pending) closeListener();
    const verifier = b64u(randomBytes(32));
    const state = b64u(randomBytes(16));
    const challenge = b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    const server = http.createServer((req, res) => void onCallback(req, res));
    await new Promise((r, j) => server.once("error", j).listen(0, "127.0.0.1", r));
    const port = server.address().port;
    const timer = setTimeout(() => fail(), LOGIN_MS);
    timer.unref?.();
    const mine = { server, verifier, state, timer };
    st.pending = mine;
    st.signInUrl = `${api}/auth/app?${new URLSearchParams({ port: String(port), state, challenge })}`;
    st.status = "signing-in";
    notify();
    open(st.signInUrl);
    return publicState();

    /** Stops this sign-in; marks it failed unless a newer one has started meanwhile */
    function fail() {
      const current = st.pending === mine;
      closeListener(mine);
      if (!current) return;
      st.status = "signin-failed";
      notify();
    }
    async function onCallback(req, res) {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const back = (to) => {
        res.writeHead(302, { Location: `${api}${to}`, "Cache-Control": "no-store" });
        res.end();
      };
      // Only the one path, only this sign-in's state; anything else is not ours
      if (url.pathname !== "/cb" || url.searchParams.get("state") !== state || st.pending !== mine) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        return res.end("not found");
      }
      if (url.searchParams.get("error") || !url.searchParams.get("code")) {
        res.once("finish", fail);
        return back("/auth/app/failed");
      }
      try {
        const r = await call("POST", "/api/app/token", { code: url.searchParams.get("code"), verifier });
        st.token = r.token;
        st.email = r.email;
        await save((me) => {
          me.token = r.token;
          me.email = r.email;
        });
        // Answer the browser first, then stop listening (closing first would cut this very response)
        res.once("finish", () => closeListener(mine));
        back("/auth/app/done");
        await refresh();
        void pull().catch(() => {});
      } catch (e) {
        if (process.env.CLOUD_DEBUG) console.error("cloud sign-in", e);
        res.once("finish", fail);
        back("/auth/app/failed");
      }
    }
  }
  function closeListener(p = st.pending) {
    if (!p) return;
    clearTimeout(p.timer);
    p.server.close();
    p.server.closeAllConnections?.();
    if (st.pending === p) st.pending = null;
  }

  // ---- uploads
  function setUpload(u) {
    st.upload = { ...st.upload, ...u };
    notify();
  }
  /** Uploads now. owner: the name guests see. Resolves with the state; failures are in state.upload */
  function upload({ owner, auto } = {}) {
    if (owner != null && st.keys) st.keys.owner = cleanName(owner);
    if (uploading) return uploading;
    uploading = doUpload(owner, auto).finally(() => (uploading = null));
    return uploading;
  }
  /** One file of an upload. Putting the same file again is harmless (same key, same bytes), so a stalled or dropped connection is tried
   *  again, up to PUT_TRIES times; an answer from the cloud (a status) is final */
  async function putFile(p, ct) {
    for (let i = 1; ; i++) {
      try {
        // 30 s, plus a second for every 50 KB (slow links)
        return await call("PUT", p, ct, { raw: true, headers: { "Content-Type": "application/octet-stream", "Content-Length": String(ct.length) }, timeout: putMs + Math.ceil(ct.length / 50000) * 1000 });
      } catch (e) {
        if (e.status || i >= PUT_TRIES) throw e;
      }
    }
  }
  /** auto: re-upload on save for a canvas uploaded for the first time (the switch shown before it exists; on unless turned off) */
  async function doUpload(owner, auto) {
    clearTimeout(retryTimer);
    if (!st.token) throw Object.assign(new Error("Sign in first"), { status: 401 });
    setUpload({ phase: "uploading", sent: 0, total: 0, error: null, why: null });
    try {
      await config();
      if (!st.account) st.account = await call("GET", "/api/me");
      const bundle = await cloudBundle({ dir: ctx.dir, store: ctx.store });
      const name = cleanName(bundle.data.title || projectName(ctx.dir), 120) || "Untitled";
      // Plain sizes are known now: refuse before anything leaves this machine
      const entries = [...bundle.files.entries()];
      const total0 = entries.reduce((n, [, b]) => n + sealedSize(b.length), 0);
      const limit = st.account?.limits?.canvasBytes ?? 100 * 1024 * 1024;
      if (total0 > limit) {
        const big = entries.reduce((a, e) => (e[1].length > a[1].length ? e : a));
        throw Object.assign(new Error("Canvas too large"), { why: "canvas", data: { bytes: total0, limit, biggest: { name: big[0].split("/").pop(), bytes: big[1].length } } });
      }
      // First upload of this folder: a canvas, its secret and write ticket (kept here only)
      if (!st.keys) {
        const secret = randomBytes(16);
        const write = randomBytes(16);
        const c = await call("POST", "/api/canvases", { name, writeHash: await writeHash(write) });
        st.keys = { id: c.id, secret: b64u(secret), write: b64u(write), auto: auto !== false, owner: cleanName(owner ?? "") };
        await saveKeys(st.keys);
        st.canvas = c;
      } else {
        // Guest comments first: so they are not lost, and so the copy carries them
        await pull().catch(() => {});
        if (st.canvas?.name !== name) st.canvas = await call("PATCH", `/api/canvases/${st.keys.id}`, { name });
        await saveKeys(st.keys);
      }
      const id = st.keys.id;
      const key = await deriveCloud(unb64u(st.keys.secret), id);
      // Bundle again after a pull (comments.json may have changed)
      const b = st.upload.pulledNow ? await cloudBundle({ dir: ctx.dir, store: ctx.store }) : bundle;
      const files = [...b.files.entries()];
      const table = {};
      files.forEach(([rel, buf], i) => (table[rel] = { n: i + 1, type: MIME[path.extname(rel).toLowerCase()] ?? "application/octet-stream", size: buf.length }));
      const manifest = new TextEncoder().encode(JSON.stringify({ v: 1, title: b.data.title, owner: st.keys.owner ?? "", uploadedAt: new Date().toISOString(), board: b.data.board, files: b.data.files, comments: b.data.comments, table }));
      const plains = [manifest, ...files.map(([, buf]) => buf)];
      const sizes = plains.map((p) => sealedSize(p.length));
      const total = sizes.reduce((x, y) => x + y, 0);
      setUpload({ total, sent: 0 });
      const up = await call("POST", `/api/canvases/${id}/uploads`, { sizes, boards: b.data.files.length });
      let next = 0;
      let sent = 0;
      let lastNote = 0;
      const worker = async () => {
        while (next < plains.length) {
          const n = next++;
          const ct = await sealBytes(key, fileAad(id, up.version, n), plains[n]);
          await putFile(`/api/canvases/${id}/uploads/${up.upload}/${n}`, ct);
          sent += ct.length;
          if (Date.now() - lastNote > 150 || sent === total) (lastNote = Date.now()), setUpload({ sent });
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL, plains.length) }, worker));
      st.canvas = await call("POST", `/api/canvases/${id}/uploads/${up.upload}/commit`, { manifest: 0 });
      st.account = await call("GET", "/api/me").catch(() => st.account);
      setUpload({ phase: "idle", sent: total, total, at: Date.now(), error: null, why: null, pulledNow: false });
    } catch (e) {
      const offline = !e.status && !e.why;
      setUpload({ phase: "failed", error: e.message, why: e.why ?? (offline ? "offline" : null), detail: e.data ?? null, pulledNow: false });
      // Offline with re-upload on: try again in a minute
      if (offline && st.keys?.auto !== false) {
        retryTimer = setTimeout(() => void upload().catch(() => {}), 60000);
        retryTimer.unref?.();
      }
      if (e.status === 404 && st.keys) {
        st.keys = null;
        st.canvas = null;
        await saveKeys(null);
      }
    }
    return publicState();
  }

  /** A canvas event: after 30 s without another one, the copy is uploaded again (re-upload on save, an open canvas only) */
  function onEvent(msg) {
    if (!msg || !["file-changed", "board-changed", "comments-changed"].includes(msg.type)) return;
    if (pulling && msg.type === "comments-changed") return;
    if (!st.token || !st.keys || st.keys.auto === false || st.canvas?.status !== "open") return;
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => void upload().catch(() => {}), quietMs);
    quietTimer.unref?.();
  }

  // ---- comments left while away (decision e)
  /** Comments guests left in the cloud: into comments.json as guest comments (or replies), then deleted from the cloud */
  async function pull() {
    if (!st.token || !st.keys) return 0;
    const id = st.keys.id;
    const { comments } = await call("GET", `/api/canvases/${id}/comments`);
    if (!comments?.length) return 0;
    const key = await deriveCloud(unb64u(st.keys.secret), id);
    const got = [];
    for (const c of comments) {
      try {
        got.push({ cid: c.id, at: c.at, ...(await openJson(key, commentAad(id), unb64u(c.ct))) });
      } catch {
        got.push({ cid: c.id, bad: true }); // sealed with another key (a link changed since): nothing to read, dropped
      }
    }
    let added = 0;
    pulling = true;
    await ctx.store.exclusive(async () => {
      const board = await ctx.store.readBoard();
      const list = await readComments(ctx);
      const has = new Set(list.flatMap((c) => [c.id, ...(c.replies ?? []).map((r) => r.id)]));
      for (const g of got) {
        if (g.bad) continue;
        const text = String(g.text ?? "").trim().slice(0, 4000);
        const author = cleanName(g.author) || "Guest";
        const createdAt = new Date(Number.isFinite(g.at) ? g.at : Date.now()).toISOString();
        if (!text) continue;
        if (g.replyTo) {
          const rid = `cr_${g.cid}`;
          if (has.has(rid)) continue;
          const parent = list.find((c) => c.id === g.replyTo && !c.forAgent);
          if (parent) {
            parent.replies = [...(parent.replies ?? []), { id: rid, author, text, createdAt, guest: true }];
            added++;
            continue;
          }
        }
        const cid = `cc_${g.cid}`;
        const file = String(g.file ?? "");
        if (has.has(cid) || !Object.hasOwn(board.boards, file)) continue;
        const p = String(g.path ?? "");
        list.push({ id: cid, file, path: /^[0-9/]{0,200}$/.test(p) ? p : "", text, author, createdAt, resolved: false, guest: true });
        added++;
      }
      if (added) await writeComments(ctx, list);
    }).finally(() => (pulling = false));
    await call("POST", `/api/canvases/${id}/comments/ack`, { ids: got.map((g) => g.cid) });
    st.pulled += added;
    st.upload.pulledNow = added > 0;
    if (st.canvas) st.canvas = { ...st.canvas, comments: 0 };
    notify();
    return added;
  }

  async function act(fn) {
    try {
      await fn();
    } finally {
      await refresh().catch(() => {});
    }
    return publicState();
  }

  return {
    state: publicState,
    refresh,
    estimate,
    signIn,
    upload,
    pull,
    onEvent,
    async signOut() {
      closeListener();
      if (st.token) await call("POST", "/api/signout").catch(() => {});
      await forgetToken();
      return publicState();
    },
    cancelSignIn() {
      closeListener();
      st.status = st.token ? "ready" : "signed-out";
      notify();
      return publicState();
    },
    request: () => act(() => call("POST", "/api/request")),
    setAuto: (on) =>
      act(async () => {
        if (!st.keys) return;
        st.keys.auto = !!on;
        await saveKeys(st.keys);
      }),
    takeDown: () => act(() => st.keys && call("POST", `/api/canvases/${st.keys.id}/takedown`)),
    restore: () => act(() => st.keys && call("POST", `/api/canvases/${st.keys.id}/restore`)),
    deleteNow: () =>
      act(async () => {
        if (!st.keys) return;
        await pull().catch(() => {});
        await call("DELETE", `/api/canvases/${st.keys.id}`);
        st.keys = null;
        st.canvas = null;
        await saveKeys(null);
      }),
    /** New links: comments sealed with the old key are pulled first, then a new secret and write ticket, then the copy again */
    async rotate({ owner } = {}) {
      if (!st.keys) return publicState();
      await pull();
      const secret = randomBytes(16);
      const write = randomBytes(16);
      await call("PATCH", `/api/canvases/${st.keys.id}`, { writeHash: await writeHash(write) });
      st.keys = { ...st.keys, secret: b64u(secret), write: b64u(write) };
      await saveKeys(st.keys);
      return upload({ owner });
    },
    /** The dashboard with this machine's links for this account in the fragment (never sent to the server) */
    async dashboardUrl() {
      await config().catch(() => null);
      const all = await cfg.read();
      const mine = all[api]?.canvases?.[st.email ?? ""] ?? {};
      const links = {};
      for (const k of Object.values(mine)) if (k?.id) links[k.id] = linkFor(k, "view");
      return `${api}/dashboard#k=${b64u(new TextEncoder().encode(JSON.stringify(links)))}`;
    },
    close() {
      closeListener();
      clearTimeout(quietTimer);
      clearTimeout(retryTimer);
    },
  };
}
