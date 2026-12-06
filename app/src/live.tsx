// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Live share in the app: the state the server reports (GET /api/live, refreshed on { type: "live" }), the guests' cursors, the owner's
// cursor sent back, the avatar stack in the top-right card and the "Live share" section at the top of the Share popover. Cursors and
// avatars are shared with the guest page (guestMain.tsx), which draws the same people.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { api, sendLiveCursor } from "./api";
import { between, easeOut, fitShared, sameShared, shareOf, type Area, type SharedView } from "./follow";
import { elementAt, rectOf } from "./editor";
import { Icon } from "./icons";
import { strings } from "./strings";
import { useToast } from "./ui";
import type { ViewStore } from "./viewStore";

export type LiveRole = "view" | "comment" | "edit";
export type LivePeer = { id: number; name: string; color: string; x: number; y: number };
/** What an editing person has selected (live share with the edit link): drawn as their colour and "(name) editing" on the element */
export type LiveSel = { id: number; name: string; color: string; file: string; path: string };
export type LivePerson = { id: number; name: string; color: string; role?: LiveRole; owner?: boolean };
/** What another person is looking at (follow.ts SharedView), checked by the owner's side before it reaches anyone */
export type LiveViewport = SharedView & { id: number; name: string; color: string };
export type LiveState = {
  status: "off" | "connecting" | "on" | "unavailable";
  /** On, but the relay connection dropped and is being retried (guests keep the last state meanwhile) */
  reconnecting?: boolean;
  error: string | null;
  relay: string;
  links: Partial<Record<LiveRole, string | null>>;
  /** The edit link: "off" until the owner turns it on (each room starts so), "paused" while editing is stopped */
  edit?: "off" | "on" | "paused";
  guests: { id: number; name: string; role: LiveRole; color: string }[];
};

const OFF: LiveState = { status: "off", error: null, relay: "", links: {}, guests: [] };
let state: LiveState = OFF;
let peers: LivePeer[] = [];
let sels: LiveSel[] = [];
let views: LiveViewport[] = [];
/** The same list when nothing in it changed: presence comes 20 times a second, and a new array would render what reads it */
const keep = <T,>(old: T[], next: T[] | undefined): T[] => {
  const n = next ?? [];
  return n.length === old.length && JSON.stringify(n) === JSON.stringify(old) ? old : n;
};
type Edited = { file: string; path: string; name: string; guest: boolean; at: number };
let edited: Edited | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

export function setLiveState(s: LiveState) {
  state = s;
  if (s.status !== "on") (peers = []), (sels = []), (views = []);
  emit();
}
export const refreshLive = () =>
  api.get<LiveState>("/api/live").then(setLiveState, () => {
    /* an older server: no live share */
  });
/** App events: the state changed, or the guests' cursors moved */
export function liveEvent(e: { type: string; peers?: LivePeer[]; sels?: LiveSel[]; vps?: LiveViewport[]; file?: string; path?: string; name?: string; guest?: boolean }) {
  if (e.type === "live") void refreshLive();
  else if (e.type === "live-presence") {
    peers = keep(peers, e.peers);
    sels = keep(sels, e.sels);
    views = keep(views, e.vps);
    emit();
  } else if (e.type === "live-edited" && e.guest && e.file != null) {
    edited = { file: e.file, path: e.path ?? "", name: e.name ?? "", guest: true, at: Date.now() };
    emit();
  } else if (e.type === "hello") void refreshLive(); // reconnected: the server may have restarted (and the room with it)
}
export const useLiveState = () => useSyncExternalStore(subscribe, () => state, () => state);
export const useLivePeers = () => useSyncExternalStore(subscribe, () => peers, () => peers);
export const useLiveSels = () => useSyncExternalStore(subscribe, () => sels, () => sels);
/** Guests' viewports, for the owner's follow (read without rendering: useFollow subscribes itself) */
export const ownerViews: Source<LiveViewport[]> = { get: () => views, subscribe };
/** The last element a guest saved (the owner who has it selected is told: the last save wins) */
export const useLiveEdited = () => useSyncExternalStore(subscribe, () => edited, () => edited);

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

