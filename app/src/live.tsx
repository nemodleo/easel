// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Live share in the app: the state the server reports (GET /api/live, refreshed on { type: "live" }), the guests' cursors, the owner's
// cursor sent back, the avatar stack in the top-right card and the "Live share" section at the top of the Share popover. Cursors and
// avatars are shared with the guest page (guestMain.tsx), which draws the same people.
import { useEffect, useState, useSyncExternalStore } from "react";

import { api, sendLiveCursor } from "./api";
import { Icon } from "./icons";
import { strings } from "./strings";
import { useToast } from "./ui";
import type { ViewStore } from "./viewStore";

export type LiveRole = "view" | "comment";
export type LivePeer = { id: number; name: string; color: string; x: number; y: number };
export type LivePerson = { id: number; name: string; color: string; role?: LiveRole; owner?: boolean };
export type LiveState = {
  status: "off" | "connecting" | "on" | "unavailable";
  /** On, but the relay connection dropped and is being retried (guests keep the last state meanwhile) */
  reconnecting?: boolean;
  error: string | null;
  relay: string;
  links: Partial<Record<LiveRole, string | null>>;
  guests: { id: number; name: string; role: LiveRole; color: string }[];
};

const OFF: LiveState = { status: "off", error: null, relay: "", links: {}, guests: [] };
let state: LiveState = OFF;
let peers: LivePeer[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

export function setLiveState(s: LiveState) {
  state = s;
  if (s.status !== "on") peers = [];
  emit();
}
export const refreshLive = () =>
  api.get<LiveState>("/api/live").then(setLiveState, () => {
    /* an older server: no live share */
  });
/** App events: the state changed, or the guests' cursors moved */
export function liveEvent(e: { type: string; peers?: LivePeer[] }) {
  if (e.type === "live") void refreshLive();
  else if (e.type === "live-presence") {
    peers = e.peers ?? [];
    emit();
  } else if (e.type === "hello") void refreshLive(); // reconnected: the server may have restarted (and the room with it)
}
export const useLiveState = () => useSyncExternalStore(subscribe, () => state, () => state);
export const useLivePeers = () => useSyncExternalStore(subscribe, () => peers, () => peers);

/** "owner" is the selection blue; guests have their own colour */
export const personColor = (c: string) => (c === "owner" ? "var(--select)" : c);
const initial = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? "?";

/** The owner's pointer on the canvas, at most 10 times a second, while a room is on */
export function useOwnerCursor(view: ViewStore, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const wrap = document.querySelector<HTMLElement>(".canvas-wrap");
    if (!wrap) return;
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pending: { x: number; y: number } | null = null;
    const flush = () => {
      timer = null;
      last = Date.now();
      sendLiveCursor(pending);
    };
    const move = (e: PointerEvent) => {
      const r = wrap.getBoundingClientRect();
      const v = view.get();
      pending = { x: (e.clientX - r.left - v.x) / v.zoom, y: (e.clientY - r.top - v.y) / v.zoom };
      if (timer) return;
      timer = setTimeout(flush, Math.max(0, 100 - (Date.now() - last)));
    };
    const leave = () => {
      pending = null;
      if (!timer) flush();
    };
    wrap.addEventListener("pointermove", move);
    wrap.addEventListener("pointerleave", leave);
    return () => {
      wrap.removeEventListener("pointermove", move);
      wrap.removeEventListener("pointerleave", leave);
      if (timer) clearTimeout(timer);
      sendLiveCursor(null);
    };
  }, [view, on]);
}

/** Other people's cursors, in the canvas's world layer (kept the same size at any zoom) */
export function LiveCursors({ peers, zoom }: { peers: LivePeer[]; zoom: number }) {
  return (
    <>
      {peers.map((p) => (
        <div key={p.id} className="live-cursor" style={{ left: p.x, top: p.y, transform: `scale(${1 / zoom})`, color: personColor(p.color) }} aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 16 16">
            <path d="M2 1.5 L2 13 L5.2 10.2 L7.4 15 L9.4 14.1 L7.2 9.4 L11.6 9.4 Z" fill="currentColor" stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" />
          </svg>
          <span className="live-cursor-name" style={{ background: personColor(p.color) }}>
            {p.name}
          </span>
        </div>
      ))}
    </>
  );
}

/** Up to `max` round initials, then +n; each one's full name in its title */
export function Avatars({ people, max = 3, size = 24 }: { people: { id: number; name: string; color: string }[]; max?: number; size?: number }) {
  // More people than places: the last place says +n (so the stack never grows past `max` circles)
  const shown = people.length > max ? people.slice(0, Math.max(1, max - 1)) : people;
  const more = people.length - shown.length;
  return (
    <span className="live-avatars" style={{ ["--av" as string]: `${size}px` }}>
      {shown.map((p) => (
        <span key={p.id} className="live-av" style={{ background: personColor(p.color) }} title={p.name}>
          {initial(p.name)}
        </span>
      ))}
      {more > 0 && <span className="live-av more">+{more}</span>}
    </span>
  );
}

/** The share button's face while a room is on: the live dot and who is here (two circles at most), in the same pill and no wider
 * than "Share" with its icon; in the card's icon-only steps, the dot and the number of guests */
