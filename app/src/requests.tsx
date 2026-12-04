// AI-generated with Claude Code, 2026-11-29, reviewed by Hyun Park
// AI requests that go to the agent the person is already talking to (host mode; server/requests.mjs). A request is a comment marked
// For AI. Here: the project setting (AI requests go to Easel chat or the agent you're talking to), the connected agents, the line to say
// with Copy, the composer that sits where the element toolbar sits, the request's status inside its comment (waiting, taken, done,
// failed; Cancel, Use Easel chat, Send again, Undo the change, the changed-board chip), the "N waiting for your agent" tag on a
// board, the count on the AI button, the For AI list in the AI tab and the one-time card that offers the switch. Its styles are in
// requests.css so the shared chrome stays as it is.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { useAnchored, type Bounds, type Box, type Gap, type Placer } from "./anchor";
import { api } from "./api";
import { placeContext } from "./directSelect";
import { Icon } from "./icons";
import type { Comment } from "./Inspector";
import { strings } from "./strings";
import "./requests.css";
import type { ViewStore } from "./viewStore";

const S = strings.requests;

export type ReqState = "waiting" | "taken" | "done" | "failed";
export type ReqKind = keyof typeof S.kind;
export type Req = {
  state: ReqState;
  at: string;
  by?: string;
  client?: string;
  takenAt?: string;
  doneAt?: string;
  seenAt?: string;
  attach?: { kind?: ReqKind; label?: string; boards?: string[] };
  reason?: string;
  left?: string;
  changed?: string[];
  file?: string;
  /** The agent's one-line reply among the comment's replies */
  replyId?: string;
  /** The undo steps the agent made for this request (Undo the change undoes these) */
  steps?: string[];
  /** From the server when the comments are read: whether those steps can still be undone */
  undo?: "ready" | "undone" | "gone" | null;
};
/** The agent's reply to a finished request (shown with the request, so the replies list leaves it out) */
export const doneReply = (c: Comment) => (c.request?.state === "done" && c.request.replyId ? (c.replies ?? []).find((r) => r.id === c.request!.replyId) : undefined);
export type Settings = { mode: "chat" | "host"; to: string; intro: boolean };
export type Agent = { client: string; label: string; here: boolean; at: number };

export const isReq = (c: Comment) => !!c.forAgent && !!c.request;
export const isOpenReq = (c: Comment) => isReq(c) && (c.request!.state === "waiting" || c.request!.state === "taken");
export const waitingOn = (comments: Comment[], file?: string) => comments.filter((c) => isReq(c) && c.request!.state === "waiting" && (!file || c.file === file)).length;
/** The Browser pane of Claude desktop says Claude/x.y in its user agent */
export const inClaudeDesktop = () => /\bClaude\/\d/.test(navigator.userAgent);
const clock = (iso?: string) => strings.occupancy.clock(iso ? Date.parse(iso) : Date.now());

/** The project's setting and the connected agents; reload() on the server's requests-settings and agents-changed events */
export function useRequests() {
  const [settings, setSettings] = useState<Settings>({ mode: "chat", to: "any", intro: false });
  const [agents, setAgents] = useState<Agent[]>([]);
  const [ready, setReady] = useState(false);
  const reload = useCallback(() => {
    void api
      .get<Settings>("/api/requests/settings")
      .then((s) => (setSettings(s), setReady(true)))
      .catch(() => {});
    void api
      .get<{ agents: Agent[] }>("/api/agents/connected")
      .then((r) => setAgents(r.agents))
      .catch(() => {});
  }, []);
  useEffect(() => {
    reload();
    // Agents say hello every minute; one that stopped drops off the list after a few
    const t = window.setInterval(reload, 60000);
    return () => window.clearInterval(t);
  }, [reload]);
  const save = useCallback(async (patch: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...patch }));
    setSettings(await api.post<Settings>("/api/requests/settings", patch));
  }, []);
  return { settings, agents, ready, reload, save, host: settings.mode === "host" };
}
export type RequestsApi = ReturnType<typeof useRequests>;

/** The line to say in the agent's chat, once, at the top of a list while a request waits and no agent has taken one: one line with a
 * copy button (the plugin command is in its tooltip) */
