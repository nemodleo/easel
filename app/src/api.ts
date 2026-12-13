// AI-generated with Claude Code, 2026-10-09, reviewed by Hyun Park
// Server API and WebSocket calls. docs/dev/PLAN.md section 4.
import type { Board, BoardResponse } from "./types";

export const clientId = Math.random().toString(36).slice(2);
/** This browser (all its tabs, across reloads): steps it makes are "yours" and do not tag the boards */
export const browserId = (() => {
  try {
    let v = localStorage.getItem("design-canvas:browser");
    if (!v) localStorage.setItem("design-canvas:browser", (v = Math.random().toString(36).slice(2)));
    return v;
  } catch {
    return clientId;
  }
})();
let authorName = "";
/** The person's name sent with every write, so other browsers see who changed a board */
export const setAuthorName = (n: string) => void (authorName = n);
/** URI-encoded: a header takes Latin-1 only, and names can be in any script */
const who = (): Record<string, string> => ({ "X-Easel-Client": browserId, ...(authorName ? { "X-Easel-Author": encodeURIComponent(authorName) } : {}) });

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error ?? res.statusText), { status: res.status, body });
  return body as T;
}

/** A newer Easel on npm (see server/update.mjs), how this install updates, and the one-click update's phase */
export type UpdateInfo = {
  update: { current: string; latest: string; command: string; kind: string; self: boolean; why?: string } | null;
  current: string;
  state: { phase: "installing" | "restarting" | "failed"; to?: string; why?: string; detail?: string; command?: string } | null;
  busy: boolean;
};

export const api = {
  board: () => fetch("/api/board").then((r) => json<BoardResponse>(r)),
  /** A newer Easel on npm and the command that updates this install, or null (see server/update.mjs) */
  update: () => fetch("/api/update").then((r) => json<UpdateInfo>(r)),
  /** One click: install the new version and hand over to it (202), or why not (409 with why and the command) */
  applyUpdate: () => fetch("/api/update", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => ({}))) as { why?: string; command?: string } })),
  health: () => fetch("/api/health", { cache: "no-store" }).then((r) => json<{ pid: number }>(r)),
  saveBoard: (board: Board, label?: string) =>
    fetch("/api/board", {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...who() },
      body: JSON.stringify({ ...board, clientId, ...(label ? { label } : {}) }),
    }).then((r) => json<{ ok: true }>(r)),
  post: <T>(path: string, body: unknown) =>
    fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...who() }, body: JSON.stringify(body) }).then((r) => json<T>(r)),
  put: <T>(path: string, body: unknown) =>
    fetch(path, { method: "PUT", headers: { "Content-Type": "application/json", ...who() }, body: JSON.stringify(body) }).then((r) => json<T>(r)),
  get: <T>(path: string) => fetch(path).then((r) => json<T>(r)),
  /** POST that answers with a file (a PNG): the bytes, or the server's JSON error thrown like json() does */
  blob: (path: string, body: unknown) =>
    fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...who() }, body: JSON.stringify(body) }).then((r) => (r.ok ? r.blob() : json<never>(r))),
};

export type ServerEvent =
  /** The one-click update moved on (installing, restarting, failed): GET /api/update for it */
  | { type: "update-state" }
  /** hash: the file's content hash when the watcher read it (none for a board redrawn because a screen it embeds, or a file it
   *  loads, changed). stamp: the board's render stamp now (server/stamps.mjs) */
  | { type: "file-changed"; file: string; kind: "change" | "add" | "unlink"; hash?: string; via?: string; stamp?: string }
  | { type: "board-changed"; source: string | null }
  | { type: "selection-changed" }
  | { type: "comments-changed" }
  | { type: "history-changed" }
  | { type: "errors-changed" }
  | { type: "assets-changed" }
  | { type: "tokens-changed" }
  | { type: "app-changed" }
  | { type: "chat"; id: string; ev: import("./chat").ChatEvent }
  | { type: "hello"; boot: string }
  /** Where AI requests go changed (server/requests.mjs), or an agent connected or left */
  | { type: "requests-settings"; settings: import("./requests").Settings }
  | { type: "agents-changed" }
  | { type: "occupancy"; boards: import("./occupancy").Occupancy }
  /** Live share changed (on, off, a guest came or left): GET /api/live */
  | { type: "live" }
  /** Easel Cloud changed (sign-in, upload progress, a pull): GET /api/cloud */
  | { type: "cloud" }
  /** Guests' cursors on the canvas, world coordinates */
  | { type: "live-presence"; peers: import("./live").LivePeer[]; sels?: import("./live").LiveSel[]; vps?: import("./live").LiveViewport[] }
  /** Live share: someone saved an element (a guest, or the owner) */
  | { type: "live-edited"; file: string; path: string; name: string; guest: boolean };

let socket: WebSocket | null = null;
let editing: string | null = null;
/** The board this tab has an element selected on, for the server's "who is on which board": sent now, and again after a reconnect (a restarted server forgot it) */
export function reportEditing(file: string | null) {
  editing = file;
  if (socket?.readyState === 1) socket.send(JSON.stringify({ type: "editing", file, client: browserId, person: authorName || undefined }));
}

/** The owner's cursor on the canvas (world coordinates, null off the canvas), for live-share guests */
export function sendLiveCursor(at: { x: number; y: number } | null) {
  if (socket?.readyState === 1) socket.send(JSON.stringify({ type: "live-cursor", at }));
}

/** The owner's selected element ({ file, path }, or null), for live-share guests while editing is open ("(owner) editing") */
export function sendLiveSelect(sel: { file: string; path: string } | null) {
  if (socket?.readyState === 1) socket.send(JSON.stringify({ type: "live-select", sel }));
}

/** What the owner is looking at (follow.ts SharedView, or null), for live-share guests who follow them */
export function sendLiveView(view: import("./follow").SharedView | null) {
  if (socket?.readyState === 1) socket.send(JSON.stringify({ type: "live-view", view }));
}

/** WebSocket that reconnects 1 second after disconnecting */
export function connectEvents(onEvent: (e: ServerEvent) => void) {
  let ws: WebSocket | null = null;
  let closed = false;
  const open = () => {
    ws = socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    ws.onopen = () => editing && reportEditing(editing);
    ws.onmessage = (m) => {
      try {
        onEvent(JSON.parse(m.data));
      } catch {
        /* ignore */
      }
    };
    ws.onclose = () => {
      if (!closed) setTimeout(open, 1000);
    };
  };
  open();
  return () => {
    closed = true;
    ws?.close();
  };
}
