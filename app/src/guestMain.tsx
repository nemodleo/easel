// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// The live-share guest page (vite --mode guest), on the board host (room.easel…), inside the shell page that holds the key
// (app/live/shell). The same page shows an Easel Cloud copy: the shell then answers from the copy (hello carries `cloud`), there is
// nobody else here, and a view link asks for no name. It never talks to the network: every request goes up to the shell by postMessage, and the shell seals it to the
// owner. Boards are frames under /b/<room>/…, which the service worker (app/live/room/sw.js) answers through this page.
// window.EASEL_LIVE = { shell: "<shell origin>" } comes from config.js next to it.
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import type { Tokens } from "./ds";
import type { ViewerEdit } from "./guestEdit";
import type { Comment } from "./Inspector";
import type { SharedView } from "./follow";
import { createSource, type LivePeer, type LivePerson, type LiveRole, type LiveSel, type LiveViewport } from "./live";
import { lang, strings } from "./strings";
import type { Board, ExportData, ScreenSource } from "./types";
import { ToastHost, useToast } from "./ui";
import { Viewer } from "./Viewer";
import "./style.css";

declare global {
  interface Window {
    EASEL_LIVE?: { shell: string };
  }
}

type Res = { status: number; type: string; body: ArrayBuffer };
type Hello = { role: LiveRole; owner: string; title: string; you: { id: number; color: string }; rejoin?: string; cloud?: { at: string; report: string } };
type FromShell =
  | ({ t: "hello" } & Hello)
  | { t: "people"; people: LivePerson[] }
  | { t: "pres"; peers: LivePeer[]; sels?: LiveSel[]; vps?: LiveViewport[] }
  | { t: "ev"; ev: { type: string; file?: string; kind?: string; via?: string; stamp?: string; editing?: boolean; path?: string; name?: string } }
  | { t: "state"; s: "off" | "back" }
  | ({ t: "res"; id: number } & Res);

const SHELL = window.EASEL_LIVE?.shell ?? "";
const room = new URLSearchParams(location.search).get("room") ?? "";
const NAME_KEY = "easel-live:name";
const enc = new TextEncoder();
const dec = new TextDecoder();

// ---- transport: requests to the shell, at most a few at a time, and what was already received ----
// Everything a guest has seen is kept in this page's memory, keyed by path: the board list, comments, board pages and the files they
// load. It goes when the tab (or the shell's frame, on Stop or a changed link) goes; nothing is written to disk. Paths are versions
// here: the owner says which file changed (file-changed: the board, or `via` the stylesheet or image under it), only that entry
// stops being fresh, and a board edit costs its page alone. While disconnected, the last answer for a path is served as it is.
let nextId = 0;
let online = false;
let lastAt = 0; // when the owner last sent something
const waiting = new Map<number, (r: Res) => void>();
const cache = new Map<string, Res>();
const fresh = new Set<string>();
const keepable = (m: string, p: string) => m === "GET" && !p.startsWith("/api/");
const unavailable = (): Res => ({ status: 503, type: "text/plain", body: new ArrayBuffer(0) });
/** At most this many requests travel at once (a 40-board canvas must not flood the tunnel); the canvas asks in view order */
const MAX_INFLIGHT = 6;
let inflight = 0;
const queue: (() => void)[] = [];
const pump = () => {
  while (inflight < MAX_INFLIGHT && queue.length) queue.shift()!();
};
function request(m: string, p: string, body?: unknown): Promise<Res> {
  const keep = keepable(m, p);
  if (keep && cache.has(p) && (fresh.has(p) || !online)) return Promise.resolve(cache.get(p)!);
  if (!online) return Promise.resolve(unavailable());
  const buf = body === undefined ? undefined : enc.encode(JSON.stringify(body)).buffer;
  return new Promise((resolve) => {
    const go = () => {
      inflight++;
      const id = ++nextId;
      waiting.set(id, (r) => {
        inflight--;
        pump();
        if (keep && r.status === 200) cache.set(p, r), fresh.add(p);
        // Dropped mid-way: what we had before is still the best answer
        resolve(r.status >= 500 && keep && cache.has(p) ? cache.get(p)! : r);
      });
      window.parent.postMessage({ t: "req", id, m, p, body: buf }, SHELL, buf ? [buf] : []);
    };
    // The board list and comments go first: they decide what the canvas shows
    if (p.startsWith("/api/")) queue.unshift(go);
    else queue.push(go);
    pump();
  });
}
/** No longer current: asked again on next use (the last answer stays for when the connection drops) */
function stale(test: (path: string) => boolean) {
  for (const k of [...fresh]) {
    let path = k.split("?")[0];
    try {
      path = decodeURIComponent(path);
    } catch {}
    if (test(path)) fresh.delete(k);
  }
}
async function getJson<T>(p: string): Promise<T> {
  const r = await request("GET", p);
  if (r.status !== 200) throw new Error(`${r.status}`);
  return JSON.parse(dec.decode(r.body)) as T;
}
const post = (msg: object) => window.parent.postMessage(msg, SHELL);

