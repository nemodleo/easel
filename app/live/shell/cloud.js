// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// The link page for an Easel Cloud link (#c.<id>.<secret>[.<write>], cloud-proto.js). Same page and board host as live share; instead of
// the relay it reads the uploaded copy from the cloud (window.EASEL_LIVE.cloud): the meta, the manifest and each file as ciphertext,
// opened here with the link key, so the cloud only ever stores and serves sealed bytes. The guest canvas in the board-host frame asks
// for /api/board, /api/comments and board files as it does in live share, and gets them from the copy. A comment link also posts
// comments: sealed here, kept by the cloud until the owner's Easel takes them; guests see them meanwhile, marked as not yet delivered.
import { b64u, commentAad, deriveCloud, fileAad, openBytes, openJson, sealJson, unb64u } from "./cloud-proto.js";

const ko = /^ko($|[-_])/i.test(navigator.language ?? "");
export const CT = ko
  ? {
      loading: "불러오는 중…",
      paused: "지금은 볼 수 없는 캔버스예요",
      pausedHint: "공유한 사람의 요금제가 바뀌어 잠시 멈췄어요. 다시 열리면 같은 링크로 볼 수 있어요. 받은 링크를 지우지 마세요.",
      removed: "운영 정책에 따라 내려간 캔버스예요",
      removedHint: "이 링크로는 더 이상 볼 수 없어요.",
      owner: "공유한 사람이 내린 캔버스예요",
      ownerHint: "지금은 이 링크로 볼 수 없어요. 다시 열리면 같은 링크로 볼 수 있어요.",
      missing: "이 링크로는 들어갈 수 없어요",
      missingHint: "캔버스가 지워졌거나 주소가 잘렸어요. 보낸 사람에게 새 링크를 받으세요.",
      badKey: "이 링크로는 열 수 없어요",
      badKeyHint: "링크가 바뀌었거나 주소 끝(# 뒤)이 잘렸어요. 보낸 사람에게 새 링크를 받으세요.",
      unreachable: "지금은 캔버스를 불러올 수 없어요",
      unreachableHint: "인터넷 연결을 확인하고 새로고침하세요.",
      report: "신고·문의",
    }
  : {
      loading: "Loading…",
      paused: "This canvas can't be viewed right now",
      pausedHint: "The owner's plan changed, so it is paused. If it opens again, this same link works. Keep the link.",
      removed: "This canvas was taken down under the usage policy",
      removedHint: "This link no longer opens it.",
      owner: "The owner took this canvas down",
      ownerHint: "This link doesn't open it right now. If it opens again, this same link works.",
      missing: "This link can't be opened",
      missingHint: "The canvas was deleted or the address was cut off. Ask for a new link.",
      badKey: "This link can't open the canvas",
      badKeyHint: "The link was changed, or the end of the address (after #) was cut off. Ask for a new link.",
      unreachable: "The canvas can't be loaded right now",
      unreachableHint: "Check the internet connection and reload.",
      report: "Report or contact",
    };

const enc = new TextEncoder();
const NO_BODY = new ArrayBuffer(0);
const get = (url) => fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });

/**
 * link: { id, secret, write, role } from parseCloudFragment. cfg.cloud: the cloud's origin. ui: { show(title, hint, extra), openRoom(),
 * frame() (the board-host iframe), room (its origin) }.
 */
