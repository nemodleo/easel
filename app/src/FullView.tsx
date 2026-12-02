// AI-generated with Claude Code, 2026-12-01
// One board filling the canvas area under the app bar: the label's ⤢ (open in full window). A bar along its top: ← back to the canvas,
// the board's name, ↓ export, Fill / Fit. Esc goes back with the board selected (App). Fill gives the page the whole area and lets it
// scroll; Fit keeps the board's own size, scaled down to fit. Batch 3's prototype view reuses it with a board switcher in `title`.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { Icon } from "./icons";
import { strings } from "./strings";
import type { Board } from "./types";

export type FullMode = "fill" | "fit";

export function FullView(p: {
  board: Board;
  file: string;
  mode: FullMode;
  onMode: (m: FullMode) => void;
  onClose: () => void;
  onExport?: () => void;
  /** In place of the board's name (batch 3: the board switcher) */
  title?: ReactNode;
  /** After the name (batch 3: ← → between boards) */
  nav?: ReactNode;
  className?: string;
  /** The prototype view: no bar of its own (the canvas's two cards stay over it and carry its controls) */
  bare?: boolean;
  /** A new value loads the page again (Restart) */
  reloadKey?: number;
  /** Where it sits (the prototype view keeps clear of an open right column) */
  style?: React.CSSProperties;
  /** Esc, ← and → pressed inside the board's page (the page has the focus), outside a field */
  onKey?: (key: "Escape" | "ArrowLeft" | "ArrowRight") => void;
}) {
  const b = p.board.boards[p.file];
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The view opens with focus on its back button, so Esc and Tab start here and not on the canvas behind
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!p.bare) backRef.current?.focus({ preventScroll: true });
  }, [p.bare]);
  // Keys pressed inside the board's page (it has the focus after a click there) still move between boards and leave the view
  const onKey = useRef(p.onKey);
  onKey.current = p.onKey;
  const keysFrom = (frame: HTMLIFrameElement) => {
    const doc = frame.contentDocument;
    if (!doc) return;
    doc.addEventListener("keydown", (e) => {
      if (!onKey.current || !["Escape", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      onKey.current(e.key as "Escape" | "ArrowLeft" | "ArrowRight");
    });
  };
  if (!b) return null;
  const title = b.title ?? p.file;
  const pad = 24;
  const scale = Math.min(1, (box.w - pad * 2) / b.w, (box.h - pad * 2) / b.h);
  return (
    <div className={`oc-full ${p.bare ? "bare" : ""} ${p.className ?? ""}`} style={p.style} role="dialog" aria-label={strings.full.aria(title)}>
      {!p.bare && <div className="oc-full-bar">
        <button ref={backRef} className="icon-btn oc-ib" aria-label={strings.full.back} title={strings.full.back} onClick={p.onClose}>
          <Icon name="chevronLeft" />
        </button>
        {p.title ?? <strong className="oc-full-name" title={`${title} · ${p.file}`}>{title}</strong>}
        {p.nav}
        <span className="oc-full-gap" />
        {p.onExport && (
          <button className="icon-btn oc-ib" aria-label={strings.canvas.exportBoard} title={strings.canvas.exportBoard} onClick={p.onExport}>
            <Icon name="download" />
          </button>
        )}
        <div className="oc-seg oc-full-mode" role="radiogroup" aria-label={strings.full.mode}>
          {(["fill", "fit"] as const).map((m) => (
            <button key={m} role="radio" aria-checked={p.mode === m} className={p.mode === m ? "on" : ""} title={m === "fill" ? strings.full.fillTitle : strings.full.fitTitle} onClick={() => p.onMode(m)}>
              {m === "fill" ? strings.full.fill : strings.full.fit}
            </button>
          ))}
        </div>
      </div>}
      <div ref={stage} className={`oc-full-stage ${p.mode}`}>
        {p.mode === "fill" ? (
          <iframe key={`${p.file}-fill-${p.reloadKey ?? 0}`} src={`/screens/${p.file}`} title={title} className="oc-full-fill" onLoad={(e) => keysFrom(e.currentTarget)} />
        ) : (
          box.w > 0 && (
            <div className="oc-full-frame" style={{ width: Math.round(b.w * scale), height: Math.round(b.h * scale), borderRadius: (b.radius ?? 0) * scale }}>
              <iframe key={`${p.file}-fit-${p.reloadKey ?? 0}`} src={`/screens/${p.file}`} title={title} style={{ width: b.w, height: b.h, transform: `scale(${scale})`, transformOrigin: "0 0" }} onLoad={(e) => keysFrom(e.currentTarget)} />
            </div>
          )
        )}
      </div>
    </div>
  );
}
