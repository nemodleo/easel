// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// The owner's API (a local Easel with its Bearer token) and the guest API (the link page, with the canvas id only). The owner API checks,
// on every call: token → account, the canvas belongs to that account, the plan and limits, the canvas state. The guest API needs only the
// public id: everything it hands out is ciphertext the Worker cannot open; posting a comment also needs the comment link's write ticket.
import { deleteCanvas, deletePrefix, pauseCanvas, restoreCanvas } from "./lifecycle.mjs";
import { CLOUD_ID_RE, unb64u } from "../../server/cloud/proto.mjs";
import { ID_RE, LIMITS, audit, b64u, cleanText, clientKey, day, err, headers, json, now, rateOk, readJson, readCapped, rid, same, sha256Hex } from "./util.mjs";

/**
 * Usage that counts against the plan: open canvases, plus uploads in progress (reserved), optionally leaving one canvas out. Canvases the
 * owner took down themselves still count for storage while they are kept (otherwise taking down and uploading again would store without
 * limit); ones paused by the plan or removed by the operator do not, since the owner cannot bring those back alone.
 */
export async function usage(env, accountId, except = null) {
  const c = await env.DB.prepare(
    "SELECT COALESCE(SUM(status = 'open'), 0) AS n, COALESCE(SUM(bytes), 0) AS b FROM canvases WHERE account_id = ?1 AND (status = 'open' OR (status = 'down' AND down_by = 'owner')) AND id IS NOT ?2",
  )
    .bind(accountId, except)
    .first();
  const u = await env.DB.prepare("SELECT COALESCE(SUM(bytes), 0) AS b FROM uploads WHERE account_id = ?1 AND canvas_id IS NOT ?2").bind(accountId, except).first();
  return { canvases: c.n, bytes: c.b + u.b };
}

export function me(a, use) {
  return { email: a.email, plan: a.plan, planUntil: a.plan_until, requestedAt: a.requested_at, digest: !!a.digest, usage: use, limits: { canvases: LIMITS.canvases, canvasBytes: LIMITS.canvasBytes, accountBytes: LIMITS.accountBytes } };
}

export async function canvasRow(env, c) {
  const v = await env.DB.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM views WHERE canvas_id = ?1 AND day > ?2").bind(c.id, day(now(env)) - 7).first();
  const m = await env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE canvas_id = ?1").bind(c.id).first();
  return { id: c.id, name: c.name, status: c.status, downBy: c.down_by, downKind: c.down_kind, downAt: c.down_at, deleteAt: c.delete_at, bytes: c.bytes, files: c.files, boards: c.boards, createdAt: c.created_at, updatedAt: c.updated_at, uploaded: !!c.version, views7: v.n, comments: m.n };
}

const ownCanvas = (env, a, id) => (ID_RE.test(id ?? "") ? env.DB.prepare("SELECT * FROM canvases WHERE id = ?1 AND account_id = ?2").bind(id, a.id).first() : null);
const cleanName = (s) => cleanText(s, LIMITS.nameLength) || "Untitled";
const HEX64 = /^[0-9a-f]{64}$/;

/** The largest manifest the dashboard is handed (a 4000-file canvas's table and board.json are well under it) */
export const SEALED_MAX = 2 * 1024 * 1024;

/**
 * GET /dashboard/canvases/<id>/sealed (a browser session; pages.mjs routes it): the owner's own canvas, as ciphertext only, for the
 * dashboard tab that holds the link key to draw its board layout (static/js/frames.js). The manifest (the copy's file index n) and the
 * guest comments waiting for the owner. Unlike the guest's GET /g/<id> it counts no view and also answers for canvases that are down
 * (taken down, paused by the plan or by the operator), which the guest route refuses with 410. The key never reaches this origin.
 * → 200 { id, version, n, ct, comments: [{ id, ct }] } (ct: base64url); 404 for a canvas that is not the account's or has no copy.
 */
