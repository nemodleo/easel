// AI-generated with Claude Code, 2026-12-02
// AI at the element (2026-12-02, actions on the element): the toolbar's AI (and ⌘J) opens a small composer where the element is, the
// top-right AI one under its button for the boards in view. One growing field and Send; Enter sends, Shift+Enter is a new line, Esc
// closes. The column does not open. When the run ends, ResultMarker shows the agent's reply at the element (or its board) with Undo.
import { useEffect, useRef, useState } from "react";

import { ELEMENT_GAP, useAnchored, type Bounds, type Box, type Gap } from "./anchor";
import { Icon } from "./icons";
import { strings } from "./strings";
import type { ViewStore } from "./viewStore";

const T = strings.inline;

export function InlineAsk(p: {
  store: ViewStore;
  target: () => Box | null;
  bounds: Bounds;
  gap?: Gap;
  /** What it is about, in a quiet line: the element's name, or the boards in view */
  about: string;
  /** Sends; a message comes back when it could not (the composer stays, with the text) */
  onSend: (text: string) => Promise<string | null>;
  onClose: () => void;
  /** The conversation so far, in the column (the top-right composer only) */
  onHistory?: () => void;
  /** Text to start from (Ask AI to fix fills in the issues) */
  initial?: string;
  /** Send, or Leave when the request is left for the agent you are talking to */
  sendLabel?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(p.initial ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const width = Math.min(380, p.bounds.right - p.bounds.left);
  const place = useAnchored(ref, p.store, p.target, p.bounds, p.gap ?? 8);
  useEffect(() => input.current?.focus(), []);
  // The field grows with what is written, up to 6 lines, then scrolls
  useEffect(() => {
    const t = input.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${Math.min(t.scrollHeight, 6 * 20 + 12)}px`;
    place();
  }, [text]);
  // A press outside closes it when nothing is written
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      if (!input.current?.value.trim()) p.onClose();
    };
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, []);
  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setError(null);
    const err = await p.onSend(t);
    setBusy(false);
    if (err != null) setError(err || null);
  };
  return (
    <div ref={ref} className="oc-ask oc-anchored" role="dialog" aria-label={T.title} style={{ width }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="oc-ask-top">
        <span className="oc-ask-about" title={p.about}>
          {p.about}
        </span>
        {p.onHistory && (
          <button className="link oc-ask-history" onClick={p.onHistory}>
            {T.history}
          </button>
        )}
      </div>
      <div className="oc-ask-row">
        <textarea
          ref={input}
          rows={1}
          value={text}
          placeholder={T.placeholder}
          aria-label={T.title}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            } else if (e.key === "Escape") {
              e.preventDefault();
              p.onClose();
            }
          }}
        />
        <button className={`oc-ask-send ${text.trim() ? "is-ready" : ""}`} disabled={!text.trim() || busy} onClick={() => void send()}>
          {p.sendLabel ?? T.send}
        </button>
      </div>
      {error && (
        <p className="oc-ask-err">
          <Icon name="warn" size={14} /> {error}
        </p>
      )}
    </div>
  );
}

/** A run on its way, where its result will appear: a quiet line that the result replaces (the board's label says who is editing) */
export function RunningMarker(p: { store: ViewStore; target: () => Box | null; bounds: Bounds; gap?: Gap; onOpen: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useAnchored(ref, p.store, p.target, p.bounds, p.gap ?? 8);
  return (
    <div ref={ref} className="oc-result oc-anchored is-running" role="status" aria-label={T.running} onPointerDown={(e) => e.stopPropagation()}>
      <div className="oc-result-head">
        <span className="spinner" aria-hidden="true" />
        <p className="oc-result-text">{T.running}</p>
        <button className="link oc-result-open" onClick={p.onOpen}>
          {T.open}
        </button>
      </div>
    </div>
  );
}

/** A run's end, at what it was about: the reply (a few lines; the whole conversation is in the column), Undo, the conversation, × */
export function ResultMarker(p: {
  store: ViewStore;
  target: () => Box | null;
  bounds: Bounds;
  gap?: Gap;
  status: "done" | "error" | "cancelled";
  reply: string;
  onUndo?: () => Promise<void>;
  onOpen: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [undone, setUndone] = useState(false);
  useAnchored(ref, p.store, p.target, p.bounds, p.gap ?? 8);
  // It takes the toolbar's place until it goes: × or a press anywhere else (the toolbar comes back)
  useEffect(() => {
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && p.onClose();
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, []);
  const text = p.reply || (p.status === "done" ? T.done : p.status === "cancelled" ? T.cancelled : T.failed);
  return (
    <div ref={ref} className={`oc-result oc-anchored is-${p.status}`} role="status" aria-label={T.result} onPointerDown={(e) => e.stopPropagation()}>
      <div className="oc-result-head">
        <span className={`dot ${p.status === "done" ? "ok" : "bad"}`} aria-hidden="true" />
        <p className="oc-result-text">{text}</p>
        <button className="icon-btn sm" aria-label={T.close} title={T.close} onClick={p.onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="oc-result-acts">
        {p.onUndo && p.status === "done" && (
          <button
            className="btn"
            disabled={undone}
            onClick={() =>
              void p.onUndo!().then(() => {
                setUndone(true);
              })
            }
          >
            {undone ? T.undone : T.undo}
          </button>
        )}
        <button className="btn" onClick={p.onOpen}>
          {T.open}
        </button>
      </div>
    </div>
  );
}
