// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// The link page, for live share and Easel Cloud links (one link family; the fragment says which: #c.… is a cloud copy, see cloud.js).
// Live share: reads #<room>.<secret>, takes it out of the address bar at once (kept for this tab in sessionStorage so a
// reload still works), derives the link key, joins the room on the relay, and seals and opens every frame. The guest canvas runs in
// a frame on the board host (window.EASEL_LIVE.room); it only ever gets plaintext replies to its own requests and the room's
// events, and can ask only for what the owner's allow-list answers.
import { CLOSE, KIND, deriveLink, frame, open, parseFragment, seal, text, unframe } from "./proto.js";
import { parseCloudFragment } from "./cloud-proto.js";

const cfg = window.EASEL_LIVE ?? {};
const ko = /^ko($|[-_])/i.test(navigator.language ?? "");
const T = ko
  ? {
      connecting: "연결 중…",
      badLink: "이 링크로는 들어갈 수 없어요",
      badLinkHint: "공유가 끝났거나, 링크가 바뀌었거나, 주소 끝(# 뒤)이 잘렸어요. 보낸 사람에게 새 링크를 받으세요.",
      full: "이 캔버스에 들어올 수 있는 인원이 가득 찼어요. 나중에 다시 시도하세요.",
      down: "지금은 실시간 공유를 쓸 수 없어요. 나중에 다시 시도하세요.",
      ended: "공유가 끝났어요",
      endedBy: (o) => `${o ? `${o} 님이` : "공유한 사람이"} 공유를 끝냈어요. 보던 내용은 이 탭에서 지웠어요.`,
      linkChanged: "링크가 바뀌었어요",
      linkChangedHint: "이 링크는 더 쓸 수 없어서 보던 내용을 이 탭에서 지웠어요. 보낸 사람에게 새 링크를 받으세요.",
      stale: "연결이 끊긴 지 오래돼 화면을 지웠어요",
      staleHint: "다시 연결되면 이어서 보여요. 이 탭에서 계속 연결을 시도하고 있어요.",
    }
  : {
      connecting: "Connecting…",
      badLink: "This link can't be opened",
      badLinkHint: "The share ended, the link was changed, or the end of the address (after #) was cut off. Ask for a new link.",
      full: "This canvas has as many guests as it can take. Try again later.",
      down: "Live share isn't available right now. Try again later.",
      ended: "The share has ended",
      endedBy: (o) => `${o || "The owner"} ended the share. What you were looking at has been cleared from this tab.`,
      linkChanged: "This link was changed",
      linkChangedHint: "This link no longer works, so what you were looking at has been cleared from this tab. Ask for a new link.",
      stale: "Disconnected for a while, so the view was cleared",
      staleHint: "It picks up again once the connection is back. This tab keeps trying.",
    };
const msgBox = document.getElementById("msg");
const msgText = document.getElementById("msg-text");
function show(title, hint = "", extra = null) {
  msgBox.hidden = false;
  msgText.textContent = "";
  msgBox.querySelector("h1")?.remove();
  msgBox.querySelector(".extra")?.remove();
  if (extra) {
    const p = document.createElement("p");
    p.className = "extra";
    p.append(extra);
    msgText.after(p);
  }
  if (hint) {
    const h = document.createElement("h1");
    h.textContent = title;
    msgText.before(h);
    msgText.textContent = hint;
  } else msgText.textContent = title;
  // Dropping the frame drops everything the guest canvas held (its board files live in that page's memory only)
  frameEl?.remove();
  frameEl = null;
}

// The link: from the address (then taken out of it), or from this tab's earlier visit
const KEY = "easel-live:link";
let hash = parseFragment(location.hash) || parseCloudFragment(location.hash) ? location.hash : "";
if (hash) {
  try {
    sessionStorage.setItem(KEY, hash);
  } catch {}
} else {
  try {
    hash = sessionStorage.getItem(KEY) ?? "";
  } catch {}
}
history.replaceState(null, "", location.pathname + location.search);
const cloudLink = parseCloudFragment(hash);
let link = cloudLink ? null : parseFragment(hash);