export function SayOnce({ comments }: { comments: Comment[] }) {
  const [done, setDone] = useState(false);
  if (!comments.some((c) => isReq(c) && c.request!.state === "waiting") || comments.some((c) => isReq(c) && c.request!.state === "taken")) return null;
  return (
    <p className="req-say1">
      <span className="req-say1-text">
        {S.sayTitle} <strong>{S.quote(S.line)}</strong>
      </span>
      <button
        className="icon-btn req-say1-copy"
        aria-label={done ? S.copied : S.copy}
        title={S.copyTitle}
        onClick={() =>
          void navigator.clipboard
            .writeText(S.line)
            .catch(() => {})
            .then(() => {
              setDone(true);
              window.setTimeout(() => setDone(false), 1400);
            })
        }
      >
        <Icon name={done ? "check" : "copy"} size={16} />
      </button>
    </p>
  );
}

/** Top of the AI tab: where requests go (per project), who is connected, who receives them, and the line to say */
/** inLine: opened from the compact mode line, which already says what it is (no heading of its own) */
export function ModeCard({ req, inLine = false }: { req: RequestsApi; inLine?: boolean }) {
  const { settings, agents } = req;
  const pick = (mode: Settings["mode"]) => void req.save({ mode, intro: true });
  return (
    <section className={`req-mode ${inLine ? "in-line" : ""}`} aria-label={S.goTo} id={inLine ? "req-mode-more" : undefined}>
      {!inLine && <h3 className="req-h">{S.goTo}</h3>}
      <div className="req-opts" role="radiogroup" aria-label={S.goTo}>
        {(["chat", "host"] as const).map((m) => (
          <button key={m} role="radio" aria-checked={settings.mode === m} className={`req-opt ${settings.mode === m ? "on" : ""}`} onClick={() => pick(m)}>
            <span className="req-radio" aria-hidden="true" />
            <span className="req-opt-text">
              <strong>{m === "chat" ? S.easelChat : S.host}</strong>
              <span>{m === "chat" ? S.easelChatNote : S.hostNote}</span>
            </span>
          </button>
        ))}
      </div>
      {settings.mode === "host" && (
        <>
          <h3 className="req-h">{S.connected}</h3>
          {agents.length ? (
            <ul className="req-agents">
              {agents.map((a) => (
                <li key={a.client}>
                  <span className="req-dot" aria-hidden="true" />
                  <span className="req-agent">{a.label}</span>
                  <span className="req-agent-where">
                    {a.here ? S.thisFolder : S.otherFolder} · {S.since(strings.occupancy.clock(a.at))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="req-note">{S.noneConnected}</p>
          )}
          {/* Addressing one agent only makes sense once two or more are connected */}
          {new Set(agents.map((a) => a.label)).size >= 2 && (
            <label className="req-to">
              <span>{S.sendTo}</span>
              <select value={settings.to} onChange={(e) => void req.save({ to: e.target.value })}>
                <option value="any">{S.anyAgent}</option>
                {[...new Set(agents.map((a) => a.label))].map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
    </section>
  );
}

/** Pane width: the setting as one line ("Requests go to: your agent ⌄") that opens the setting card, the connected agents and the line
 * to say. The AI tab is a list of requests first, not a settings page */
function ModeLine({ req }: { req: RequestsApi }) {
  const [open, setOpen] = useState(false);
  const where = req.settings.mode === "host" ? S.hostShort : S.easelChatShort;
  const n = req.agents.length;
  return (
    <section className={`req-mode-line ${open ? "is-open" : ""}`}>
      <button className="req-line" aria-expanded={open} aria-controls="req-mode-more" title={S.connectedN(n)} onClick={() => setOpen((v) => !v)}>
        <span className="req-line-k">{S.goesTo}</span>
        <span className="req-line-v">{where}</span>
        {req.host && <span className={`req-dot ${n ? "" : "is-off"}`} aria-hidden="true" />}
        {req.host && <span className="sr-only">{S.connectedN(n)}</span>}
        <Icon name="chevronDown" size={16} className="chev" />
      </button>
      {open && <ModeCard req={req} inLine />}
    </section>
  );
}

/** "For AI" (or "For Codex") next to the author */
export const ForAiBadge = ({ c }: { c: Comment }) => (isReq(c) ? <span className="req-badge">{c.forAgent === true ? S.forAi : S.forAgent(String(c.forAgent))}</span> : null);

export type StatusActions = {
  onCancel: (c: Comment) => void;
  onChat: (c: Comment) => void;
  onRetry: (c: Comment) => void;
  /** The board activity tag's Undo for the change (null when there is no tag to undo from) */
  undoFor?: (c: Comment) => (() => void) | null;
  onBoard: (file: string) => void;
  titleOf: (file: string) => string;
  connected: number;
};

/** A request inside its comment: one quiet state line (waiting, an agent working, the reason it failed). Done says nothing more than
 * the agent's reply (shown as the reply it is), the changed board and Undo. Its actions sit in the comment's own action line
 * (RequestActions) */
export function RequestStatus({ c, a }: { c: Comment; a: StatusActions }) {
  if (!isReq(c)) return null;
  const r = c.request!;
  const want = c.forAgent === true ? null : String(c.forAgent);
  const undo = r.state === "done" ? (a.undoFor?.(c) ?? null) : null;
  const line =
    r.state === "waiting" ? (r.left ? S.left(r.left) : want ? S.waitingFor(want) : S.waiting) : r.state === "taken" ? S.took(r.by ?? "AI", clock(r.takenAt)) : r.state === "failed" ? (r.reason ?? S.failed(r.by ?? "AI")) : null;
  return (
    <div className={`req-status is-${r.state}`} data-req={c.id}>
      {line && (
        <span className="req-state" role="status">
          {line}
        </span>
      )}
      {r.state === "done" && ((r.changed?.length ?? 0) > 0 || undo || r.undo) && (
        <div className="req-done">
          {(r.changed ?? []).map((f) => (
            <button key={f} className="req-chip" title={S.changedTitle(a.titleOf(f))} onClick={() => a.onBoard(f)}>
              <Icon name="board" size={14} />
              <span className="req-chip-title">{a.titleOf(f)}</span>
            </button>
          ))}
          {undo && (
            <button className="btn oc-plain req-undo" onClick={undo}>
              {S.undoChange}
            </button>
          )}
          {!undo && r.undo === "undone" && (
            <span className="req-undone" role="status">
              {S.undone}
            </span>
          )}
          {!undo && r.undo === "gone" && <span className="req-undone">{S.undoGone}</span>}
        </div>
      )}
    </div>
  );
}

/** A request's own actions, first in its comment's action line: Cancel while it waits, Again once it failed; Easel chat behind ⋯ */
export function RequestActions({ c, a }: { c: Comment; a: StatusActions }) {
  const [more, setMore] = useState(false);
  if (!isReq(c)) return null;
  const st = c.request!.state;
  if (st !== "waiting" && st !== "failed") return null;
  return (
    <>
      <button className="btn oc-plain" onClick={() => (st === "waiting" ? a.onCancel(c) : a.onRetry(c))}>
        {st === "waiting" ? S.cancelRequest : S.retry}
      </button>
      {more ? (
        <button className="btn oc-plain" onClick={() => a.onChat(c)}>
          {S.useChat}
        </button>
      ) : (
        <button className="icon-btn req-more" aria-label={S.more} title={S.useChat} aria-expanded={false} onClick={() => setMore(true)}>
          <Icon name="more" size={16} />
        </button>
      )}
    </>
  );
}

/** All / For AI above the comments of a board */
export function CommentFilter({ all, forAi, value, onChange }: { all: number; forAi: number; value: "all" | "ai"; onChange: (v: "all" | "ai") => void }) {
  return (
    <span className="req-filter" role="group" aria-label={S.filterAria}>
      <button aria-pressed={value === "all"} className={value === "all" ? "on" : ""} onClick={() => onChange("all")}>
        {S.filterAll} <span className="req-n">{all}</span>
      </button>
      <button aria-pressed={value === "ai"} className={value === "ai" ? "on" : ""} onClick={() => onChange("ai")}>
        {S.filterForAi} <span className="req-n">{forAi}</span>
      </button>
    </span>
  );
}

/** "2 waiting for your agent" above a board (drawn first in its tag row) */
/** On a narrow board label (a small board, zoomed out) it keeps its icon and count and leaves out the words, which come back on hover
 * and selection; the words stay readable to assistive tech (requests.css) */
/** With a request on the board itself it is that request's marker: a button that opens its card, turning while an agent works on it */
/** `short`: the agent already has its own tag beside this one ("Claude Code is editing…"), so the tag is the turning mark alone; the words stay in the title and for assistive tech */
export const WaitingTag = ({ n, working, short, onOpen }: { n: number; working?: string | null; short?: boolean; onOpen?: () => void }) => {
  if (!(n > 0) && !working) return null;
  const text = working ? S.markerWorking(working) : S.waitingTag(n);
  const inner = (
    <>
      {working ? <span className="spinner" aria-hidden="true" /> : <Icon name="clock" size={16} />}
      <span className={working && short ? "sr-only" : "act-tag-text"}>{text}</span>
      {!working && (
        <span className="req-tag-n" aria-hidden="true">
          {n}
        </span>
      )}
    </>
  );
  return onOpen ? (
    <button className={`occ-tag req-tag is-button ${working ? "is-taken" : ""}`} title={text} aria-label={`${text}. ${S.markerAria}`} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onClick={onOpen}>
      {inner}
    </button>
  ) : (
    <span className="occ-tag req-tag" title={text}>
      {inner}
    </span>
  );
};

/** The count on the AI button */
export const ReqCount = ({ n }: { n: number }) =>
  n > 0 ? (
    <span className="req-count" aria-label={S.countAria(n)} title={S.countAria(n)}>
      {n}
    </span>
  ) : null;

/** Where a request points: the board, then the element or the kind of check (a board request's label already starts with the board) */
const whereOf = (c: Comment, title: string) => {
  const a = c.request?.attach;
  if (a?.label) return a.label.startsWith(title) ? a.label : `${title} · ${a.label}`;
  return a?.kind && a.kind !== "element" ? `${title} · ${S.kind[a.kind]}` : title;
};

/** The AI tab in host mode: the setting card, then every For AI comment on all boards (open first, then today's finished) */
/** compact (pane width): the requests first, the line to say under the first waiting one only, the setting as one line at the foot */
export function RequestsPanel({ req, comments, actions, onOpen, chatBack, compact = false }: { req: RequestsApi; comments: Comment[]; actions: StatusActions; onOpen: (c: Comment) => void; chatBack?: ReactNode; compact?: boolean }) {
  const today = new Date().toDateString();
  const list = comments
    .filter((c) => isReq(c) && (c.request!.state !== "done" || new Date(c.request!.doneAt ?? 0).toDateString() === today))
    .sort((x, y) => Number(y.request!.state !== "done") - Number(x.request!.state !== "done") || Date.parse(y.createdAt) - Date.parse(x.createdAt));
  return (
    <div className={`pp req-panel ${compact ? "is-compact" : ""}`}>
      <div className="pp-scroll">
        {chatBack}
        {!compact && <ModeCard req={req} />}
        {req.host && (
          <section className="req-list" aria-label={S.listTitle}>
            <h3 className="req-h">
              {S.listTitle} <span className="oc-count">{list.filter((c) => c.request!.state !== "done").length}</span>
              <span className="req-h-side">{S.allBoards}</span>
            </h3>
            <SayOnce comments={list} />
            {list.length === 0 ? (
              <p className="req-note">{S.listEmpty}</p>
            ) : (
              <ul className="req-items">
                {list.map((c) => (
                  <li key={c.id} className="req-item">
                    <button className="req-item-head" onClick={() => onOpen(c)}>
                      <span className="who">{c.author}</span>
                      {/* Every row here is a request; only one meant for a named agent says so */}
                      {c.forAgent !== true && <ForAiBadge c={c} />}
                      <span className="when">{clock(c.createdAt)}</span>
                    </button>
                    <div className="req-item-text">{c.text}</div>
                    <div className="req-where">{whereOf(c, actions.titleOf(c.file))}</div>
                    {doneReply(c) && (
                      <div className="req-reply">
                        <span className="who">{doneReply(c)!.author}</span> {doneReply(c)!.text}
                      </div>
                    )}
                    <RequestStatus c={c} a={actions} />
                    {(c.request!.state === "waiting" || c.request!.state === "failed") && (
                      <div className="oc-cmt-bar req-actions">
                        <RequestActions c={c} a={actions} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {compact && <ModeLine req={req} />}
      </div>
    </div>
  );
}

export type ComposerTarget = { file: string; path: string; kind: ReqKind; label: string; boards?: string[]; text?: string };

/**
 * The request composer: a small card where the element toolbar sits (the context line), so the inspector need not open in a narrow
 * pane. Saves a For AI comment. Placed like the toolbar (placeContext): centred, or centred left of an open inspector card (`room`)
 */
export function RequestComposer(p: { target: ComposerTarget; win: { w: number; h: number }; bottom: number; room: number; forAgent: string; onSubmit: (text: string) => Promise<void>; onCancel: () => void }) {
  const [text, setText] = useState(p.target.text ?? "");
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    setText(p.target.text ?? "");
    window.setTimeout(() => {
      area.current?.focus();
      area.current?.setSelectionRange(area.current.value.length, area.current.value.length);
    }, 0);
  }, [p.target.file, p.target.path, p.target.kind, p.target.text]);
  // 360 wide, narrower when the window is; centred like the toolbar, moved left when that would reach under the inspector card
  const width = Math.min(360, p.win.w - 16);
  // In the toolbar's slot: with an open inspector beside it (room < window) the toolbar and the dock sit centred left of the card, so
  // the composer does too; otherwise centred like the toolbar
  const x = p.room < p.win.w ? Math.max(8, Math.round((p.room - width) / 2)) : placeContext(p.win.w, { w: width }, 8, p.room).x;
  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await p.onSubmit(text.trim());
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="req-composer"
      role="dialog"
      aria-label={S.composerAria}
      style={{ left: x, width, bottom: p.bottom }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        e.stopPropagation();
        if (e.key === "Escape") p.onCancel();
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
      }}
    >
      <div className="req-comp-head">
        <span className="req-comp-target" title={`${p.target.file}${p.target.path ? ` · ${p.target.path}` : ""}`}>
          <Icon name={p.target.kind === "element" ? "select" : p.target.kind === "board" ? "board" : "warn"} size={14} />
          <span>{p.target.label}</span>
        </span>
        <span className="req-comp-title">{p.forAgent === "any" ? S.composerTitle : S.forAgent(p.forAgent)}</span>
      </div>
      <textarea ref={area} value={text} aria-label={S.composerAria} placeholder={S.composerPlaceholder} onChange={(e) => setText(e.target.value)} />
      <div className="req-comp-foot">
        <span className="req-comp-hint" />
        <button className="btn oc-plain" onClick={p.onCancel}>
          {S.cancel}
        </button>
        <button className="btn req-primary" disabled={!text.trim() || busy} onClick={() => void submit()}>
          {S.addForAi}
        </button>
      </div>
    </div>
  );
}

/** One-time offer, shown at the first Ask AI in Claude desktop when an agent from this project has said hello. Never switches by itself */
export function IntroCard(p: { win: { w: number; h: number }; bottom: number; room: number; onSwitch: () => void; onKeep: () => void }) {
  const width = Math.min(360, p.win.w - 16);
  const x = p.room < p.win.w ? Math.max(8, Math.round((p.room - width) / 2)) : placeContext(p.win.w, { w: width }, 8, p.room).x;
  return (
    <div className="req-composer req-intro" role="dialog" aria-label={S.introTitle} style={{ left: x, width, bottom: p.bottom }} onPointerDown={(e) => e.stopPropagation()}>
      <strong className="req-intro-title">{S.introTitle}</strong>
      <div className="req-comp-foot">
        <span className="req-comp-hint" />
        <button className="btn oc-plain" onClick={p.onKeep}>
          {S.keepChat}
        </button>
        <button className="btn req-primary" autoFocus onClick={p.onSwitch}>
          {S.switchTo}
        </button>
      </div>
    </div>
  );
}

/* ---------- The marker at the element (2026-12-04): what Easel's own AI shows there, for a request left for your agent ---------- */

const RANK: Record<ReqState, number> = { taken: 0, waiting: 1, failed: 2, done: 3 };
const today = (iso?: string) => !!iso && new Date(iso).toDateString() === new Date().toDateString();
/** Which requests have a marker: waiting and taken ones, and today's finished ones the person has not dismissed */
export const hasMarker = (c: Comment, dismissed: ReadonlySet<string>) =>
  isReq(c) && (isOpenReq(c) || ((c.request!.state === "done" || c.request!.state === "failed") && today(c.request!.doneAt) && !dismissed.has(c.id)));

/** Dismissed results, kept in the browser so a reload does not bring them back (the newest 200) */
const DISMISSED_KEY = "easel:request-markers-dismissed";
export function useDismissed() {
  const [set, setSet] = useState<ReadonlySet<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  const dismiss = useCallback((ids: string[]) => {
    setSet((s) => {
      const next = [...s, ...ids.filter((id) => !s.has(id))].slice(-200);
      try {
        localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return new Set(next);
    });
  }, []);
  return [set, dismiss] as const;
}

/** The marker's own line for a request: waiting (for whom), working (who), the reply, or why it failed */
const markerLine = (c: Comment) => {
  const r = c.request!;
  if (r.state === "waiting") return c.forAgent === true ? S.markerWaiting : S.markerWaitingFor(String(c.forAgent));
  if (r.state === "taken") return S.markerWorking(r.by ?? "AI");
  if (r.state === "done") return doneReply(c)?.text ?? S.markerDone;
  return r.reason ?? S.failed(r.by ?? "AI");
};
const StateMark = ({ state }: { state: ReqState }) =>
  state === "taken" ? <span className="spinner" aria-hidden="true" /> : state === "waiting" ? <Icon name="ai" size={14} className="req-mk-ai" /> : <span className={`dot ${state === "done" ? "ok" : "bad"}`} aria-hidden="true" />;

/** Copies the line to say in the agent's chat (the plugin command is in its tooltip) */
function SayCopy() {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn req-mk-copy"
      title={S.copyTitle}
      onClick={() =>
        void navigator.clipboard
          .writeText(S.line)
          .catch(() => {})
          .then(() => {
            setDone(true);
            window.setTimeout(() => setDone(false), 1400);
          })
      }
    >
      <Icon name={done ? "check" : "copy"} size={14} />
      <span>{done ? S.copied : S.copy}</span>
    </button>
  );
}

/**
 * The requests at one element (or one board's name): at rest one quiet line, like a run's running marker (the newest state, a count
 * when there are several, Copy while one waits); pressed, the card with each request (not on hover: the card is wider, so the line's
 * own buttons would slide away under the pointer): what was asked, the line to
 * say and Cancel while it waits, who works on it, the reply with Undo once done, the reason and Again once it failed, × to put a
 * finished one away. It opens by itself when you leave one and when one finishes; a press elsewhere folds it back. Placed by
 * useAnchored, so it follows the element through pan and zoom; the details grow away from the element so the line stays put
 */
export function RequestMarker(p: {
  store: ViewStore;
  target: () => Box | null;
  bounds: Bounds;
  gap?: Gap;
  /** The closed pill's own place (a request being worked on: beside the board, clear of what follows the element) */
  placer?: Placer;
  items: Comment[];
  open: boolean;
  onOpen: (open: boolean) => void;
  a: StatusActions;
  onDismiss: (ids: string[]) => void;
  /** The request's comment thread */
  onComment: (c: Comment) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const place = useAnchored(ref, p.store, p.target, p.bounds, p.gap ?? 8, ".req-mk", p.open ? undefined : p.placer);
  const items = [...p.items].sort((x, y) => RANK[x.request!.state] - RANK[y.request!.state] || Date.parse(y.createdAt) - Date.parse(x.createdAt));
  const top = items[0];
  const expanded = p.open;
  useEffect(place, [expanded, items.length]);
  useEffect(() => {
    if (!p.open) return;
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && p.onOpen(false);
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, [p.open]);
  const finished = items.filter((c) => c.request!.state === "done" || c.request!.state === "failed");
  return (
    <div
      ref={ref}
      className={`oc-result oc-anchored req-mk is-${top.request!.state} ${expanded ? "is-open" : ""}`}
      role="group"
      aria-label={S.markerAria}
      data-req-marker={top.file + "|" + (top.path || "")}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="oc-result-head req-mk-line">
        <StateMark state={top.request!.state} />
        <button className="req-mk-text" aria-expanded={expanded} onClick={() => p.onOpen(!p.open)} title={top.text}>
          <span className="oc-result-text" role="status">
            {markerLine(top)}
          </span>
        </button>
        {items.length > 1 && (
          <span className="req-mk-n" title={S.markerCount(items.length)} aria-label={S.markerCount(items.length)}>
            {items.length}
          </span>
        )}
        {finished.length === items.length && (
          <button className="icon-btn sm" aria-label={S.dismiss} title={S.dismiss} onClick={() => p.onDismiss(finished.map((c) => c.id))}>
            <Icon name="close" size={14} />
          </button>
        )}
      </div>
      {expanded && (
        <div className="req-mk-more">
          {items.length === 1 ? (
            <MarkerOne c={top} a={p.a} onComment={p.onComment} />
          ) : (
            <>
              <ul className="req-mk-rows">
                {items.map((c) => (
                  <MarkerRow key={c.id} c={c} a={p.a} onDismiss={p.onDismiss} onComment={p.onComment} />
                ))}
              </ul>
              {items.some((c) => c.request!.state === "waiting") && <SayLine />}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** What to do while it waits: the line to say in the agent's chat, with Copy */
const SayLine = () => (
  <p className="req-mk-how">
    <span>{S.markerSay(S.line)}</span>
    <SayCopy />
  </p>
);

/** The request's undo, or what became of it */
function UndoOf({ c, a }: { c: Comment; a: StatusActions }) {
  const r = c.request!;
  const undo = r.state === "done" ? (a.undoFor?.(c) ?? null) : null;
  if (undo)
    return (
      <button className="btn" onClick={undo}>
        {S.undoChange}
      </button>
    );
  if (r.state === "done" && r.undo === "undone") return <span className="req-undone">{S.undone}</span>;
  if (r.state === "done" && r.undo === "gone") return <span className="req-undone">{S.undoGone}</span>;
  return null;
}

/** One request, opened: what was asked; who works on it; the line to say and Cancel while it waits; Undo once done; Again once failed */
function MarkerOne({ c, a, onComment }: { c: Comment; a: StatusActions; onComment: (c: Comment) => void }) {
  const r = c.request!;
  return (
    <div className={`req-mk-row is-${r.state}`} data-req={c.id}>
      <p className="req-mk-ask" title={c.text}>
        {c.text}
      </p>
      {r.state === "taken" && <p className="req-mk-state">{S.took(r.by ?? "AI", clock(r.takenAt))}</p>}
      {r.state === "waiting" && <SayLine />}
      <div className="oc-result-acts">
        {r.state === "waiting" && (
          <button className="btn" onClick={() => a.onCancel(c)}>
            {S.cancelRequest}
          </button>
        )}
        {r.state === "failed" && (
          <button className="btn" onClick={() => a.onRetry(c)}>
            {S.retry}
          </button>
        )}
        <UndoOf c={c} a={a} />
        <button className="btn oc-plain req-mk-cmt" onClick={() => onComment(c)}>
          {S.openComment}
        </button>
      </div>
    </div>
  );
}

/** One of several at the same place: its mark, what was asked (the reply under it once done), and its one action */
function MarkerRow({ c, a, onDismiss, onComment }: { c: Comment; a: StatusActions; onDismiss: (ids: string[]) => void; onComment: (c: Comment) => void }) {
  const r = c.request!;
  const reply = r.state === "done" ? doneReply(c)?.text : r.state === "failed" ? markerLine(c) : r.state === "taken" ? S.took(r.by ?? "AI", clock(r.takenAt)) : null;
  return (
    <li className={`req-mk-item is-${r.state}`} data-req={c.id}>
      <StateMark state={r.state} />
      <div className="req-mk-item-text">
        <button className="req-mk-ask is-own" title={`${c.text}\n${S.openComment}`} onClick={() => onComment(c)}>
          {c.text}
        </button>
        {reply && <p className="req-mk-sub">{reply}</p>}
      </div>
      <span className="req-mk-item-act">
        {r.state === "waiting" && (
          <button className="btn oc-plain" onClick={() => a.onCancel(c)}>
            {S.cancelRequest}
          </button>
        )}
        {r.state === "failed" && (
          <button className="btn oc-plain" onClick={() => a.onRetry(c)}>
            {S.retry}
          </button>
        )}
        {r.state === "done" && <UndoOf c={c} a={a} />}
        {(r.state === "done" || r.state === "failed") && (
          <button className="icon-btn sm" aria-label={S.dismiss} title={S.dismiss} onClick={() => onDismiss([c.id])}>
            <Icon name="close" size={14} />
          </button>
        )}
      </span>
    </li>
  );
}