/** The guests' cursors on the owner's canvas: only this re-renders when someone moves their pointer, not the app */
export function OwnerCursors({ zoom }: { zoom: number }) {
  const list = useLivePeers();
  return list.length ? <LiveCursors peers={list} zoom={zoom} /> : null;
}

type Face = { id: number; name: string; color: string };
/** Up to `max` round initials, then +n; each one's full name in its title. With onPick each is a button (follow that person), and
 * +n opens the rest (onMore with the button's box); `active` is the person being followed (pressed, a ring in their colour) */
export function Avatars({ people, max = 3, size = 24, onPick, onMore, active = null }: { people: Face[]; max?: number; size?: number; onPick?: (p: Face) => void; onMore?: (rest: Face[], at: DOMRect) => void; active?: number | null }) {
  // More people than places: the last place says +n (so the stack never grows past `max` circles)
  const shown = people.length > max ? people.slice(0, Math.max(1, max - 1)) : people;
  const rest = people.slice(shown.length);
  const more = rest.length;
  return (
    <span className={`live-avatars ${onPick ? "pick" : ""}`} style={{ ["--av" as string]: `${size}px` }}>
      {shown.map((p) =>
        onPick ? (
          <button
            key={p.id}
            type="button"
            className={`live-av ${active === p.id ? "on" : ""}`}
            style={{ background: personColor(p.color), ["--pc" as string]: personColor(p.color) }}
            title={active === p.id ? strings.live.unfollow(p.name) : strings.live.follow(p.name)}
            aria-label={active === p.id ? strings.live.unfollow(p.name) : strings.live.follow(p.name)}
            aria-pressed={active === p.id}
            onClick={() => onPick(p)}
          >
            {initial(p.name)}
          </button>
        ) : (
          <span key={p.id} className="live-av" style={{ background: personColor(p.color) }} title={p.name}>
            {initial(p.name)}
          </span>
        ),
      )}
      {more > 0 &&
        (onMore ? (
          <button type="button" className={`live-av more ${rest.some((p) => p.id === active) ? "on" : ""}`} aria-haspopup="menu" title={strings.live.morePeople(more)} aria-label={strings.live.morePeople(more)} onClick={(e) => onMore(rest, e.currentTarget.getBoundingClientRect())}>
            +{more}
          </button>
        ) : (
          <span className="live-av more">+{more}</span>
        ))}
    </span>
  );
}

/** The share button's face while a room is on: the live dot and who is here (two circles at most), in the same pill and no wider
 * than "Share" with its icon; in the card's icon-only steps, the dot and the number of guests */
