// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// The live-share guest page (vite --mode guest), on the board host (easel-room…), inside the shell page that holds the key
// (app/live/shell). It never talks to the network: every request goes up to the shell by postMessage, and the shell seals it to the
// owner. Boards are frames under /b/<room>/…, which the service worker (app/live/room/sw.js) answers through this page.
// window.EASEL_LIVE = { shell: "<shell origin>" } comes from config.js next to it.
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import type { Comment } from "./Inspector";
import type { LivePeer, LivePerson, LiveRole } from "./live";
import { lang, strings } from "./strings";
import type { Board, ExportData, ScreenSource } from "./types";
import { Viewer } from "./Viewer";
import "./style.css";

declare global {
  interface Window {
    EASEL_LIVE?: { shell: string };
  }
}

type Res = { status: number; type: string; body: ArrayBuffer };
type Hello = { role: LiveRole; owner: string; title: string; you: { id: number; color: string } };
type FromShell =
  | ({ t: "hello" } & Hello)
  | { t: "people"; people: LivePerson[] }
  | { t: "pres"; peers: LivePeer[] }
  | { t: "ev"; ev: { type: string; file?: string; kind?: string } }
  | { t: "state"; s: "away" | "back" | "ended" | "reconnecting" }
  | ({ t: "res"; id: number } & Res);

const SHELL = window.EASEL_LIVE?.shell ?? "";
const room = new URLSearchParams(location.search).get("room") ?? "";
const NAME_KEY = "easel-live:name";
const enc = new TextEncoder();
const dec = new TextDecoder();

// ---- transport: requests to the shell, and a cache for files that only change with a file-changed event ----
let nextId = 0;
const waiting = new Map<number, (r: Res) => void>();
const cache = new Map<string, Res>();
const cacheable = (m: string, p: string) => m === "GET" && !p.startsWith("/api/") && !/\.html?(\?|$)/i.test(p);
function request(m: string, p: string, body?: unknown): Promise<Res> {
  if (cacheable(m, p) && cache.has(p)) return Promise.resolve(cache.get(p)!);
  const id = ++nextId;
  const buf = body === undefined ? undefined : enc.encode(JSON.stringify(body)).buffer;
  return new Promise((resolve) => {
    waiting.set(id, (r) => {
      if (cacheable(m, p) && r.status === 200) cache.set(p, r);
      resolve(r);
    });
    window.parent.postMessage({ t: "req", id, m, p, body: buf }, SHELL, buf ? [buf] : []);
  });
}
async function getJson<T>(p: string): Promise<T> {
  const r = await request("GET", p);
  if (r.status !== 200) throw new Error(`${r.status}`);
  return JSON.parse(dec.decode(r.body)) as T;
}
const post = (msg: object) => window.parent.postMessage(msg, SHELL);

// The service worker asks for board files; answered with the same transport (and cache), the bytes handed over, not copied
navigator.serviceWorker?.addEventListener("message", (e) => {
  if (e.data?.t !== "fetch" || !e.ports[0]) return;
  const port = e.ports[0];
  void request("GET", String(e.data.p)).then((r) => {
    const body = r.body.slice(0);
    port.postMessage({ status: r.status, type: r.type, body }, [body]);
  });
});

async function serviceWorker() {
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const sw = reg.installing || reg.waiting || reg.active;
  if (sw && sw.state !== "activated") await new Promise<void>((r) => sw.addEventListener("statechange", () => sw.state === "activated" && r()));
}

// ---- the page ----
const listeners = new Set<(m: FromShell) => void>();
window.addEventListener("message", (e) => {
  // Only the shell (our parent, on its own origin); boards post their own messages and are ignored here
  if (e.origin !== SHELL || e.source !== window.parent) return;
  const m = e.data as FromShell;
  if (m?.t === "res") {
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
    return;
  }
  for (const f of listeners) f(m);
});

const encodePath = (f: string) => f.split("/").map(encodeURIComponent).join("/");

