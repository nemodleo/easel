// AI-generated with Claude Code, 2026-10-09, reviewed by Hyun Park
// Inspector card body: what is selected (file, name, breadcrumb), the groups passed in (Properties, Checks, Layers), comments,
// and the action footer pinned to the card's foot (Duplicate, Copy, Screenshot, Delete for an element; a board's icons otherwise).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { api } from "./api";
import { GuestBadge } from "./live";
import { Icon } from "./icons";
import { describe } from "./editor";
import { CommentFilter, ForAiBadge, isReq, RequestActions, RequestStatus, SayOnce, type Req, type StatusActions } from "./requests";
import type { Selection } from "./types";
import { strings } from "./strings";
import { snapWidths } from "./ui";

/** guest: left through a live-share link (the author is the name the guest gave; server/live/dispatch.mjs) */
export type Reply = { id: string; author: string; text: string; createdAt: string; guest?: true; pending?: true };
/** forAgent and request: a comment marked For AI is a request for the agent the person is talking to (server/requests.mjs) */
/** pending: left on an Easel Cloud copy and still in the cloud (the owner's Easel has not taken it yet); guests' view only */
export type Comment = { id: string; file: string; path: string; text: string; author: string; createdAt: string; resolved: boolean; replies?: Reply[]; guest?: true; pending?: true; forAgent?: true | string; request?: Req };