/** A board the guest never received, asked while disconnected: a quiet page in its frame instead of an error */
const notLoaded = () =>
  enc.encode(
    `<!doctype html><meta charset="utf-8"><style>html,body{height:100%;margin:0}body{display:grid;place-items:center;background:#f4f3f0;color:#6b6b66;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Apple SD Gothic Neo","Noto Sans KR",sans-serif}@media (prefers-color-scheme:dark){body{background:#232322;color:#a9a9a3}}</style><p>${strings.live.notLoaded}</p>`,
  ).buffer;

// The service worker asks for board files; answered with the same transport (and cache), the bytes handed over, not copied
navigator.serviceWorker?.addEventListener("message", (e) => {
  if (e.data?.t !== "fetch" || !e.ports[0]) return;
  const port = e.ports[0];
  const p = String(e.data.p);
  void request("GET", p).then((r) => {
    const doc = /\.html?(\?|$)/i.test(p) || p.split("?")[0].endsWith("/");
    if (r.status >= 500 && doc) return port.postMessage({ status: 200, type: "text/html; charset=utf-8", body: notLoaded() });
    const body = r.body.slice(0);
    port.postMessage({ status: r.status, type: r.type, body }, [body]);
  });
});

async function serviceWorker() {
  // Only board frames (/b/…) are the worker's; an earlier build registered it for the whole host, which made this page wait for it
  for (const r of await navigator.serviceWorker.getRegistrations()) if (!new URL(r.scope).pathname.startsWith("/b/")) void r.unregister();
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/b/" });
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
    if (m.status < 500) lastAt = Date.now();
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
    return;
  }
  if (m?.t === "ev" || m?.t === "hello" || m?.t === "people") lastAt = Date.now();
  for (const f of listeners) f(m);
});

const encodePath = (f: string) => f.split("/").map(encodeURIComponent).join("/");

// Others' cursors and viewports: kept outside React state, so 20 updates a second render the cursor layer and nothing else
const peerSource = createSource<LivePeer[]>([]);
const viewSource = createSource<LiveViewport[]>([]);
const same = <T,>(a: T, b: T) => JSON.stringify(a) === JSON.stringify(b);

/** What this guest looks at goes to the owner as a small request (the link page passes requests on as they are): one at a time,
 *  the newest waiting while one travels, so a slow connection sends fewer, never a queue of old ones */
let viewBusy = false;
let viewNext: { v: SharedView | null } | null = null;
function sendView(v: SharedView | null) {
  if (viewBusy) return void (viewNext = { v });
  viewBusy = true;
  void request("POST", "/api/guest/view", v ?? {}).finally(() => {
    viewBusy = false;
    const n = viewNext;
    viewNext = null;
    if (n) sendView(n.v);
  });
}