export async function ownerSealed(env, a, id) {
  if (!(await rateOk(env, `sealed:${a.id}`, 600, 600))) return err(429, "Too many requests. Try again later.");
  const c = await ownCanvas(env, a, id);
  if (!c || !c.version || !Number.isInteger(c.manifest)) return err(404, "No such canvas");
  const obj = await env.BLOBS.get(`c/${c.id}/${c.version}/${c.manifest}`);
  if (!obj) return err(404, "No such canvas");
  if (obj.size > SEALED_MAX) return err(413, "Manifest too large");
  const ct = new Uint8Array(await obj.arrayBuffer());
  const { results } = await env.DB.prepare("SELECT id, ct FROM comments WHERE canvas_id = ?1 ORDER BY created_at LIMIT 500").bind(c.id).all();
  return json(200, { id: c.id, version: c.version, n: c.manifest, ct: b64u(ct), comments: results.map((r) => ({ id: r.id, ct: r.ct })) }, {}, env);
}

/** /api/* with a Bearer token. a: the account (already checked) */
export async function ownerApi(req, env, a, parts) {
  const m = req.method;
  // /api/me, /api/request, /api/signout
  if (parts[0] === "me" && m === "GET") return json(200, me(a, await usage(env, a.id)));
  if (parts[0] === "request" && m === "POST") {
    if (a.plan === "cloud") return err(409, "Already on Cloud");
    if (!a.requested_at) {
      await env.DB.prepare("UPDATE accounts SET requested_at = ?1 WHERE id = ?2").bind(now(env), a.id).run();
      await audit(env, { actor: "self", account: a.id, action: "request-cloud" });
    }
    const fresh = await env.DB.prepare("SELECT * FROM accounts WHERE id = ?1").bind(a.id).first();
    return json(200, me(fresh, await usage(env, a.id)));
  }
  if (parts[0] === "signout" && m === "POST") {
    await env.DB.prepare("DELETE FROM tokens WHERE hash = ?1").bind(a.token_hash).run();
    return json(200, { ok: true });
  }
  if (parts[0] !== "canvases") return err(404, "Unknown API");

  if (parts.length === 1) {
    if (m === "GET") {
      const { results } = await env.DB.prepare("SELECT * FROM canvases WHERE account_id = ?1 ORDER BY created_at").bind(a.id).all();
      return json(200, { canvases: await Promise.all(results.map((c) => canvasRow(env, c))) });
    }
    if (m === "POST") {
      const b = await readJson(req);
      if (!b || !HEX64.test(b.writeHash ?? "")) return err(400, "bad request");
      if (a.plan !== "cloud") return err(403, "Cloud plan needed", { "X-Why": "plan" });
      const use = await usage(env, a.id);
      if (use.canvases >= LIMITS.canvases) return json(409, { error: "Canvas limit reached", why: "count", usage: use });
      const id = rid(12);
      await env.DB.prepare("INSERT INTO canvases (id, account_id, name, write_hash, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(id, a.id, cleanName(b.name), b.writeHash, now(env)).run();
      await audit(env, { actor: "self", account: a.id, canvas: id, action: "canvas-created" });
      return json(200, await canvasRow(env, await env.DB.prepare("SELECT * FROM canvases WHERE id = ?1").bind(id).first()));
    }
    return err(405, "method");
  }

  const c = await ownCanvas(env, a, parts[1]);
  if (!c) return err(404, "No such canvas");
  const sub = parts[2] ?? "";

  if (!sub) {
    if (m === "GET") return json(200, await canvasRow(env, c));
    if (m === "PATCH") {
      const b = await readJson(req);
      if (!b) return err(400, "bad request");
      if (b.writeHash != null && !HEX64.test(b.writeHash)) return err(400, "bad request");
      await env.DB.prepare("UPDATE canvases SET name = ?1, write_hash = ?2 WHERE id = ?3").bind(b.name != null ? cleanName(b.name) : c.name, b.writeHash ?? c.write_hash, c.id).run();
      if (b.writeHash) await env.DB.prepare("DELETE FROM comments WHERE canvas_id = ?1").bind(c.id).run(); // a new link: comments sealed with the old key cannot be read any more (Easel pulls first)
      return json(200, await canvasRow(env, await env.DB.prepare("SELECT * FROM canvases WHERE id = ?1").bind(c.id).first()));
    }
    if (m === "DELETE") {
      await deleteCanvas(env, c, { actor: "self", why: "delete-now" });
      return json(200, { ok: true });
    }
    return err(405, "method");
  }

  if (sub === "takedown" && m === "POST") {
    if (c.status !== "open") return err(409, "Already down");
    const r = await pauseCanvas(env, c, { by: "owner", actor: "self" });
    return json(200, { ok: true, ...r });
  }
  if (sub === "restore" && m === "POST") {
    if (c.status !== "down") return err(409, "Not down");
    if (c.down_by !== "owner") return json(403, { error: c.down_by === "admin" ? "Taken down by the operator" : "Paused by the plan", why: c.down_by });
    if (a.plan !== "cloud") return json(403, { error: "Cloud plan needed", why: "plan" });
    const use = await usage(env, a.id, c.id);
    if (use.canvases >= LIMITS.canvases) return json(409, { error: "Canvas limit reached", why: "count" });
    if (use.bytes + c.bytes > LIMITS.accountBytes) return json(409, { error: "Storage limit reached", why: "bytes" });
    await restoreCanvas(env, c, { actor: "self" });
    return json(200, { ok: true });
  }

  if (sub === "comments") {
    if (m === "GET" && parts.length === 3) {
      const { results } = await env.DB.prepare("SELECT id, ct, created_at FROM comments WHERE canvas_id = ?1 ORDER BY created_at LIMIT 500").bind(c.id).all();
      return json(200, { comments: results.map((r) => ({ id: r.id, ct: r.ct, at: r.created_at })) });
    }
    if (m === "POST" && parts[3] === "ack") {
      const b = await readJson(req, 64 * 1024);
      const ids = Array.isArray(b?.ids) ? b.ids.filter((x) => typeof x === "string" && ID_RE.test(x)).slice(0, 500) : [];
      for (let i = 0; i < ids.length; i += 50) {
        const chunk = ids.slice(i, i + 50);
        await env.DB.prepare(`DELETE FROM comments WHERE canvas_id = ?1 AND id IN (${chunk.map((_, j) => `?${j + 2}`).join(",")})`).bind(c.id, ...chunk).run();
      }
      return json(200, { ok: true, removed: ids.length });
    }
    return err(405, "method");
  }

  if (sub === "uploads") return uploads(req, env, a, c, parts.slice(3));
  return err(404, "Unknown API");
}

/**
 * Uploads (decision a): start (declared ciphertext sizes, checked against the plan; reserves them), one PUT per file (Content-Length
 * must be the declared size; counted while streaming; stored under c/<canvas>/<version>/<n>, keys the server picks), commit (every
 * file there at its size, then the canvas points at the new version and the old one is deleted). Until commit, links show the old copy.
 */
async function uploads(req, env, a, c, rest) {
  const m = req.method;
  if (!(await rateOk(env, `upload:${a.id}`, 6000, 3600))) return err(429, "Too many uploads. Try again later.");
  if (rest.length === 0 && m === "POST") {
    if (a.plan !== "cloud") return json(403, { error: "Cloud plan needed", why: "plan" });
    if (c.status !== "open") return json(409, { error: "This canvas is down", why: "down" });
    const b = await readJson(req, 256 * 1024);
    const sizes = Array.isArray(b?.sizes) ? b.sizes : null;
    if (!sizes || !sizes.length || sizes.length > LIMITS.files || !sizes.every((s) => Number.isInteger(s) && s >= 28 && s <= LIMITS.canvasBytes)) return err(400, "bad sizes");
    const total = sizes.reduce((x, y) => x + y, 0);
    if (total > LIMITS.canvasBytes) return json(413, { error: "Canvas too large", why: "canvas", limit: LIMITS.canvasBytes });
    const use = await usage(env, a.id, c.id);
    if (use.bytes + total > LIMITS.accountBytes) return json(413, { error: "Storage limit reached", why: "account", usage: use });
    // One upload per canvas: a new start replaces one left half-way
    const { results: old } = await env.DB.prepare("SELECT * FROM uploads WHERE canvas_id = ?1").bind(c.id).all();
    for (const u of old) await deletePrefix(env, `c/${c.id}/${u.version}/`);
    await env.DB.prepare("DELETE FROM uploads WHERE canvas_id = ?1").bind(c.id).run();
    const id = rid(12);
    const version = rid(9);
    const boards = Number.isInteger(b.boards) && b.boards >= 0 ? Math.min(b.boards, 100000) : 0;
    await env.DB.prepare("INSERT INTO uploads (id, canvas_id, account_id, version, sizes, bytes, boards, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)").bind(id, c.id, a.id, version, JSON.stringify(sizes), total, boards, now(env)).run();
    return json(200, { upload: id, version });
  }
  const u = ID_RE.test(rest[0] ?? "") ? await env.DB.prepare("SELECT * FROM uploads WHERE id = ?1 AND canvas_id = ?2").bind(rest[0], c.id).first() : null;
  if (!u) return err(404, "No such upload");
  const sizes = JSON.parse(u.sizes);
  if (rest.length === 1 && m === "DELETE") {
    await deletePrefix(env, `c/${c.id}/${u.version}/`);
    await env.DB.prepare("DELETE FROM uploads WHERE id = ?1").bind(u.id).run();
    return json(200, { ok: true });
  }
  if (rest.length === 2 && rest[1] === "commit" && m === "POST") {
    const b = await readJson(req);
    const manifest = b?.manifest;
    if (!Number.isInteger(manifest) || manifest < 0 || manifest >= sizes.length) return err(400, "bad manifest");
    if (a.plan !== "cloud") return json(403, { error: "Cloud plan needed", why: "plan" });
    const cur = await env.DB.prepare("SELECT * FROM canvases WHERE id = ?1").bind(c.id).first();
    if (!cur || cur.status !== "open") return json(409, { error: "This canvas is down", why: "down" });
    const have = new Map();
    let cursor;
    for (;;) {
      const page = await env.BLOBS.list({ prefix: `c/${c.id}/${u.version}/`, cursor, limit: 1000 });
      for (const o of page.objects) have.set(o.key, o.size);
      if (!page.truncated) break;
      cursor = page.cursor;
    }
    const missing = sizes.findIndex((s, n) => have.get(`c/${c.id}/${u.version}/${n}`) !== s);
    if (missing >= 0) return json(409, { error: "Upload incomplete", why: "missing", file: missing });
    await env.DB.batch([
      env.DB.prepare("UPDATE canvases SET version = ?1, manifest = ?2, files = ?3, bytes = ?4, boards = ?5, updated_at = ?6 WHERE id = ?7").bind(u.version, manifest, sizes.length, u.bytes, u.boards, now(env), c.id),
      env.DB.prepare("DELETE FROM uploads WHERE id = ?1").bind(u.id),
    ]);
    if (cur.version && cur.version !== u.version) await deletePrefix(env, `c/${c.id}/${cur.version}/`);
    return json(200, await canvasRow(env, await env.DB.prepare("SELECT * FROM canvases WHERE id = ?1").bind(c.id).first()));
  }
  if (rest.length === 2 && m === "PUT") {
    const n = Number(rest[1]);
    if (!Number.isInteger(n) || n < 0 || n >= sizes.length || !/^\d+$/.test(rest[1])) return err(400, "bad index");
    const size = sizes[n];
    if (Number(req.headers.get("Content-Length")) !== size || !req.body) return err(411, "Content-Length must be the declared size");
    let seen = 0;
    const counted = req.body.pipeThrough(
      new TransformStream({
        transform(chunk, ctl) {
          seen += chunk.byteLength;
          if (seen > size) ctl.error(new Error("too large"));
          else ctl.enqueue(chunk);
        },
      }),
    );
    let body = counted;
    if (typeof FixedLengthStream === "function") {
      const fixed = new FixedLengthStream(size);
      counted.pipeTo(fixed.writable).catch(() => {});
      body = fixed.readable;
    }
    try {
      await env.BLOBS.put(`c/${c.id}/${u.version}/${n}`, body, { httpMetadata: { contentType: "application/octet-stream" } });
    } catch {
      return err(400, "Upload failed");
    }
    if (seen !== size) {
      await env.BLOBS.delete(`c/${c.id}/${u.version}/${n}`);
      return err(400, "Size mismatch");
    }
    return json(200, { ok: true });
  }
  return err(405, "method");
}

// ---------------------------------------------------------------- guests

/** CORS for the link page only (no credentials; the page holds no cookies of ours) */
export function guestCors(env) {
  return { "Access-Control-Allow-Origin": env.GUEST_ORIGIN ?? "https://easel.d-t-it.com", "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type, X-Easel-Write", "Access-Control-Max-Age": "600", Vary: "Origin" };
}
const gjson = (env, status, body) => json(status, body, guestCors(env), env);

/** What a guest sees of a canvas that is not open (decision g): "paused" (plan), "removed" (admin), "owner" (the owner took it down) */
const downStatus = (c) => (c.down_by === "admin" ? "removed" : c.down_by === "plan" ? "paused" : "owner");

export async function guestApi(req, env, parts) {
  const m = req.method;
  if (m === "OPTIONS") return new Response(null, { status: 204, headers: headers(guestCors(env), env) });
  const id = parts[0] ?? "";
  if (!CLOUD_ID_RE.test(id)) return gjson(env, 404, { status: "missing" });
  const c = await env.DB.prepare("SELECT * FROM canvases WHERE id = ?1").bind(id).first();
  if (!c || !c.version) return gjson(env, 404, { status: "missing" });
  if (c.status !== "open") return gjson(env, 410, { status: downStatus(c) });
  const ip = await clientKey(req, env);

  if (parts.length === 1 && m === "GET") {
    if (!(await rateOk(env, `meta:${ip}`, 240, 60))) return gjson(env, 429, { error: "slow down" });
    await env.DB.prepare("INSERT INTO views (canvas_id, day, n) VALUES (?1, ?2, 1) ON CONFLICT(canvas_id, day) DO UPDATE SET n = n + 1").bind(c.id, day(now(env))).run();
    return gjson(env, 200, { status: "open", version: c.version, manifest: c.manifest, files: c.files, updatedAt: c.updated_at });
  }
  if (parts[1] === "f" && parts.length === 4 && m === "GET") {
    const n = Number(parts[3]);
    if (parts[2] !== c.version || !/^\d+$/.test(parts[3]) || n >= c.files) return gjson(env, 404, { error: "not found" });
    const obj = await env.BLOBS.get(`c/${c.id}/${c.version}/${n}`);
    if (!obj) return gjson(env, 404, { error: "not found" });
    return new Response(obj.body, { status: 200, headers: headers({ ...guestCors(env), "Content-Type": "application/octet-stream", "Content-Length": String(obj.size) }, env) });
  }
  if (parts[1] === "comments" && parts.length === 2) {
    if (m === "GET") {
      const { results } = await env.DB.prepare("SELECT id, ct, created_at FROM comments WHERE canvas_id = ?1 ORDER BY created_at LIMIT 500").bind(c.id).all();
      return gjson(env, 200, { comments: results.map((r) => ({ id: r.id, ct: r.ct, at: r.created_at })) });
    }
    if (m === "POST") {
      const w = req.headers.get("X-Easel-Write") ?? "";
      if (!/^[A-Za-z0-9_-]{22}$/.test(w) || !same(await sha256Hex(unb64u(w)), c.write_hash)) return gjson(env, 403, { error: "This link cannot comment" });
      if (!(await rateOk(env, `comment:${ip}:${c.id}`, 20, 600))) return gjson(env, 429, { error: "slow down" });
      const buf = await readCapped(req, LIMITS.commentBytes * 2);
      const ct = buf == null ? "" : new TextDecoder().decode(buf).trim();
      if (!ct || ct.length > LIMITS.commentBytes || !/^[A-Za-z0-9_-]+$/.test(ct)) return gjson(env, 413, { error: "comment too large" });
      const waiting = await env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE canvas_id = ?1").bind(c.id).first();
      if (waiting.n >= LIMITS.commentsWaiting) return gjson(env, 429, { error: "Too many comments are waiting for the owner" });
      const cid = rid(12);
      const at = now(env);
      await env.DB.prepare("INSERT INTO comments (id, canvas_id, ct, created_at) VALUES (?1, ?2, ?3, ?4)").bind(cid, c.id, ct, at).run();
      return gjson(env, 200, { id: cid, at });
    }
  }
  return gjson(env, 404, { error: "not found" });
}