export async function runCloud(link, cfg, ui) {
  const base = String(cfg.cloud).replace(/\/+$/, "");
  const report = `${base}/report?c=${encodeURIComponent(link.id)}`;
  const reportLink = () => {
    const a = document.createElement("a");
    a.href = report;
    a.textContent = CT.report;
    a.rel = "noreferrer";
    a.target = "_blank";
    return a;
  };
  ui.openRoom();
  const keyP = deriveCloud(link.secret, link.id);

  // The copy's meta: open, or why not (paused by the plan, taken down, deleted)
  let meta;
  try {
    const r = await get(`${base}/g/${link.id}`);
    const b = await r.json().catch(() => ({}));
    if (r.status === 404 || b.status === "missing") return ui.show(CT.missing, CT.missingHint);
    if (r.status === 410) {
      if (b.status === "removed") return ui.show(CT.removed, CT.removedHint, reportLink());
      if (b.status === "paused") return ui.show(CT.paused, CT.pausedHint);
      return ui.show(CT.owner, CT.ownerHint);
    }
    if (!r.ok) return ui.show(CT.unreachable, CT.unreachableHint);
    meta = b;
  } catch {
    return ui.show(CT.unreachable, CT.unreachableHint);
  }
  const key = await keyP;
  const blob = async (n) => {
    const r = await get(`${base}/g/${link.id}/f/${meta.version}/${n}`);
    if (!r.ok) throw Object.assign(new Error(`file ${n}: ${r.status}`), { status: r.status });
    return openBytes(key, fileAad(link.id, meta.version, n), new Uint8Array(await r.arrayBuffer()));
  };
  let manifest;
  try {
    const plain = await blob(meta.manifest);
    manifest = JSON.parse(new TextDecoder().decode(plain));
  } catch (e) {
    // A key that does not open the manifest: a link from before New links, or a cut-off fragment
    return e?.status ? ui.show(CT.unreachable, CT.unreachableHint) : ui.show(CT.badKey, CT.badKeyHint);
  }
  const table = manifest.table ?? {};
  const files = new Map(); // rel -> Promise<Uint8Array>: each file is fetched and opened once per tab
  const fileOf = (rel) => {
    if (!files.has(rel)) files.set(rel, blob(table[rel].n).catch((e) => (files.delete(rel), Promise.reject(e))));
    return files.get(rel);
  };
  /** The copy's file for a path the board asked (the same lookup as live share's dispatch: screens/, assets/, then root paths) */
  const resolve = (p) => {
    let path = p.split(/[?#]/)[0];
    try {
      path = decodeURIComponent(path);
    } catch {
      return null;
    }
    const parts = path.split("/").filter(Boolean);
    if (!parts.length || parts.some((x) => x === "." || x === "..")) return null;
    const rel = parts.join("/");
    if (parts[0] === "screens" || parts[0] === "assets") return Object.hasOwn(table, rel) ? rel : null;
    if (!/\.[^/.]+$/.test(parts.at(-1))) return null;
    if (Object.hasOwn(table, `screens/${rel}`)) return `screens/${rel}`;
    return Object.hasOwn(table, rel) ? rel : null;
  };

  // Comments: the copy's, plus the ones guests left since (still in the cloud, not yet in the owner's Easel)
  const pendingComments = async () => {
    try {
      const r = await get(`${base}/g/${link.id}/comments`);
      if (!r.ok) return [];
      const { comments } = await r.json();
      const out = [];
      for (const c of comments ?? []) {
        try {
          out.push({ cid: c.id, at: c.at, ...(await openJson(key, commentAad(link.id), unb64u(c.ct))) });
        } catch {
          /* sealed with an older key: not for this link */
        }
      }
      return out;
    } catch {
      return [];
    }
  };
  const commentList = async () => {
    const list = (manifest.comments ?? []).map((c) => ({ ...c, replies: [...(c.replies ?? [])] }));
    const byId = new Map(list.map((c) => [c.id, c]));
    for (const g of await pendingComments()) {
      const text = String(g.text ?? "").trim().slice(0, 4000);
      if (!text) continue;
      const author = String(g.author ?? "").trim().slice(0, 40) || "Guest";
      const createdAt = new Date(Number.isFinite(g.at) ? g.at : Date.now()).toISOString();
      const parent = g.replyTo ? byId.get(String(g.replyTo)) : null;
      if (parent) {
        parent.replies.push({ id: `cr_${g.cid}`, author, text, createdAt, guest: true, pending: true });
        continue;
      }
      const file = String(g.file ?? "");
      if (!manifest.files?.includes(file)) continue;
      const c = { id: `cc_${g.cid}`, file, path: /^[0-9/]{0,200}$/.test(String(g.path ?? "")) ? String(g.path) : "", text, author, createdAt, resolved: false, guest: true, pending: true, replies: [] };
      list.push(c);
      byId.set(c.id, c);
    }
    return list;
  };

  let name = "";
  const jsonRes = (status, v) => ({ status, type: "application/json", body: enc.encode(JSON.stringify(v)).buffer });
  async function answer(m, p, body) {
    const pathname = p.split(/[?#]/)[0];
    if (m === "GET" && pathname === "/api/board") return jsonRes(200, { board: manifest.board, files: manifest.files ?? [], stamps: {} });
    if (m === "GET" && pathname === "/api/comments") return jsonRes(200, { comments: await commentList() });
    if (m === "POST" && pathname === "/api/comments") {
      if (link.role !== "comment") return jsonRes(403, { error: "This link can only view" });
      let b;
      try {
        b = JSON.parse(new TextDecoder().decode(body));
      } catch {
        return jsonRes(400, { error: "bad request" });
      }
      const text = String(b?.text ?? "").trim().slice(0, 4000);
      if (!text) return jsonRes(400, { error: "empty" });
      let c;
      if (b.action === "reply") {
        const all = await commentList();
        const parent = all.find((x) => x.id === String(b.id ?? ""));
        if (!parent) return jsonRes(404, { error: "no such comment" });
        c = { file: parent.file, path: "", replyTo: parent.id, text, author: name };
      } else {
        const file = String(b?.file ?? "");
        if (!manifest.files?.includes(file)) return jsonRes(404, { error: "no such board" });
        c = { file, path: /^[0-9/]{0,200}$/.test(String(b.path ?? "")) ? String(b.path ?? "") : "", text, author: name };
      }
      const ct = b64u(await sealJson(key, commentAad(link.id), c));
      try {
        const r = await fetch(`${base}/g/${link.id}/comments`, { method: "POST", credentials: "omit", referrerPolicy: "no-referrer", headers: { "Content-Type": "text/plain", "X-Easel-Write": b64u(link.write) }, body: ct });
        return jsonRes(r.ok ? 200 : r.status, r.ok ? { ok: true } : { error: (await r.json().catch(() => ({}))).error ?? "failed" });
      } catch {
        return jsonRes(503, { error: "offline" });
      }
    }
    // Live-share-only routes (what a guest looks at, edit state): nothing to tell
    if (pathname.startsWith("/api/")) return m === "POST" ? jsonRes(200, {}) : jsonRes(404, { error: "not found" });
    if (m !== "GET") return jsonRes(405, { error: "not allowed" });
    const rel = resolve(p);
    if (!rel) return { status: 404, type: "text/plain", body: NO_BODY };
    try {
      const bytes = await fileOf(rel);
      return { status: 200, type: table[rel].type || "application/octet-stream", body: bytes.slice().buffer };
    } catch {
      return { status: 502, type: "text/plain", body: NO_BODY };
    }
  }

  const hello = {
    role: link.role === "comment" ? "comment" : "view",
    owner: String(manifest.owner ?? ""),
    title: String(manifest.title ?? ""),
    you: { id: 1, color: "#1f5fd6" },
    cloud: { at: String(manifest.uploadedAt ?? ""), report },
  };
  const toRoom = (m, transfer = []) => ui.frame()?.contentWindow?.postMessage(m, ui.room, transfer);
  let ready = false;
  window.addEventListener("message", async (e) => {
    const f = ui.frame();
    if (!f || e.origin !== ui.room || e.source !== f.contentWindow) return;
    const m = e.data ?? {};
    if (m.t === "ready") {
      ready = true;
      toRoom({ t: "hello", ...hello });
    } else if (m.t === "req" && Number.isInteger(m.id) && (m.m === "GET" || m.m === "POST") && typeof m.p === "string" && m.p.startsWith("/")) {
      const r = await answer(m.m, m.p, m.body instanceof ArrayBuffer ? new Uint8Array(m.body) : new Uint8Array(0));
      toRoom({ t: "res", id: m.id, ...r }, r.body.byteLength ? [r.body] : []);
    } else if (m.t === "join" && typeof m.name === "string") name = m.name.trim().slice(0, 40);
    else if (m.t === "close") window.close();
  });
  // The guest canvas may have said "ready" before the copy was open: say hello now
  if (!ready) toRoom({ t: "hello", ...hello });
}