function Guest() {
  const [hello, setHello] = useState<Hello | null>(null);
  const helloRef = useRef<Hello | null>(null);
  helloRef.current = hello;
  const [people, setPeople] = useState<LivePerson[]>([]);
  // off: the connection dropped (the owner's laptop slept, Easel quit without Stop, the network): the last state stays, read-only
  const [conn, setConn] = useState<"wait" | "on" | "off">("wait");
  const [offAt, setOffAt] = useState(0);
  const [joined, setJoined] = useState<string | null>(null);
  const [data, setData] = useState<{ board: Board; files: string[] } | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [reloadKeys, setReloadKeys] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(false);
  const joinedRef = useRef<string | null>(null);
  const stampsRef = useRef<Record<string, string> | null>(null);
  const youRef = useRef<number | null>(null);
  // Edit link: whether the owner has editing open, this guest's undo/redo, the project's tokens, others' selections
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [counts, setCounts] = useState({ canUndo: false, canRedo: false });
  const [tokens, setTokens] = useState<Tokens | null>(null);
  const [sels, setSels] = useState<LiveSel[]>([]);
  const [edited, setEdited] = useState<ViewerEdit["edited"]>(null);
  const editingRef = useRef(false);
  editingRef.current = editing;
  const ownerRef = useRef("");
  ownerRef.current = hello?.owner ?? "";
  const loadEditState = () =>
    getJson<{ editing: boolean; canUndo: boolean; canRedo: boolean; tokens: Tokens | null }>("/api/guest/state").then(
      (d) => {
        setEditing(!!d.editing);
        setCounts({ canUndo: !!d.canUndo, canRedo: !!d.canRedo });
        setTokens(d.tokens?.registered ? d.tokens : null);
      },
      () => {},
    );

  const bump = (files: string[]) => files.length && setReloadKeys((k) => Object.fromEntries([...Object.entries(k), ...files.map((f) => [f, (k[f] ?? 0) + 1])]));
  /** The board list; after a reconnect, boards whose render stamp moved meanwhile are redrawn (and what they load asked again) */
  const loadBoard = async (resume = false) => {
    try {
      const d = await getJson<{ board: Board; files: string[]; stamps?: Record<string, string> }>("/api/board");
      const before = stampsRef.current;
      stampsRef.current = d.stamps ?? {};
      if (resume && before) {
        const moved = d.files.filter((f) => before[f] !== stampsRef.current![f]);
        if (moved.length) {
          const pages = new Set(moved.map((f) => `/screens/${f}`));
          stale((p) => pages.has(p) || !/\.html?$/i.test(p));
          bump(moved);
        }
      }
      setData({ board: d.board, files: d.files });
    } catch {}
  };
  const loadComments = () => getJson<{ comments: Comment[] }>("/api/comments").then((d) => setComments(d.comments), () => {});

  useEffect(() => {
    const on = (m: FromShell) => {
      if (m.t === "hello" || (m.t === "state" && m.s === "back")) {
        if (m.t === "hello") setHello(m), (youRef.current = m.you.id);
        // A cloud copy by a view link: nothing is posted, so no name is asked
        if (m.t === "hello" && m.cloud && m.role !== "comment" && joinedRef.current == null) (joinedRef.current = ""), setJoined("");
        const resume = !online && stampsRef.current != null;
        online = true;
        setConn("on");
        // After a reconnect the shell is a new guest to the owner: say who we are again, then catch up on what changed
        if (m.t === "hello" && joinedRef.current) post({ t: "join", name: joinedRef.current });
        // A canvas the shell reopened after clearing a long-cut view: join again under the same name, without asking
        else if (m.t === "hello" && m.rejoin) join(m.rejoin);
        void loadBoard(resume);
        void loadComments();
        if ((m.t === "hello" ? m.role : helloRef.current?.role) === "edit") void loadEditState();
      } else if (m.t === "state") {
        online = false;
        setConn("off");
        setOffAt(lastAt || Date.now());
        peerSource.set([]);
        viewSource.set([]);
      } else if (m.t === "people") {
        setPeople(m.people.filter((p) => p.id !== youRef.current));
        const o = m.people.find((p) => p.owner);
        if (o) setHello((h) => (h && h.owner !== o.name ? { ...h, owner: o.name } : h));
      }
      else if (m.t === "pres") {
        if (!same(peerSource.get(), m.peers ?? [])) peerSource.set(m.peers ?? []);
        if (!same(viewSource.get(), m.vps ?? [])) viewSource.set(m.vps ?? []);
        // A new array only when the selections changed: the viewer renders for these
        setSels((old) => (same(old, m.sels ?? []) ? old : (m.sels ?? [])));
      }
      else if (m.t === "ev") {
        const ev = m.ev;
        if (ev.type === "file-changed" && ev.file) {
          const page = `/screens/${ev.file}`;
          const via = ev.via ? `/${ev.via}` : null;
          stale((p) => p === page || p === via || (via != null && p === `/screens/${ev.via}`));
          if (ev.stamp && stampsRef.current) stampsRef.current[ev.file] = ev.stamp;
          if (ev.kind === "change") bump([ev.file]);
          else void loadBoard();
        } else if (ev.type === "live-edit") {
          const on = !!ev.editing;
          if (on !== editingRef.current) toast(on ? { tone: "ok", text: strings.live.editReopened } : { text: strings.live.editStoppedBy(ownerRef.current), ms: 6000 });
          setEditing(on);
          if (on) void loadEditState();
        } else if (ev.type === "live-edited" && ev.file != null) setEdited({ file: ev.file, path: ev.path ?? "", name: ev.name ?? "", at: Date.now() });
        else if (ev.type === "board-changed") void loadBoard();
        else if (ev.type === "comments-changed") void loadComments();
      }
    };
    listeners.add(on);
    return () => void listeners.delete(on);
  }, []);

  useEffect(() => {
    void serviceWorker().then(
      () => setReady(true),
      () => setReady(true), // no service worker (private mode in some browsers): boards will not load, the rest still works
    );
    post({ t: "ready" });
  }, []);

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
  const offline = conn === "off" ? new Date(offAt).toLocaleTimeString(lang === "ko" ? "ko-KR" : "en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : null;

  /** One guest edit request; the reason shown when it is refused (editing stopped, the element changed, too fast) */
  const editReq = async (p: string, body: object) => {
    const r = await request("POST", p, body);
    let b: { error?: string; canUndo?: boolean; canRedo?: boolean; by?: string | null; blocked?: boolean } = {};
    try {
      b = JSON.parse(dec.decode(r.body));
    } catch {}
    if (typeof b.canUndo === "boolean") setCounts({ canUndo: b.canUndo, canRedo: !!b.canRedo });
    if (r.status === 403 && /stopped/.test(b.error ?? "")) {
      if (editingRef.current) toast({ text: strings.live.editStoppedBy(ownerRef.current), ms: 6000 });
      setEditing(false);
    }
    return { status: r.status, body: b };
  };
  const edit: ViewerEdit | undefined =
    hello?.role === "edit"
      ? {
          state: conn !== "on" ? "offline" : editing ? "on" : "stopped",
          ...counts,
          tokens,
          sels: conn === "on" && editing ? sels : [],
          edited,
          op: async (body) => {
            // Disconnected: nothing is sent (no offline merge); the reason instead of a failure
            if (!online) return toast({ text: strings.live.editOffline }), false;
            const r = await editReq("/api/guest/edit", body);
            if (r.status === 200) return true;
            if (r.status !== 403) toast({ tone: "error", text: strings.live.editFailed });
            return false;
          },
          undo: async () => {
            const r = await editReq("/api/guest/undo", {});
            if (r.status === 409 && r.body.blocked) toast({ text: strings.live.undoBlocked(r.body.by ?? null) });
          },
          redo: async () => {
            const r = await editReq("/api/guest/redo", {});
            if (r.status === 409 && r.body.blocked) toast({ text: strings.live.redoBlocked(r.body.by ?? null) });
          },
          select: (sel) => {
            if (editingRef.current && online) void request("POST", "/api/guest/select", sel ?? { file: null });
          },
        }
      : undefined;

  const send = async (body: object) => {
    const r = await request("POST", "/api/comments", body);
    if (r.status !== 200) throw new Error(`${r.status}`);
    void loadComments();
  };

  return (
    <>
      {/* The board list shows as soon as it arrives; boards mount once the service worker can answer their frames */}
      {exportData && hello && ready ? (
        <Viewer
          data={exportData}
          live={{
            role: hello.role,
            owner: hello.owner,
            people: conn === "on" ? people : [],
            peers: peerSource,
            views: viewSource,
            sharing: !!joined && conn === "on" && !hello.cloud,
            onView: hello.cloud ? () => {} : sendView,
            reloadKeys,
            screens,
            offline,
            onCursor: (at) => joined && conn === "on" && !hello.cloud && post({ t: "pres", at }),
            onComment: (file, text) => send({ file, path: "", text }),
            onReply: (id, text) => send({ action: "reply", id, text }),
            edit,
            cloud: hello.cloud,
          }}
        />
      ) : (
        <div className="loading" role="status">
          {conn === "off" ? strings.live.reconnecting : strings.live.connecting}
        </div>
      )}
      {hello && joined == null && <NamePrompt hello={hello} onJoin={join} />}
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
          {hello.role === "edit" ? strings.live.canEdit : hello.role === "comment" ? strings.live.canComment : strings.live.canView}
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
else
  createRoot(document.getElementById("root")!).render(
    <ToastHost>
      <Guest />
    </ToastHost>,
  );
