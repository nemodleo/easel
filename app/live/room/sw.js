// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Live-share board host service worker. Boards are frames under /b/<room>/…; every request they make (the board, its CSS, fonts,
// images, root paths like "/x.css") is answered by the guest page of that room, which asks the owner through the shell. Nothing a
// board asks for reaches this host's server or the network. Registered for /b/ only: the guest page (/) is not controlled, so opening
// it never waits for this worker to start; a board frame is, and so is every request it makes, root paths included.
// It keeps nothing: no Cache Storage, no IndexedDB, answers marked no-store. What a guest has seen lives in the guest page's memory.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const BOARD = /^\/b\/([A-Za-z0-9_-]{16})(\/.*)$/;

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // other sites (web fonts on a CDN): the browser's own fetch
  const direct = BOARD.exec(url.pathname);
  if (direct) return e.respondWith(tunnel(direct[1], direct[2] + url.search, e.request));
  // A root path asked by a board frame belongs to that board's room
  if (!e.clientId) return;
  e.respondWith(
    (async () => {
      const c = await self.clients.get(e.clientId);
      const m = c && BOARD.exec(new URL(c.url).pathname);
      return m ? tunnel(m[1], url.pathname + url.search, e.request) : fetch(e.request);
    })(),
  );
});

async function tunnel(room, p, req) {
  if (req.method !== "GET") return new Response("not allowed", { status: 405 });
  const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const w = wins.find((c) => {
    const u = new URL(c.url);
    return u.pathname === "/" && u.searchParams.get("room") === room;
  });
  if (!w) return new Response("the live view is gone", { status: 503 });
  const ch = new MessageChannel();
  const res = await new Promise((resolve) => {
    const t = setTimeout(() => resolve({ status: 504, type: "text/plain", body: new TextEncoder().encode("timed out").buffer }), 30000);
    ch.port1.onmessage = (ev) => (clearTimeout(t), resolve(ev.data));
    w.postMessage({ t: "fetch", p }, [ch.port2]);
  });
  return new Response(res.status === 204 || res.status === 304 ? null : res.body, { status: res.status, headers: { "Content-Type": res.type || "application/octet-stream", "Cache-Control": "no-store" } });
}
