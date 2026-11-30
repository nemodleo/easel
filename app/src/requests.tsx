// AI-generated with Claude Code, 2026-11-29, reviewed by Hyun Park
// AI requests that go to the agent the person is already talking to (host mode; server/requests.mjs). A request is a comment marked
// For AI. Here: the project setting (AI requests go to Easel chat or the agent you're talking to), the connected agents, the line to say
// with Copy, the composer that sits where the element toolbar sits, the request's status inside its comment (waiting, taken, done,
// failed; Cancel, Use Easel chat, Send again, Undo the change, the changed-board chip), the "N waiting for your agent" tag on a
// board, the count on the AI button, the For AI list in the AI tab and the one-time card that offers the switch. Its styles are in
// requests.css so the shared chrome stays as it is.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { api } from "./api";
import { placeContext } from "./directSelect";
import { Icon } from "./icons";
import type { Comment } from "./Inspector";
import { strings } from "./strings";
import "./requests.css";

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
export const WaitingTag = ({ n }: { n: number }) =>
  n > 0 ? (
    <span className="occ-tag req-tag" title={S.waitingTag(n)}>
      <Icon name="clock" size={16} />
      <span className="act-tag-text">{S.waitingTag(n)}</span>
      <span className="req-tag-n" aria-hidden="true">
        {n}
      </span>
    </span>
  ) : null;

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