export function LiveFace({ live }: { live: LiveState }) {
  return (
    <>
      <span className={`live-dot ${live.reconnecting ? "wait" : ""}`} aria-hidden="true" title={live.reconnecting ? strings.live.ownerReconnectingHint : undefined} />
      {live.guests.length ? <Avatars people={live.guests} max={2} size={20} /> : <span className="share-label">{strings.share.button}</span>}
      {/* Icon-only steps of the card: the dot and how many are here */}
      <span className="live-n">{live.guests.length || ""}</span>
    </>
  );
}

/** Top of the Share popover: off (what it is, Start), on (link per role, people, Stop, New link), or not available */
/** The name guests see: the comment author name (App.tsx), changed with the same prompt; saved on this computer, not in the design folder */
function OwnerName({ owner, onRename }: { owner: string; onRename?: () => void }) {
  return (
    <div className="live-role live-me">
      <span>{strings.live.shownAs}</span>
      <span className="live-me-name">{owner || "—"}</span>
      {onRename && (
        <button className="live-rename" title={strings.live.renameTitle} onClick={onRename}>
          {strings.live.rename}
        </button>
      )}
    </div>
  );
}

export function LiveSection({ owner, onRename }: { owner: string; onRename?: () => void }) {
  const live = useLiveState();
  // Renamed while on: guests get the new name at once (their people list and the "ended by" line)
  const on = live.status === "on";
  useEffect(() => {
    if (on) void api.post("/api/live/owner", { owner }).catch(() => {});
  }, [on, owner]);
  const toast = useToast();
  const [role, setRole] = useState<LiveRole>("comment");
  const [busy, setBusy] = useState(false);
  const start = async () => {
    if (busy) return;
    setBusy(true);
    try {
      setLiveState(await api.post<LiveState>("/api/live/start", { owner }));
    } catch (e) {
      setLiveState({ ...OFF, status: "unavailable", error: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const stop = async () => setLiveState(await api.post<LiveState>("/api/live/stop", {}));
  const rotate = async () => setLiveState(await api.post<LiveState>("/api/live/rotate", { role }));
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast({ tone: "ok", text: strings.live.copied });
    } catch {
      toast({ tone: "error", text: strings.live.copyFailed });
    }
  };

  if (live.status !== "on") {
    const down = live.status === "unavailable";
    return (
      <section className="live-sec" aria-label={strings.live.title}>
        <div className="live-head">
          <h4>{down ? strings.live.unavailable : strings.live.title}</h4>
          <button className="btn live-start" aria-busy={busy || live.status === "connecting"} onClick={() => void start()}>
            {busy || live.status === "connecting" ? strings.live.starting : down ? strings.live.retry : strings.live.start}
          </button>
        </div>
        <p className="live-note">{down ? strings.live.unavailableHint(live.relay || "relay") : strings.live.intro}</p>
        <OwnerName owner={owner} onRename={onRename} />
      </section>
    );
  }
  const url = live.links[role] ?? "";
  const roleName = (r: LiveRole) => (r === "view" ? strings.live.roleView : strings.live.roleComment);
  return (
    <section className="live-sec on" aria-label={strings.live.title}>
      <div className="live-head">
        <h4>
          <span className={`live-dot ${live.reconnecting ? "wait" : ""}`} aria-hidden="true" />
          {live.reconnecting ? strings.live.ownerReconnecting : strings.live.on}
        </h4>
        <span className="live-count">{strings.live.people(live.guests.length)}</span>
        <button className="btn" onClick={() => void stop()}>
          {strings.live.stop}
        </button>
      </div>
      {live.reconnecting && (
        <p className="live-note live-wait" role="status">
          {strings.live.ownerReconnectingHint}
        </p>
      )}
      <OwnerName owner={owner} onRename={onRename} />
      <div className="live-role">
        <span>{strings.live.linkRole}</span>
        <div className="oc-seg" role="radiogroup" aria-label={strings.live.linkRole}>
          {(["view", "comment"] as const).map((r) => (
            <button key={r} role="radio" aria-checked={role === r} className={role === r ? "on" : ""} onClick={() => setRole(r)}>
              {roleName(r)}
            </button>
          ))}
          <button role="radio" aria-checked={false} disabled title={strings.live.roleEditSoon}>
            {strings.live.roleEdit}
          </button>
        </div>
      </div>
      <div className="live-link">
        <input readOnly value={url} aria-label={strings.live.linkAria(roleName(role))} onFocus={(e) => e.currentTarget.select()} />
        <button className="btn live-copy" onClick={() => void copy(url)}>
          <Icon name="link" size={16} />
          {strings.live.copy}
        </button>
      </div>
      {live.guests.length ? (
        <ul className="live-people">
          {live.guests.map((g) => (
            <li key={g.id}>
              <Avatars people={[g]} max={1} size={24} />
              <span className="live-name">{g.name}</span>
              <span className="live-prole">{roleName(g.role)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="live-note">{strings.live.nobody}</p>
      )}
      <p className="live-note">
        {strings.live.endsWith}{" "}
        <button className="live-rotate" title={strings.live.rotateTitle} onClick={() => void rotate()}>
          {strings.live.rotate}
        </button>{" "}
        {strings.live.rotateAfter}
      </p>
    </section>
  );
}

/** A comment or reply a live-share guest left: their name is what they typed, so it says so */
export function GuestBadge() {
  return (
    <span className="guest-badge" title={strings.live.guestTitle}>
      {strings.live.guest}
    </span>
  );
}