function Guest() {
  const [hello, setHello] = useState<Hello | null>(null);
  const [people, setPeople] = useState<LivePerson[]>([]);
  const [peers, setPeers] = useState<LivePeer[]>([]);
  const [conn, setConn] = useState<"on" | "away" | "ended">("on");
  const [joined, setJoined] = useState<string | null>(null);
  const [data, setData] = useState<{ board: Board; files: string[] } | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [reloadKeys, setReloadKeys] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(false);
  const joinedRef = useRef<string | null>(null);

  const loadBoard = () => getJson<{ board: Board; files: string[] }>("/api/board").then((d) => setData({ board: d.board, files: d.files }), () => {});
  const loadComments = () => getJson<{ comments: Comment[] }>("/api/comments").then((d) => setComments(d.comments), () => {});

  useEffect(() => {
    const on = (m: FromShell) => {
      if (m.t === "hello") {
        setHello(m);
        setConn("on");
        // After a reconnect the shell is a new guest to the owner: say who we are again
        if (joinedRef.current) post({ t: "join", name: joinedRef.current });
      } else if (m.t === "people") setPeople(m.people.filter((p) => p.id !== hello?.you.id));
      else if (m.t === "pres") setPeers(m.peers);
      else if (m.t === "state") setConn(m.s === "ended" ? "ended" : m.s === "back" ? "on" : "away");
      else if (m.t === "ev") {
        const ev = m.ev;
        if (ev.type === "file-changed" && ev.file) {
          if (!/\.html?$/i.test(ev.file)) cache.clear();
          if (ev.kind === "change") setReloadKeys((k) => ({ ...k, [ev.file!]: (k[ev.file!] ?? 0) + 1 }));
          else void loadBoard();
        } else if (ev.type === "board-changed") void loadBoard();
        else if (ev.type === "comments-changed") void loadComments();
      }
    };
    listeners.add(on);
    return () => void listeners.delete(on);
  }, [hello]);

  useEffect(() => {
    void serviceWorker().then(
      () => setReady(true),
      () => setReady(true), // no service worker (private mode in some browsers): boards will not load, the rest still works
    );
    post({ t: "ready" });
  }, []);
  useEffect(() => {
    if (!hello || !ready) return;
    void loadBoard();
    void loadComments();
  }, [hello, ready]);

  const join = (name: string) => {
    joinedRef.current = name;
    setJoined(name);
    try {
      localStorage.setItem(NAME_KEY, name);
    } catch {}
    post({ t: "join", name });
  };

  const screens = useMemo<ScreenSource>(() => ({ url: (f) => `/b/${room}/screens/${encodePath(f)}`, thumbs: false }), []);
  const exportData = useMemo<ExportData | null>(() => (data ? { version: 1, title: data.board.title, stamp: { at: new Date().toISOString() }, board: data.board, files: data.files, comments } : null), [data, comments]);

  const send = async (body: object) => {
    const r = await request("POST", "/api/comments", body);
    if (r.status !== 200) throw new Error(`${r.status}`);
    void loadComments();
  };

  return (
    <>
      {exportData && hello ? (
        <Viewer
          data={exportData}
          live={{
            role: hello.role,
            owner: hello.owner,
            people,
            peers: conn === "on" ? peers : [],
            reloadKeys,
            screens,
            onCursor: (at) => joined && conn === "on" && post({ t: "pres", at }),
            onComment: (file, text) => send({ file, path: "", text }),
            onReply: (id, text) => send({ action: "reply", id, text }),
          }}
        />
      ) : (
        <div className="loading" role="status">
          {strings.live.connecting}
        </div>
      )}
      {conn === "away" && (
        <div className="live-banner" role="status">
          {strings.live.reconnecting}
        </div>
      )}
      {hello && !joined && conn !== "ended" && <NamePrompt hello={hello} onJoin={join} />}
      {conn === "ended" && (
        <div className="live-modal-back">
          <div className="live-modal" role="alertdialog" aria-labelledby="live-ended">
            <h2 id="live-ended">{strings.live.ended(hello?.owner ?? "")}</h2>
            <p>{strings.live.endedHint}</p>
            <button className="btn live-wide quiet" onClick={() => post({ t: "close" })}>
              {strings.live.closeWindow}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function NamePrompt({ hello, onJoin }: { hello: Hello; onJoin: (name: string) => void }) {
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const ok = name.trim().length > 0;
  return (
    <div className="live-modal-back">
      <form
        className="live-modal"
        role="dialog"
        aria-labelledby="live-join"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onJoin(name.trim().slice(0, 40));
        }}
      >
        <h2 id="live-join">{strings.live.joinTitle(hello.owner)}</h2>
        {hello.title && <p className="live-sub">{hello.title}</p>}
        <label className="live-label">
          <span>{strings.live.nameLabel}</span>
          <input autoFocus value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="live-can">
          <span className="live-dot" aria-hidden="true" />
          {hello.role === "comment" ? strings.live.canComment : strings.live.canView}
        </p>
        <button className="btn live-wide" type="submit" disabled={!ok}>
          {strings.live.join}
        </button>
        <p className="live-sub small">{strings.live.nameKept}</p>
      </form>
    </div>
  );
}

document.documentElement.lang = lang;
// Opened on its own (not inside the shell page), there is nothing to show and nobody to ask
if (window.parent === window || !SHELL || !/^[A-Za-z0-9_-]{16}$/.test(room)) document.getElementById("root")!.textContent = strings.live.badLink;
else createRoot(document.getElementById("root")!).render(<Guest />);
