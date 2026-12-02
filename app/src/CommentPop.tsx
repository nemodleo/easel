// AI-generated with Claude Code, 2026-12-01
// Comments as a mode (Claude Design parity, batch 7). Two small cards that float by a pin on the canvas:
// - CommentComposer: in comment mode a press on a board or an element drops a pin there and opens this, anchored at the press: where
//   it points (board › element), the text, the For AI mark in host mode, Comment.
// - PinCard: a pin pressed while the right column is closed opens its thread here, beside the pin (with the column open, the thread
//   shows in the column instead, so it never shows twice). The thread itself is the Inspector's thread view.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { Icon } from "./icons";
import { strings } from "./strings";

/** Keeps a floating card inside the canvas area, beside a point (8px right of it, or left where it would not fit) */
function usePlace(at: { x: number; y: number }, w: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: at.x + 12, top: at.y - 8 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const left = at.x + 12 + w > window.innerWidth - 8 ? at.x - 12 - w : at.x + 12;
    const top = Math.min(Math.max(48, at.y - 8), window.innerHeight - r.height - 8);
    setPos({ left: Math.max(8, Math.round(left)), top: Math.round(top) });
  }, [at.x, at.y, w]);
  return { ref, pos };
}

export function CommentComposer(p: {
  at: { x: number; y: number };
  crumbs: string[];
  host: boolean;
  onSubmit: (text: string, forAi: boolean) => Promise<void>;
  onCancel: () => void;
}) {
  const W = 300;
  const { ref, pos } = usePlace(p.at, W);
  const [text, setText] = useState("");
  const [forAi, setForAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await p.onSubmit(text.trim(), forAi);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div ref={ref} className="cmt-pop cmt-composer" role="dialog" aria-label={strings.comments.title} style={{ left: pos.left, top: pos.top, width: W }} onPointerDown={(e) => e.stopPropagation()}>
      <p className="cmt-crumbs" title={p.crumbs.join(" › ")}>
        {p.crumbs.map((c, i) => (
          <span key={i}>
            {i > 0 && <span className="cmt-sep" aria-hidden="true"> › </span>}
            {c}
          </span>
        ))}
      </p>
      <textarea
        autoFocus
        value={text}
        aria-label={strings.comments.title}
        placeholder={strings.comments.placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
          if (e.key === "Escape") {
            e.stopPropagation();
            p.onCancel();
          }
        }}
      />
      <div className="cmt-bar">
        {p.host && (
          <label className="check req-check" title={strings.requests.forAiCheckTitle}>
            <input type="checkbox" checked={forAi} onChange={(e) => setForAi(e.target.checked)} />
            <i className={forAi ? "on" : ""} aria-hidden="true">{forAi && <Icon name="check" size={12} />}</i>
            {strings.requests.forAiCheck}
          </label>
        )}
        <span className="cmt-gap" />
        <button className="btn" onClick={p.onCancel}>
          {strings.requests.cancel}
        </button>
        <button className="btn primary" disabled={!text.trim() || busy} onClick={() => void send()}>
          {strings.comments.add}
        </button>
      </div>
    </div>
  );
}

/** A thread beside its pin; Esc or a press elsewhere closes it */
export function PinCard(p: { at: { x: number; y: number }; onClose: () => void; children: ReactNode }) {
  const W = 320;
  const { ref, pos } = usePlace(p.at, W);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t && (ref.current?.contains(t) || t.closest(".pin, .menu, .dialog"))) return;
      p.onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(document.activeElement instanceof HTMLTextAreaElement)) p.onClose();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key);
    };
  }, [p.onClose]);
  return (
    <div ref={ref} className="cmt-pop cmt-thread" style={{ left: pos.left, top: pos.top, width: W }} onPointerDown={(e) => e.stopPropagation()}>
      {p.children}
    </div>
  );
}