let frameEl = null;
let ws = null;
let hello = null; // the owner's hello (role, owner, title, you)
let roomReady = false; // the guest canvas said it is listening
let everOpen = false;
let tries = 0;
let done = false; // ended, link changed or refused: no more reconnecting
// Cut off for staleMs (10 minutes) without hearing the owner: the last view is cleared (an ended share we could not hear about must
// not stay on screen for days), but we keep trying; when the owner answers again the canvas reopens and the guest rejoins by name
const STALE_MS = Number(cfg.staleMs) > 0 ? Number(cfg.staleMs) : 10 * 60 * 1000;
let staleTimer = null;
let stale = false;
let joinedName = ""; // the name the guest joined with, so a reopened canvas joins again without asking
const pending = new Map(); // shell request id → { rid, parts }
let nextId = 0;

if (cloudLink) {
  // An Easel Cloud copy: the same board host, the copy read from the cloud instead of the owner's Easel through the relay
  if (!cfg.cloud || !cfg.room) show(T.badLink, T.badLinkHint);
  else {
    const { runCloud, CT } = await import("./cloud.js");
    msgText.textContent = CT.loading;
    await runCloud(cloudLink, cfg, {
      room: cfg.room,
      frame: () => frameEl,
      show,
      openRoom: () => {
        if (frameEl) return;
        frameEl = document.createElement("iframe");
        frameEl.src = `${cfg.room}/?room=${cloudLink.id}`;
        frameEl.title = "Easel";
        frameEl.allow = "clipboard-write";
        document.body.append(frameEl);
        msgBox.hidden = true;
      },
    });
  }
} else if (!link || !cfg.relay || !cfg.room) show(T.badLink, T.badLinkHint);
else {
  msgText.textContent = T.connecting;
  // The guest canvas starts loading now, while the key is derived and the relay answers: it shows "Connecting…" until hello
  openRoom();
  const { key, linkId } = await deriveLink(link.secret, link.room);
  const toRoom = (m, transfer = []) => frameEl?.contentWindow?.postMessage(m, cfg.room, transfer);
  const sendSealed = async (hdr, body) => {
    if (ws?.readyState === 1) ws.send(frame(KIND.DATA, 0, await seal(key, link.room, "g2o", hdr, body)));
  };

  function openRoom() {
    if (done) return;
    if (frameEl) return;
    frameEl = document.createElement("iframe");
    frameEl.src = `${cfg.room}/?room=${link.room}`;
    frameEl.title = "Easel";
    frameEl.allow = "clipboard-write";
    document.body.append(frameEl);
    msgBox.hidden = true;
  }

  // From the guest canvas: its requests, its name, its cursor
  window.addEventListener("message", async (e) => {
    if (!frameEl || e.origin !== cfg.room || e.source !== frameEl.contentWindow) return;
    const m = e.data ?? {};
    if (m.t === "ready") {
      roomReady = true;
      if (hello) toRoom({ t: "hello", ...hello, ...(joinedName ? { rejoin: joinedName } : {}) });
    } else if (m.t === "req" && Number.isInteger(m.id) && (m.m === "GET" || m.m === "POST") && typeof m.p === "string" && m.p.startsWith("/")) {
      // Not connected: answered at once, so the canvas shows what it already has (and a placeholder for the rest)
      if (ws?.readyState !== 1) return toRoom({ t: "res", id: m.id, status: 503, type: "text/plain", body: new ArrayBuffer(0) });
      const id = ++nextId;
      pending.set(id, { rid: m.id, parts: [] });
      await sendSealed({ t: "req", id, m: m.m, p: m.p }, m.body instanceof ArrayBuffer ? new Uint8Array(m.body) : new Uint8Array(0));
    } else if (m.t === "join" && typeof m.name === "string") {
      joinedName = m.name.slice(0, 40);
      await sendSealed({ t: "join", name: joinedName });
    }
    else if (m.t === "pres") await sendSealed({ t: "pres", at: m.at && Number.isFinite(m.at.x) && Number.isFinite(m.at.y) ? { x: m.at.x, y: m.at.y } : null });
    else if (m.t === "close") window.close();
  });

  function startStale() {
    staleTimer ??= setTimeout(() => {
      if (done) return;
      stale = true;
      show(T.stale, T.staleHint);
    }, STALE_MS);
  }
  /** The owner is reachable again. After the view was cleared: a fresh canvas, which asks for hello when it is ready (true) */
  function backFromStale() {
    clearTimeout(staleTimer);
    staleTimer = null;
    if (!stale) return false;
    stale = false;
    roomReady = false;
    openRoom();
    return true;
  }

  function connect() {
    ws = new WebSocket(`${cfg.relay}/${link.room}?as=guest`);
    ws.binaryType = "arraybuffer";
    ws.onopen = () => {
      if (done) return ws.close();
      everOpen = true;
      ws.send(frame(KIND.HELLO, 0, text(linkId)));
    };
    ws.onmessage = async (e) => {
      const f = unframe(new Uint8Array(e.data));
      if (!f) return;
      if (f.kind === KIND.AWAY) return startStale(), toRoom({ t: "state", s: "off" });
      if (f.kind === KIND.BACK) return backFromStale() || toRoom({ t: "state", s: "back" });
      if (f.kind !== KIND.DATA) return;
      let msg;
      try {
        msg = await open(key, link.room, "o2g", f.payload);
      } catch {
        return;
      }
      const h = msg.hdr;
      if (h.t === "hello") {
        tries = 0; // reset only once the owner answered (a relay that closes at once must not be retried in a tight loop)
        hello = { role: h.role, owner: String(h.owner ?? ""), title: String(h.title ?? ""), you: h.you };
        if (!backFromStale() && roomReady) toRoom({ t: "hello", ...hello });
      } else if (h.t === "res") {
        const p = pending.get(h.id);
        if (!p) return;
        p.parts.push(msg.body.slice());
        if (!h.last) return;
        pending.delete(h.id);
        let all = new Uint8Array(p.parts.reduce((n, x) => n + x.length, 0));
        let o = 0;
        for (const x of p.parts) all.set(x, o), (o += x.length);
        // Text comes deflated (the owner packs it before sealing; sealed bytes do not compress on the way)
        if (h.z === "deflate-raw") {
          try {
            all = new Uint8Array(await new Response(new Blob([all]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
          } catch {
            return toRoom({ t: "res", id: p.rid, status: 502, type: "text/plain", body: new ArrayBuffer(0) });
          }
        }
        toRoom({ t: "res", id: p.rid, status: h.status, type: h.type, body: all.buffer }, [all.buffer]);
      } else if (h.t === "ev" || h.t === "people" || h.t === "pres") {
        // The owner may rename while on: their entry in people is the name "ended by" uses
        const o = h.t === "people" && Array.isArray(h.people) ? h.people.find((p) => p?.owner) : null;
        if (o && hello) hello.owner = String(o.name ?? "");
        toRoom(h);
      }
    };
    ws.onclose = (e) => {
      for (const [, p] of pending) toRoom({ t: "res", id: p.rid, status: 503, type: "text/plain", body: new ArrayBuffer(0) });
      pending.clear();
      const forget = () => {
        done = true;
        try {
          sessionStorage.removeItem(KEY);
        } catch {}
      };
      // Two ways it is over for good, and both clear what this tab was showing: the owner pressed Stop, or the link was replaced
      if (e.code === CLOSE.ENDED) return forget(), show(T.ended, T.endedBy(hello?.owner ?? ""));
      if (e.code === CLOSE.LINK) return forget(), hello ? show(T.linkChanged, T.linkChangedHint) : show(T.badLink, T.badLinkHint);
      if (e.code === CLOSE.NO_ROOM && !hello) return forget(), show(T.badLink, T.badLinkHint);
      if (e.code === CLOSE.FULL && !hello) return (done = true), show(T.full);
      if (!everOpen && tries >= 2) return show(T.down);
      // Anything else is the connection, not the share: the owner's laptop slept, Easel quit without Stop, the network or the relay
      // dropped (GONE, NO_ROOM after we were in, a plain close). The canvas keeps the last state and says so; we keep trying.
      toRoom({ t: "state", s: "off" });
      startStale();
      setTimeout(connect, Math.min(15000, 500 * 2 ** tries++));
    };
  }
  connect();
}
