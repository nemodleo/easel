// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// In-process stand-ins for the cloud Worker's bindings, for unit tests: D1 over node:sqlite (the same SQL, migrations applied) and R2 over
// a Map. The e2e runs the real thing (wrangler dev --local: Miniflare's D1 and R2).
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../cloud/migrations");

export function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const f of fs.readdirSync(MIGRATIONS).sort()) db.exec(fs.readFileSync(path.join(MIGRATIONS, f), "utf8"));
  const norm = (v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v);
  // D1 numbers its parameters (?1, ?2, …); node:sqlite binds those by name here
  const named = (sql) => sql.replace(/\?(\d+)/g, ":p$1");
  const params = (args) => Object.fromEntries(args.map((v, i) => [`p${i + 1}`, v]));
  const prep = (sql, args) => [db.prepare(named(sql)), params(args)];
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a.map(norm)),
    first: async (col) => {
      const [p, a] = prep(sql, args);
      const r = p.get(a);
      if (!r) return null;
      const o = { ...r };
      return col ? o[col] : o;
    },
    all: async () => {
      const [p, a] = prep(sql, args);
      return { results: p.all(a).map((r) => ({ ...r })) };
    },
    run: async () => {
      const [p, a] = prep(sql, args);
      const r = p.run(a);
      return { success: true, meta: { changes: Number(r.changes) } };
    },
  });
  return {
    sqlite: db,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      db.exec("BEGIN");
      try {
        const out = [];
        for (const s of list) out.push(await s.run());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

async function bytesOf(v) {
  if (v == null) return new Uint8Array(0);
  if (typeof v === "string") return new TextEncoder().encode(v);
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (typeof v.getReader === "function") return new Uint8Array(await new Response(v).arrayBuffer());
  throw new Error("unsupported body");
}

export function fakeR2() {
  const objects = new Map();
  return {
    objects,
    async put(key, value) {
      objects.set(key, await bytesOf(value));
      return { key };
    },
    async get(key) {
      const b = objects.get(key);
      if (!b) return null;
      return { key, size: b.length, body: new Response(b).body, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
    },
    async head(key) {
      const b = objects.get(key);
      return b ? { key, size: b.length } : null;
    },
    async delete(keys) {
      for (const k of Array.isArray(keys) ? keys : [keys]) objects.delete(k);
    },
    async list({ prefix = "", cursor, limit = 1000 } = {}) {
      const all = [...objects.keys()].filter((k) => k.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      const page = all.slice(start, start + limit);
      const truncated = start + limit < all.length;
      return { objects: page.map((k) => ({ key: k, size: objects.get(k).length })), truncated, cursor: truncated ? String(start + limit) : undefined };
    },
  };
}

/**
 * The Worker's handler on a loopback HTTP port, for a real browser in captures (tools/cloud-captures.mjs). handle: cloud/src/worker.mjs
 * handle(req, env). Resolves to { url, close }.
 */
export async function serveWorker(handle, env, { port = 0 } = {}) {
  const http = await import("node:http");
  const server = http.createServer(async (req, res) => {
    try {
      const url = `http://127.0.0.1:${server.address().port}${req.url}`;
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
      headers.set("CF-Connecting-IP", req.socket.remoteAddress ?? "127.0.0.1");
      const body = req.method === "GET" || req.method === "HEAD" ? undefined : req;
      const r = await handle(new Request(url, { method: req.method, headers, body, duplex: "half" }), env);
      const out = {};
      r.headers.forEach((v, k) => {
        if (k !== "set-cookie") out[k] = v;
      });
      const cookies = r.headers.getSetCookie?.() ?? [];
      res.writeHead(r.status, cookies.length ? { ...out, "set-cookie": cookies } : out);
      res.end(r.body ? Buffer.from(await r.arrayBuffer()) : undefined);
    } catch (e) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end(String(e?.stack ?? e));
    }
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => (server.closeAllConnections?.(), server.close(() => r()))) };
}