export function Inspector(props: {
  file: string | null;
  selection: Selection | null;
  /** Board › parents › element, under the selected element's name */
  crumbs?: ReactNode;
  /** The comment box (Comment in the element toolbar focuses it) */
  commentRef?: RefObject<HTMLTextAreaElement | null>;
  multi: number;
  error: string | null;
  comments: Comment[];
  /** The comment opened from its pin: highlighted and scrolled into view */
  focusComment?: string | null;
  /** Pane width: a comment's text opens its thread alone */
  compact?: boolean;
  /** Pane width: the focused comment's thread alone, without the properties (a pin, or a comment's text in the list) */
  threadOnly?: boolean;
  onOpenThread?: (c: Comment) => void;
  /** Nothing picked (the panel opened from its toggle) or the app bar's Comments: every comment on the page, each opening its thread.
   * empty adds the one "Nothing selected" line above them */
  listAll?: "empty" | "comments" | null;
  /** The right column shows one thing at a time (2026-12-01): "props" leaves the comments to their own view; "comments" is that view
   * (the selection's composer and comments, or the page's list with nothing picked) */
  section?: "props" | "comments";
  /** A board's title, for where each comment of the whole list sits */
  titleOf?: (file: string) => string;
  /** The comments view's list: the boards of this page (This page / All pages), with resolved ones hidden until asked for */
  pageFiles?: string[];
  /** A comment's ⋯ (Edit, Delete) */
  onCommentMenu?: (c: Comment, at: { clientX: number; clientY: number }) => void;
  onAllComments?: () => void;
  onSelectPath: (path: string) => void;
  /** An element's name in design words ("Text “SALT”"), for where a comment points; the raw path stays the tooltip */
  nameOf?: (file: string, path: string) => string | null;
  onAskAI?: (c: Comment) => void;
  /** The selected element's Duplicate and Delete (the footer's first and last actions) */
  onDuplicate?: () => void;
  onDelete?: () => void;
  /** The footer for anything that is not an element (a board's icons) */
  footer?: ReactNode;
  author: string;
  onAuthor: () => void;
  /** Host mode: the comment box can leave a For AI request, and requests show their status and controls */
  host?: boolean;
  onAddForAi?: (text: string, path: string) => Promise<void>;
  reqActions?: StatusActions;
  children?: ReactNode;
}) {
  const [text, setText] = useState("");
  const [shot, setShot] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [forAi, setForAi] = useState(false);
  const [filter, setFilter] = useState<"all" | "ai">("all");
  const [scope, setScope] = useState<"page" | "all">("page");
  const [showResolved, setShowResolved] = useState(false);
  const footRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    snapWidths(footRef.current);
    snapWidths(scrollRef.current, ".crumb button, .crumb span[aria-hidden], .oc-cmt button");
  });
  const sendReply = async (id: string, resolve = false) => {
    if (!reply.trim()) return;
    await api.post("/api/comments", { action: "reply", id, text: reply, author: props.author, resolve });
    setReply("");
    setReplyTo(null);
  };
  const when = (d: string) => new Date(d).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const sel = props.selection;
  const onEl = !!sel && !!props.file && sel.file === props.file;
  const onBoard = props.comments.filter((c) => (!props.file || c.file === props.file) && (!props.listAll || ((scope === "all" || !props.pageFiles || props.pageFiles.includes(c.file)) && (showResolved || !c.resolved))));
  const aiCount = onBoard.filter(isReq).length;
  const list = filter === "ai" && aiCount ? onBoard.filter(isReq) : onBoard;
  const open = onBoard.filter((c) => !c.resolved).length;
  const focusRef = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    if (!props.focusComment) return;
    if (!list.some((c) => c.id === props.focusComment) && onBoard.some((c) => c.id === props.focusComment)) setFilter("all");
    focusRef.current?.scrollIntoView({ block: "nearest" });
  }, [props.focusComment, props.file, list.length]);
  const thread = props.threadOnly ? props.comments.find((c) => c.id === props.focusComment) : undefined;

  const copy = async () => {
    if (!sel) return;
    await navigator.clipboard.writeText(describe(sel.file, sel.path, sel.tag, sel.text)).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  const takeShot = async () => {
    if (!props.file) return;
    setBusy(true);
    try {
      const r = await api.post<{ path: string }>("/api/screenshot", { file: props.file, path: sel?.path });
      setShot(r.path);
    } catch (e) {
      setShot(strings.inspector.shotFailed((e as Error).message));
    } finally {
      setBusy(false);
    }
  };
  const addComment = async () => {
    if (!props.file || !text.trim()) return;
    const at = sel?.file === props.file ? sel.path : "";
    if (props.host && forAi && props.onAddForAi) await props.onAddForAi(text, at);
    else await api.post("/api/comments", { file: props.file, path: at, text, author: props.author });
    setText("");
  };

  /** One comment with its request status, replies, reply box and actions */
  const item = (c: Comment) => (
    <li key={c.id} ref={c.id === props.focusComment ? focusRef : undefined} className={`oc-cmt-item ${c.resolved ? "resolved" : ""} ${c.id === props.focusComment && !props.threadOnly ? "on" : ""}`} aria-current={c.id === props.focusComment ? "true" : undefined}>
      <div className="c-head">
        <span className="who">{c.author}</span>
        {c.guest && <GuestBadge />}
        <ForAiBadge c={c} />
        {c.path && (
          <button className="btn oc-plain c-path" title={c.path} onClick={() => props.onSelectPath(c.path)}>
            {c.request?.attach?.label ?? props.nameOf?.(c.file, c.path) ?? c.path}
          </button>
        )}
        {props.listAll && <span className="c-file">{props.titleOf?.(c.file) ?? c.file}</span>}
        <span className="when">{when(c.createdAt)}</span>
      </div>
      {/* Pane width: the text opens the thread alone (the properties step away) */}
      {(props.compact || !!props.listAll) && !props.threadOnly && props.onOpenThread ? (
        <button className="c-open" title={strings.comments.openThread} onClick={() => props.onOpenThread!(c)}>
          {c.text}
        </button>
      ) : (
        <div>{c.text}</div>
      )}
      {props.reqActions && <RequestStatus c={c} a={props.reqActions} />}
      {(c.replies ?? []).length > 0 && (
        <ul className="replies">
          {c.replies!.map((r) => (
            <li key={r.id}>
              <div className="c-head">
                <span className="who">{r.author}</span>
                {r.guest && <GuestBadge />}
                <span className="when">{when(r.createdAt)}</span>
              </div>
              <div>{r.text}</div>
            </li>
          ))}
        </ul>
      )}
      {replyTo === c.id && (
        <div className="reply-box">
          <textarea
            autoFocus
            value={reply}
            placeholder={strings.comments.replyPlaceholder(props.author)}
            aria-label={strings.comments.reply}
            onChange={(e) => setReply(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void sendReply(c.id);
              if (e.key === "Escape") setReplyTo(null);
            }}
          />
          <div className="oc-cmt-bar">
            <button className="btn" onClick={() => void sendReply(c.id)} disabled={!reply.trim()}>
              {strings.comments.reply}
            </button>
            <button className="btn" onClick={() => void sendReply(c.id, true)} disabled={!reply.trim()}>
              {strings.comments.replyResolve}
            </button>
          </div>
        </div>
      )}
      <div className="oc-cmt-bar">
        {props.reqActions && <RequestActions c={c} a={props.reqActions} />}
        {replyTo !== c.id && (
          <button className="btn oc-plain" onClick={() => setReplyTo(c.id)}>
            {strings.comments.reply}
          </button>
        )}
        <button className="btn oc-plain" onClick={() => api.post("/api/comments", { action: "resolve", id: c.id, resolved: !c.resolved })}>
          {c.resolved ? strings.comments.reopen : strings.comments.resolve}
        </button>
        {!c.resolved && props.onAskAI && !(isReq(c) && c.request!.state !== "done") && (
          <button className="btn oc-plain" onClick={() => props.onAskAI!(c)} title={strings.comments.sendToAITitle}>
            {strings.comments.sendToAI}
          </button>
        )}
        {props.onCommentMenu && (
          <button
            className="icon-btn oc-ib c-more"
            aria-haspopup="menu"
            aria-label={strings.comments.more}
            title={strings.comments.more}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              props.onCommentMenu!(c, { clientX: r.left, clientY: r.bottom + 4 });
            }}
          >
            <Icon name="more" size={16} />
          </button>
        )}
      </div>
    </li>
  );

  // Pane width, a thread opened alone: the comment, its replies and its actions, and the way to the board's other comments
  if (thread)
    return (
      <div className="pp inspector is-thread">
        <div className="pp-scroll" ref={scrollRef}>
          <section className="pp-group oc-cmt" aria-label={strings.comments.title}>
            <h3 className="pp-group-h">
              {strings.comments.title}
              <span className="c-file">{thread.file}</span>
              {props.onAllComments && onBoard.length > 1 && (
                <button className="btn oc-plain c-all" onClick={props.onAllComments}>
                  {strings.comments.allOnBoard(onBoard.length)}
                </button>
              )}
            </h3>
            <ul className="comments">{item(thread)}</ul>
          </section>
        </div>
      </div>
    );

  // Nothing picked, or the app bar's Comments: the page's comments, newest last, each opening its own thread
  if (props.listAll && !thread)
    return (
      <div className={`pp inspector is-all ${props.listAll === "comments" ? "is-comments" : ""}`}>
        <div className="pp-scroll" ref={scrollRef}>
          {props.listAll === "empty" && <p className="pp-note muted pp-nothing">{strings.comments.nothingSelected}</p>}
          <section className="pp-group oc-cmt" aria-label={strings.comments.title}>
            <div className="cmt-filters" role="group" aria-label={strings.comments.scope}>
              <span className="pp-seg">
                {(["page", "all"] as const).map((k) => (
                  <button key={k} aria-pressed={scope === k} className={scope === k ? "on" : ""} onClick={() => setScope(k)}>
                    {k === "page" ? strings.comments.thisPage : strings.comments.allPages}
                  </button>
                ))}
              </span>
              <button aria-pressed={showResolved} className={`cmt-resolved ${showResolved ? "on" : ""}`} onClick={() => setShowResolved((v) => !v)}>
                {strings.comments.showResolved}
              </button>
            </div>
            {aiCount > 0 && <CommentFilter all={onBoard.length} forAi={aiCount} value={filter} onChange={setFilter} />}
            {props.host && <SayOnce comments={onBoard} />}
            {list.length ? <ul className="comments">{list.map(item)}</ul> : <p className="oc-empty oc-cmt-none">{strings.comments.none}</p>}
          </section>
        </div>
      </div>
    );

  return (
    <div className="pp inspector">
      <div className="pp-scroll" ref={scrollRef}>
        {onEl && sel && (
          <header className="pp-head">
            <span className="pp-file">{sel.file}</span>
            <h2 className="pp-name">
              <span>
                {strings.inspector.kindName(sel.kind ?? sel.tag)}
                {sel.label && ` · ${sel.label.slice(0, 40)}`}
                {props.multi > 1 && <span className="muted"> {strings.inspector.more(props.multi - 1)}</span>}
              </span>
            </h2>
            <div className="pp-crumb">
              {props.crumbs}
              {sel.path.includes("/") && (
                <button className="icon-btn pp-ib" aria-label={strings.menu.selectParent} title={strings.menu.selectParent} onClick={() => props.onSelectPath(sel.path.slice(0, sel.path.lastIndexOf("/")))}>
                  <Icon name="parent" size={16} />
                </button>
              )}
            </div>
            {sel.text && !sel.label && <p className="pp-note sel-text">“{sel.text.slice(0, 120)}”</p>}
          </header>
        )}
        {props.error && <p className="pp-note warn">{props.error}</p>}
        {shot && <p className="pp-note muted shot">{shot}</p>}
        {props.section !== "comments" && props.children}
        {props.file && props.section !== "props" && (
          <section className="pp-group oc-cmt" aria-label={strings.comments.title}>
            <h3 className="pp-group-h">
              {strings.comments.title}
              {open > 0 && <span className="oc-count">{open}</span>}
              {aiCount > 0 && <CommentFilter all={onBoard.length} forAi={aiCount} value={filter} onChange={setFilter} />}
            </h3>
            <textarea
              ref={props.commentRef}
              value={text}
              aria-label={strings.comments.title}
              placeholder={onEl && sel ? strings.comments.placeholderElement(sel.path) : strings.comments.placeholderBoard}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void addComment();
              }}
            />
            <div className="oc-cmt-bar">
              {props.host && props.onAddForAi && (
                <label className="req-check" title={strings.requests.forAiCheckTitle}>
                  <input type="checkbox" checked={forAi} onChange={(e) => setForAi(e.target.checked)} />
                  {strings.requests.forAiCheck}
                </label>
              )}
              <button className={`btn ${props.host && forAi ? "req-primary" : ""}`} onClick={addComment} disabled={!text.trim()}>
                {props.host && forAi ? strings.requests.addForAi : strings.comments.add}
              </button>
              <button className="btn oc-plain" onClick={props.onAuthor} title={strings.comments.authorTitle}>
                {strings.comments.author(props.author)}
              </button>
              {!onEl && (
                <button className="btn oc-plain shot-link" onClick={takeShot} disabled={busy} title={strings.inspector.boardScreenshotTitle}>
                  {busy ? strings.inspector.capturing : strings.inspector.boardScreenshot}
                </button>
              )}
            </div>
            {props.host && <SayOnce comments={onBoard} />}
            <ul className="comments">{list.map(item)}</ul>
          </section>
        )}
      </div>
      {props.section === "comments" ? null : onEl ? (
        <footer className="pp-actions" aria-label={strings.inspector.actions} ref={footRef}>
          {props.onDuplicate && (
            <button className="btn" onClick={props.onDuplicate}>
              {strings.properties.duplicate}
            </button>
          )}
          <button className="btn" onClick={copy}>
            {copied ? strings.inspector.copied : strings.inspector.copy}
          </button>
          <button className="btn" onClick={takeShot} disabled={busy} title={strings.inspector.screenshotTitle}>
            {busy ? strings.inspector.capturing : strings.inspector.screenshot}
          </button>
          {props.onDelete && (
            <button className="icon-btn pp-del" aria-label={strings.properties.delete} title={strings.boardOptions.deleteTitleKey} onClick={props.onDelete}>
              <Icon name="trash" />
            </button>
          )}
        </footer>
      ) : (
        props.footer
      )}
    </div>
  );
}