export function LiveFace({ live }: { live: LiveState }) {
  return (
    <>
      {/* Someone came by the edit link (and editing is open): a pencil in place of the dot, the pill keeps its width */}
      {live.edit === "on" && live.guests.some((g) => g.role === "edit") && !live.reconnecting ? (
        <span className="live-pencil" title={strings.live.editingHere} aria-label={strings.live.editingHere}>
          <Icon name="edit" size={14} />
        </span>
      ) : (
        <span className={`live-dot ${live.reconnecting ? "wait" : ""}`} aria-hidden="true" title={live.reconnecting ? strings.live.ownerReconnectingHint : undefined} />
      )}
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

export function LiveSection({ owner, onRename, onFollowed }: { owner: string; onRename?: () => void; onFollowed?: () => void }) {
  const live = useLiveState();
  const following = useFollowing();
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
  /** The edit link: the first press of Edit asks once (each room starts with it off), then it is made and shown */
  const [confirmEdit, setConfirmEdit] = useState<DOMRect | null>(null);
  const setEdit = async (state: "on" | "paused") => setLiveState(await api.post<LiveState>("/api/live/edit", { state }));
  // A new room (or one that ended) starts with the edit link off: a role picked earlier falls back to Comment
  useEffect(() => {
    if (role === "edit" && (!on || live.edit === "off")) setRole("comment");
  }, [on, live.edit]);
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
  const roleName = (r: LiveRole) => (r === "view" ? strings.live.roleView : r === "edit" ? strings.live.roleEdit : strings.live.roleComment);
  return (
    <section className="live-sec on" aria-label={strings.live.title}>
      <div className="live-head">
        <h4>
          <span className={`live-dot ${live.reconnecting ? "wait" : ""}`} aria-hidden="true" />
          {live.reconnecting ? strings.live.ownerReconnecting : strings.live.on}
        </h4>
        <span className="live-count">{strings.live.people(live.guests.length)}</span>
        {live.edit === "on" ? (
          <button className="btn live-edit-stop" title={strings.live.editStopTitle} onClick={() => void setEdit("paused")}>
            {strings.live.editStop}
          </button>
        ) : live.edit === "paused" ? (
          <button className="btn live-edit-resume" title={strings.live.editResumeTitle} onClick={() => void setEdit("on")}>
            {strings.live.editResume}
          </button>
        ) : null}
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
          {(["view", "comment", "edit"] as const).map((r) => (
            <button
              key={r}
              role="radio"
              aria-checked={role === r}
              className={role === r ? "on" : ""}
              onClick={(e) => {
                if (r === "edit" && live.edit === "off") return setConfirmEdit(e.currentTarget.closest(".share-pop")?.getBoundingClientRect() ?? e.currentTarget.getBoundingClientRect());
                setRole(r);
              }}
            >
              {roleName(r)}
            </button>
          ))}
        </div>
      </div>
      <div className="live-link">
        <input readOnly value={url} aria-label={strings.live.linkAria(roleName(role))} onFocus={(e) => e.currentTarget.select()} />
        <button className="btn live-copy" onClick={() => void copy(url)}>
          <Icon name="link" size={16} />
          {strings.live.copy}
        </button>
      </div>
      <p className="live-note live-can-note">{role === "edit" && live.edit === "paused" ? strings.live.editStopped : strings.live.linkCan(role)}</p>
      {live.guests.length ? (
        <ul className="live-people">
          {live.guests.map((g) => (
            <li key={g.id}>
              {/* The row follows that person: the canvas shows what they look at until you move it (or Esc) */}
              <button
                type="button"
                className={`live-follow ${following === g.id ? "on" : ""}`}
                style={{ ["--pc" as string]: personColor(g.color) }}
                aria-pressed={following === g.id}
                title={following === g.id ? strings.live.unfollow(g.name) : strings.live.follow(g.name)}
                onClick={() => {
                  const on = following !== g.id;
                  followPerson(g.id);
                  if (on) onFollowed?.();
                }}
              >
                <Avatars people={[g]} max={1} size={24} />
                <span className="live-name">{g.name}</span>
                <span className="live-prole">{roleName(g.role)}</span>
                <span className="live-follow-act">{following === g.id ? strings.live.stopFollowing : strings.live.followShort}</span>
              </button>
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
      {confirmEdit && (
        <EditConfirm
          anchor={confirmEdit}
          onCancel={() => setConfirmEdit(null)}
          onOk={async () => {
            setConfirmEdit(null);
            await setEdit("on");
            setRole("edit");
          }}
        />
      )}
    </section>
  );
}

/** "Turn on the edit link?": once per room, the first time Edit is pressed. A card beside the Share popover, the rest dimmed */
function EditConfirm({ anchor, onCancel, onOk }: { anchor: DOMRect; onCancel: () => void; onOk: () => void }) {
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => okRef.current?.focus(), []);
  const w = 380;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, anchor.left - w / 2));
  const top = Math.max(8, Math.min(window.innerHeight - 200, anchor.top + 300));
  // On the page itself (not inside the popover, whose box would hold a fixed layer): the whole window dims behind the question
  return createPortal(
    <div className="live-confirm-back" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div
        className="live-confirm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="live-edit-confirm-h"
        aria-describedby="live-edit-confirm-p"
        style={{ left, top, width: w }}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
        }}
      >
        <h3 id="live-edit-confirm-h">{strings.live.editConfirmTitle}</h3>
        <p id="live-edit-confirm-p">{strings.live.editConfirmBody}</p>
        <div className="live-confirm-actions">
          <button className="btn" onClick={onCancel}>
            {strings.dialog.cancel}
          </button>
          <button ref={okRef} className="btn primary live-confirm-ok" onClick={onOk}>
            {strings.live.editConfirmOk}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Another person's selected element on a board: their colour around it and "(name) editing" above it, outside the box so the
 * element's first line stays readable. frame: the board's iframe (same origin), drawn in board coordinates (renderBoardOverlay) */
export function LiveSelBoxes({ sels, frame, zoom, tick }: { sels: LiveSel[]; frame: HTMLIFrameElement | null | undefined; zoom: number; tick?: number }) {
  const [, setT] = useState(0);
  // Follows the board: a reload or a scroll inside it moves the element
  useEffect(() => {
    if (!frame) return;
    const re = () => setT((t) => t + 1);
    frame.addEventListener("load", re);
    let win: Window | null = null;
    try {
      win = frame.contentWindow;
      win?.addEventListener("scroll", re, true);
    } catch {
      /* not ours */
    }
    return () => {
      frame.removeEventListener("load", re);
      win?.removeEventListener("scroll", re, true);
    };
  }, [frame]);
  void tick;
  let doc: Document | null = null;
  try {
    doc = frame?.contentDocument ?? null;
  } catch {
    doc = null;
  }
  if (!doc) return null;
  const k = 1 / Math.max(zoom, 0.05);
  return (
    <>
      {sels.map((p) => {
        const el = p.path ? elementAt(doc!, p.path) : null;
        if (!el) return null;
        const r = rectOf(el);
        const c = personColor(p.color);
        return (
          <div key={p.id} className="live-sel" style={{ left: r.x, top: r.y, width: r.w, height: r.h, borderColor: c, borderWidth: 2 * k }} aria-hidden="true">
            {/* Above the element; an element at the board's top edge has no room there (the board clips), so it goes below */}
            <span className={`live-sel-tag ${r.y < 22 * k ? "below" : ""}`} style={{ background: c, transform: `scale(${k})` }}>
              {strings.live.editingBy(p.name)}
            </span>
          </div>
        );
      })}
    </>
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

/* ---------- Following a person ---------- */

/** A value that can be read and watched without rendering */
export type Source<T> = { get: () => T; subscribe: (f: () => void) => () => void };
export function createSource<T>(initial: T): Source<T> & { set: (v: T) => void } {
  let v = initial;
  const fs = new Set<() => void>();
  return {
    get: () => v,
    set(n) {
      if (n === v) return;
      v = n;
      fs.forEach((f) => f());
    },
    subscribe: (f) => (fs.add(f), () => void fs.delete(f)),
  };
}
export const useSource = <T,>(s: Source<T>) => useSyncExternalStore(s.subscribe, s.get, s.get);

/** Who this canvas follows (a person's id: 0 is the owner), one per page; the avatar buttons set it, useFollow carries it out */
const followTarget = createSource<number | null>(null);
/** Follows `id`, or stops when it is the one being followed already (a second click on the same avatar) */
export const followPerson = (id: number | null) => followTarget.set(id != null && followTarget.get() === id ? null : id);
export const useFollowing = () => useSource(followTarget);

/** How long the follower takes to reach each update (ms): about the time between updates, so a moving person reads as one glide */
export const FOLLOW_MS = 220;

type ViewStoreLike = { get: () => { x: number; y: number; zoom: number }; set: (v: { x: number; y: number; zoom: number }) => void; subscribe: (f: () => void) => () => void };

/**
 * Carries out following on this canvas: the followed person's view, fitted into our clear area, eased in on every update, their page
 * switched to. Stops on our own pan or zoom (any change to the view this did not make), Esc, or the person leaving (onGone).
 * Writes nothing: it only moves this canvas's view. Board contents never render for it (only the canvas's transform moves)
 */
export function useFollow(o: {
  view: ViewStoreLike;
  views: Source<LiveViewport[]>;
  /** Everyone who is here now (ids) */
  present: number[];
  area: () => Area;
  page: string | null;
  /** Page ids this canvas can show (empty: no pages); a page outside them is never followed into */
  pages: string[];
  setPage: (id: string) => void;
  min: number;
  max: number;
  onGone?: (name: string) => void;
}) {
  const target = useFollowing();
  const latest = useRef(o);
  latest.current = o;
  const nameRef = useRef("");
  // The person left: following ends, and says so
  const here = target == null || o.present.includes(target);
  useEffect(() => {
    if (here) return;
    followTarget.set(null);
    if (nameRef.current) latest.current.onGone?.(nameRef.current);
  }, [here]);
  useEffect(() => {
    if (target == null) return;
    const { view } = latest.current;
    let expected = view.get();
    let anim = 0;
    let applied: SharedView | null = null;
    let page = latest.current.page;
    const set = (v: { x: number; y: number; zoom: number }) => {
      expected = v;
      view.set(v);
    };
    const apply = () => {
      const l = latest.current;
      const vp = l.views.get().find((p) => p.id === target);
      if (!vp) return;
      nameRef.current = vp.name;
      if (sameShared(applied, vp)) return;
      applied = vp;
      const area = l.area();
      let jump = false;
      // Their page, when this canvas has it (all pages are shown to guests; a page we do not have is never followed into)
      if (vp.page && l.pages.length && l.pages.includes(vp.page) && vp.page !== page) {
        page = vp.page;
        l.setPage(vp.page);
        jump = true;
      }
      const to = fitShared(vp, area, l.min, l.max);
      cancelAnimationFrame(anim);
      if (jump) return set(to);
      const from = view.get();
      const t0 = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / FOLLOW_MS);
        set(t >= 1 ? to : between(from, to, easeOut(t), area));
        if (t < 1) anim = requestAnimationFrame(step);
      };
      anim = requestAnimationFrame(step);
    };
    const offViews = latest.current.views.subscribe(apply);
    // Any change to the view that this did not make is the follower moving on their own: following ends
    const offView = view.subscribe(() => {
      if (view.get() !== expected) followTarget.set(null);
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") followTarget.set(null);
    };
    window.addEventListener("keydown", onKey);
    apply();
    return () => {
      cancelAnimationFrame(anim);
      offViews();
      offView();
      window.removeEventListener("keydown", onKey);
    };
  }, [target]);
  // Our page changed under us (we picked another): that is moving on too
  useEffect(() => {
    if (target == null) return;
    const vp = o.views.get().find((p) => p.id === target);
    if (vp?.page && o.pages.includes(vp.page) && o.page !== vp.page) followTarget.set(null);
  }, [o.page]);
  return target;
}

/** How often each side tells the others what it looks at (ms): the owner like its cursor, a guest a little less (it is a request) */
export const SHARE_VIEW_MS = { owner: 100, guest: 200 };

/** Sends this canvas's view (follow.ts shareOf) while `on`: after a pan or zoom at most every `ms`, on a page switch, a resize of the
 * clear area, and once at the start. `send(null)` when it stops */
export function useShareView(o: { view: ViewStoreLike; on: boolean; area: () => Area; page: string | null; ms: number; send: (v: SharedView | null) => void; resend?: unknown }) {
  const latest = useRef(o);
  latest.current = o;
  const flushRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!o.on) return;
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let sent: SharedView | null = null;
    const flush = () => {
      timer = null;
      last = Date.now();
      const l = latest.current;
      const a = l.area();
      if (a.w < 50 || a.h < 50) return;
      const v = shareOf(l.view.get(), a, l.page);
      if (sameShared(sent, v)) return;
      sent = v;
      l.send(v);
    };
    const kick = () => {
      if (timer) return;
      timer = setTimeout(flush, Math.max(0, latest.current.ms - (Date.now() - last)));
    };
    flushRef.current = kick;
    const off = o.view.subscribe(kick);
    window.addEventListener("resize", kick);
    flush();
    return () => {
      off();
      window.removeEventListener("resize", kick);
      if (timer) clearTimeout(timer);
      flushRef.current = () => {};
      latest.current.send(null);
    };
  }, [o.on]);
  useEffect(() => flushRef.current(), [o.page, o.resend]);
}

/** While following: a frame around the canvas in the followed person's colour, and "Following (name)" with Stop at the top */
export function FollowFrame({ name, color, onStop }: { name: string; color: string; onStop: () => void }) {
  const c = personColor(color);
  return (
    <div className="follow-frame" style={{ ["--pc" as string]: c }} role="status" aria-live="polite">
      <div className="follow-tag">
        <span className="follow-text">{strings.live.following(name)}</span>
        <button type="button" className="follow-stop" title={strings.live.stopFollowingTitle} aria-label={strings.live.unfollow(name)} onClick={onStop}>
          {strings.live.stopFollowing}
        </button>
      </div>
    </div>
  );
}
