// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// The live-share link page. Reads #<room>.<secret>, takes it out of the address bar at once (kept for this tab in sessionStorage so a
// reload still works), derives the link key, joins the room on the relay, and seals and opens every frame. The guest canvas runs in
// a frame on the board host (window.EASEL_LIVE.room); it only ever gets plaintext replies to its own requests and the room's
// events, and can ask only for what the owner's allow-list answers.
import { CLOSE, KIND, deriveLink, frame, open, parseFragment, seal, text, unframe } from "./proto.js";

const cfg = window.EASEL_LIVE ?? {};
const ko = /^ko($|[-_])/i.test(navigator.language ?? "");
const T = ko
  ? {
      connecting: "잇는 중…",
      badLink: "이 링크로는 들어갈 수 없어요",
      badLinkHint: "공유가 끝났거나, 링크가 바뀌었거나, 주소 끝(# 뒤)이 잘렸어요. 보낸 사람에게 새 링크를 받아요.",
      full: "이 캔버스에 들어올 수 있는 사람이 꽉 찼어요. 나중에 다시 해 봐요.",
      down: "지금은 실시간 공유를 쓸 수 없어요. 나중에 다시 해 봐요.",
      ended: "공유가 끝났어요.",
    }
  : {
      connecting: "Connecting…",
      badLink: "This link can't be opened",
      badLinkHint: "The share ended, the link was changed, or the end of the address (after #) was cut off. Ask for a new link.",
      full: "This canvas has as many guests as it can take. Try again later.",
      down: "Live share isn't available right now. Try again later.",
      ended: "The share has ended.",
    };
const msgBox = document.getElementById("msg");
const msgText = document.getElementById("msg-text");
function show(title, hint = "") {
  msgBox.hidden = false;
  msgText.textContent = "";
  msgBox.querySelector("h1")?.remove();
  if (hint) {
    const h = document.createElement("h1");
    h.textContent = title;
    msgText.before(h);
    msgText.textContent = hint;
  } else msgText.textContent = title;
  frameEl?.remove();
  frameEl = null;
}

// The link: from the address (then taken out of it), or from this tab's earlier visit
const KEY = "easel-live:link";
let link = parseFragment(location.hash);
if (link) {
  try {
    sessionStorage.setItem(KEY, location.hash);
  } catch {}
} else {
  try {
    link = parseFragment(sessionStorage.getItem(KEY) ?? "");
  } catch {}
}
history.replaceState(null, "", location.pathname + location.search);

let frameEl = null;
let ws = null;
let hello = null; // the owner's hello (role, owner, title, you)
let roomReady = false; // the guest canvas said it is listening
let everOpen = false;
let tries = 0;
const pending = new Map(); // shell request id → { rid, parts }
let nextId = 0;

if (!link || !cfg.relay || !cfg.room) show(T.badLink, T.badLinkHint);
else {
  msgText.textContent = T.connecting;
  const { key, linkId } = await deriveLink(link.secret, link.room);
  const toRoom = (m, transfer = []) => frameEl?.contentWindow?.postMessage(m, cfg.room, transfer);
  const sendSealed = async (hdr, body) => {
    if (ws?.readyState === 1) ws.send(frame(KIND.DATA, 0, await seal(key, link.room, "g2o", hdr, body)));
  };

  function openRoom() {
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
      if (hello) toRoom({ t: "hello", ...hello });
    } else if (m.t === "req" && Number.isInteger(m.id) && (m.m === "GET" || m.m === "POST") && typeof m.p === "string" && m.p.startsWith("/")) {
      const id = ++nextId;
      pending.set(id, { rid: m.id, parts: [] });
      await sendSealed({ t: "req", id, m: m.m, p: m.p }, m.body instanceof ArrayBuffer ? new Uint8Array(m.body) : new Uint8Array(0));
    } else if (m.t === "join" && typeof m.name === "string") await sendSealed({ t: "join", name: m.name.slice(0, 40) });
    else if (m.t === "pres") await sendSealed({ t: "pres", at: m.at && Number.isFinite(m.at.x) && Number.isFinite(m.at.y) ? { x: m.at.x, y: m.at.y } : null });
    else if (m.t === "close") window.close();
  });

  function connect() {
    ws = new WebSocket(`${cfg.relay}/${link.room}?as=guest`);
    ws.binaryType = "arraybuffer";
    ws.onopen = () => {
      everOpen = true;
      tries = 0;
      ws.send(frame(KIND.HELLO, 0, text(linkId)));
    };
    ws.onmessage = async (e) => {
      const f = unframe(new Uint8Array(e.data));
      if (!f) return;
      if (f.kind === KIND.AWAY) return toRoom({ t: "state", s: "away" });
      if (f.kind === KIND.BACK) return toRoom({ t: "state", s: "back" });
      if (f.kind !== KIND.DATA) return;
      let msg;
      try {
        msg = await open(key, link.room, "o2g", f.payload);
      } catch {
        return;
      }
      const h = msg.hdr;
      if (h.t === "hello") {
        hello = { role: h.role, owner: String(h.owner ?? ""), title: String(h.title ?? ""), you: h.you };
        openRoom();
        if (roomReady) toRoom({ t: "hello", ...hello });
      } else if (h.t === "res") {
        const p = pending.get(h.id);
        if (!p) return;
        p.parts.push(msg.body.slice());
        if (!h.last) return;
        pending.delete(h.id);
        const all = new Uint8Array(p.parts.reduce((n, x) => n + x.length, 0));
        let o = 0;
        for (const x of p.parts) all.set(x, o), (o += x.length);
        toRoom({ t: "res", id: p.rid, status: h.status, type: h.type, body: all.buffer }, [all.buffer]);
      } else if (h.t === "ev" || h.t === "people" || h.t === "pres") toRoom(h);
    };
    ws.onclose = (e) => {
      if (e.code === CLOSE.ENDED) {
        try {
          sessionStorage.removeItem(KEY);
        } catch {}
        return frameEl ? toRoom({ t: "state", s: "ended" }) : show(T.ended);
      }
      if (e.code === CLOSE.LINK || e.code === CLOSE.NO_ROOM) {
        try {
          sessionStorage.removeItem(KEY);
        } catch {}
        // The owner's room is gone (Easel closed long ago, or the relay restarted) after we were in: it ended for us
        if (e.code === CLOSE.NO_ROOM && hello) return toRoom({ t: "state", s: "ended" });
        return show(T.badLink, T.badLinkHint);
      }
      if (e.code === CLOSE.FULL) return show(T.full);
      if (!everOpen && tries >= 2) return show(T.down);
      // A dropped connection (network, a slow socket): try again; the canvas says "Reconnecting…" meanwhile
      toRoom({ t: "state", s: "away" });
      for (const [, p] of pending) toRoom({ t: "res", id: p.rid, status: 503, type: "text/plain", body: new ArrayBuffer(0) });
      pending.clear();
      setTimeout(connect, Math.min(15000, 500 * 2 ** tries++));
    };
  }
  connect();
}
