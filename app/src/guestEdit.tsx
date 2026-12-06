// AI-generated with Claude Code, 2026-12-06, reviewed by Hyun Park
// Live share, edit links: the guest's editing on the viewer canvas. The selection is the guest's own (read from the board it shows; the
// owner's server never sees it except as "(name) editing"), and every change goes up as one structured operation (guestMain.tsx →
// /api/guest/edit), never as markup. The panel and the toolbar are the editor's own (Properties, ElementBar, Layers, Crumbs) with
// what guests cannot do left out: code, adjustable values, More (CSS), copy and paste, screenshots, AI, link attributes.
import { useCallback, useEffect, useRef, useState } from "react";

import type { Tokens } from "./ds";
import { crumbPaths } from "./directSelect";
import { Crumbs } from "./ElementBar";
import { computedStyles, elementAt, inlineStyles, pathOf, rectOf, type Rect } from "./editor";
import { Icon } from "./icons";
import { Layers, type LayerNode } from "./Layers";
import type { LiveSel } from "./live";
import { Properties, type AlignDir } from "./Properties";
import { strings } from "./strings";
import type { Selection } from "./types";
import { kindLabel } from "./useElementSelect";

/** What the guest page gives the viewer for editing (guestMain.tsx) */
export type ViewerEdit = {
  /** on: editing now; stopped: the owner stopped editing (view and comment go on); offline: the connection dropped */
  state: "on" | "stopped" | "offline";
  canUndo: boolean;
  canRedo: boolean;
  tokens: Tokens | null;
  /** Other people's selected elements */
  sels: LiveSel[];
  /** The last element someone else saved (a toast tells the guest who has it selected) */
  edited: { file: string; path: string; name: string; at: number } | null;
  /** One change; false when it was refused (the reason is already shown) */
  op: (body: Record<string, unknown>) => Promise<boolean>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  select: (sel: { file: string; path: string } | null) => void;
};

export type GuestSel = { file: string; path: string; rect: Rect; selection: Selection };

/** The element's Selection as the editor's panel reads it, made from the board this page shows (n changes with each reload) */
export function selectionOf(doc: Document, file: string, path: string, n: number): Selection | null {
  const el = elementAt(doc, path);
  if (!el) return null;
  const { kind, label } = kindLabel(el);
  return { file, path, tag: el.tagName.toLowerCase(), text: el.textContent ?? "", outerHTML: "", hash: `g${n}`, styles: computedStyles(el), inlineStyle: inlineStyles(el), kind, label };
}

/** The guest's selected element: one at a time, kept across reloads of its board (the same path), dropped when it is gone */
export function useGuestSelect(getFrame: (f: string) => HTMLIFrameElement | null | undefined, onChange: (sel: { file: string; path: string } | null) => void) {
  const [sel, setSel] = useState<GuestSel | null>(null);
  const n = useRef(0);
  const cur = useRef<GuestSel | null>(null);
  cur.current = sel;
  const read = useCallback(
    (file: string, path: string): GuestSel | null => {
      const doc = getFrame(file)?.contentDocument;
      const el = doc ? elementAt(doc, path) : null;
      const selection = doc && el ? selectionOf(doc, file, path, ++n.current) : null;
      return el && selection ? { file, path, rect: rectOf(el), selection } : null;
    },
    [getFrame],
  );
  const select = useCallback(
    (file: string | null, path?: string) => {
      const next = file && path != null ? read(file, path) : null;
      setSel(next);
      onChange(next ? { file: next.file, path: next.path } : null);
    },
    [read, onChange],
  );
  // Follow the board: a reload (its file changed) reads the same path again; a scroll inside moves the box
  useEffect(() => {
    if (!sel) return;
    const frame = getFrame(sel.file);
    if (!frame) return;
    const again = () => {
      const s = cur.current;
      if (!s) return;
      const next = read(s.file, s.path);
      setSel(next);
      if (!next) onChange(null);
    };
    let win: Window | null = null;
    const attach = () => {
      win?.removeEventListener("scroll", again, true);
      win = frame.contentWindow;
      win?.addEventListener("scroll", again, true);
    };
    const onLoad = () => (attach(), again());
    attach();
    frame.addEventListener("load", onLoad);
    return () => {
      frame.removeEventListener("load", onLoad);
      win?.removeEventListener("scroll", again, true);
    };
  }, [sel?.file, getFrame, read]);
  return { sel, select, refresh: () => sel && setSel(read(sel.file, sel.path)) };
}

/** An element's words for its layer row: text nodes only, never what is inside style or script */
function shownText(el: Element, max = 200): string {
  let out = "";
  const walk = (n: Node) => {
    for (const c of Array.from(n.childNodes)) {
      if (out.length > max) return;
      if (c.nodeType === 3) out += `${c.nodeValue} `;
      else if (c.nodeType === 1 && !/^(STYLE|SCRIPT|TEMPLATE|NOSCRIPT)$/.test((c as Element).tagName)) walk(c);
    }
  };
  walk(el);
  return out;
}

/** The layer tree of the board as shown (the same paths the server uses: element children from <body>) */
export function domTree(doc: Document | null | undefined, maxDepth = 12): LayerNode[] {
  if (!doc?.body) return [];
  const walk = (el: Element, path: string, depth: number): LayerNode[] =>
    Array.from(el.children).map((c, i) => {
      const p = path ? `${path}/${i}` : String(i);
      const cls = c.getAttribute("class")?.trim().split(/\s+/)[0];
      const text = shownText(c).replace(/\s+/g, " ").trim().slice(0, 40);
      return { path: p, tag: c.tagName.toLowerCase(), ...(cls ? { cls } : {}), text, children: depth < maxDepth ? walk(c, p, depth + 1) : [] };
    });
  return walk(doc.body, "", 0);
}

/** Elements whose text is code or that are not drawn: never edited, as on the server (guestEdit.mjs LOCKED) */
const LOCKED = /^(script|style|link|meta|base|title|template|noscript|iframe|frame|object|embed|textarea)$/i;
export const lockedEl = (el: Element | null) => {
  for (let n = el; n && n.tagName !== "BODY"; n = n.parentElement) if (LOCKED.test(n.tagName)) return true;
  return !el;
};

/**
 * Double-click: the element's text edited in place, as in the editor (Enter saves, Shift+Enter a new line, Esc cancels). onDone gets
 * the new text, or null when nothing changed or it was cancelled
 */
export function editTextInPlace(el: HTMLElement, onDone: (text: string | null) => void) {
  if (Array.from(el.children).some((c) => c.tagName !== "BR")) return false;
  const before = el.innerText ?? "";
  const own = el.getAttribute("contenteditable");
  el.contentEditable = "true";
  el.focus();
  const doc = el.ownerDocument;
  const r = doc.createRange();
  r.selectNodeContents(el);
  doc.getSelection()?.removeAllRanges();
  doc.getSelection()?.addRange(r);
  const guard = (e: Event) => {
    if (el.contains(e.target as Node)) return void (e.type === "click" && e.preventDefault());
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "mousedown") el.blur();
  };
  doc.addEventListener("mousedown", guard, true);
  doc.addEventListener("click", guard, true);
  let cancelled = false;
  let composing = false;
  let blurred = false;
  const finish = () => {
    el.removeEventListener("keydown", onKey);
    el.removeEventListener("blur", onBlur);
    el.removeEventListener("compositionstart", onStart);
    el.removeEventListener("compositionend", onEnd);
    doc.removeEventListener("mousedown", guard, true);
    doc.removeEventListener("click", guard, true);
    if (own == null) el.removeAttribute("contenteditable");
    else el.setAttribute("contenteditable", own);
    const text = (el.innerText ?? "").replace(/\n$/, "");
    if (cancelled || text === before) {
      if (cancelled) el.innerText = before;
      return onDone(null);
    }
    onDone(text);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      el.blur();
    } else if (e.key === "Escape") {
      cancelled = true;
      el.blur();
    }
  };
  const onStart = () => (composing = true);
  const onEnd = () => {
    composing = false;
    if (blurred) finish();
  };
  const onBlur = () => {
    if (composing) blurred = true;
    else finish();
  };
  el.addEventListener("keydown", onKey);
  el.addEventListener("blur", onBlur);
  el.addEventListener("compositionstart", onStart);
  el.addEventListener("compositionend", onEnd);
  return true;
}

/** Ops that align an element in its parent (the editor's alignOps, as style properties) */
export function alignProps(doc: Document, path: string, dir: AlignDir): Record<string, string> | null {
  const el = elementAt(doc, path);
  const parent = el?.parentElement;
  if (!el || !parent) return null;
  const cs = doc.defaultView!.getComputedStyle(parent);
  const flex = /flex/.test(cs.display);
  const column = flex && cs.flexDirection.startsWith("column");
  const horizontal = dir === "left" || dir === "hcenter" || dir === "right";
  const pos = dir === "left" || dir === "top" ? "start" : dir === "right" || dir === "bottom" ? "end" : "center";
  const self = { start: "flex-start", center: "center", end: "flex-end" }[pos];
  if (flex && (horizontal ? column : !column)) return { "align-self": self };
  if (horizontal) return pos === "start" ? { "margin-left": "0", "margin-right": "auto" } : pos === "end" ? { "margin-left": "auto", "margin-right": "0" } : { "margin-left": "auto", "margin-right": "auto" };
  if (!flex) return null;
  return pos === "start" ? { "margin-top": "0", "margin-bottom": "auto" } : pos === "end" ? { "margin-top": "auto", "margin-bottom": "0" } : { "margin-top": "auto", "margin-bottom": "auto" };
}

const nameOf = (el: Element | null) => {
  if (!el) return "";
  const { kind, label } = kindLabel(el);
  if (kind !== "container") return label ? `${strings.inspector.kindName(kind)} "${label.slice(0, 24)}"` : strings.inspector.kindName(kind);
  const cls = el.classList[0];
  return `${strings.inspector.kindName(kind)}${el.id ? ` #${el.id}` : cls ? ` .${cls}` : ""}`;
};

/** The guest's right card while an element is selected: Properties only (one tab), the element's name and place, its layers, the
 * guest-safe property groups, Duplicate and Delete. offline: shown greyed with the reason at the top, nothing can change */
export function GuestInspector(p: {
  sel: GuestSel;
  doc: Document | null;
  boardTitle: string;
  version: number;
  tokens: Tokens | null;
  vars: Record<string, string>;
  offline: boolean;
  maxHeight: number;
  onStyle: (prop: string, value: string) => void;
  onProps: (props: Record<string, string>) => void;
  onWrap: (display: "flex" | "grid") => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSelectPath: (path: string) => void;
  onBoard: () => void;
  onMove: (path: string, toParentPath: string, index: number) => void;
}) {
  const s = p.sel.selection;
  const el = p.doc ? elementAt(p.doc, s.path) : null;
  const attrs: Record<string, string> = {};
  if (el) for (const a of Array.from(el.attributes)) attrs[a.name] = a.value;
  const { paths, skipped } = crumbPaths(s.path);
  const [tree, setTree] = useState<LayerNode[]>([]);
  useEffect(() => setTree(domTree(p.doc)), [p.doc, p.version, s.path]);
  const bg = (() => {
    let n: Element | null = el;
    const w = el?.ownerDocument.defaultView;
    for (; n && w; n = n.parentElement) {
      const c = w.getComputedStyle(n).backgroundColor;
      if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c;
    }
    return "rgb(255, 255, 255)";
  })();
  return (
    <aside className={`oc-card oc-right guest-props ${p.offline ? "is-off" : ""}`} aria-label={strings.live.props} style={{ maxHeight: p.maxHeight }}>
      <div className="oc-rhead guest-tabs">
        <span className="guest-tab" role="tab" aria-selected="true">
          {strings.live.props}
        </span>
      </div>
      {p.offline && (
        <p className="guest-off" role="status">
          <Icon name="info" size={16} />
          {strings.live.editOffline}
        </p>
      )}
      <div className="pp">
        <div className="pp-scroll" inert={p.offline ? true : undefined}>
          <div className="pp-head">
            <span className="pp-file">{s.file}</span>
            <h3 className="pp-name">
              <span>{nameOf(el) || s.tag}</span>
            </h3>
            <div className="pp-crumb">
              <Crumbs board={p.boardTitle} parents={paths.map((x) => ({ path: x, name: p.doc ? nameOf(elementAt(p.doc, x)) : x }))} skipped={skipped} current={nameOf(el)} title={strings.inspector.crumbElement(s.tag, s.path)} onBoard={p.onBoard} onPath={p.onSelectPath} />
            </div>
          </div>
          <section className="pp-group">
            <Layers file={s.file} version={p.version} selected={[s.path]} tree={tree} onSelect={(x) => p.onSelectPath(x)} onMove={p.onMove} />
          </section>
          <Properties
            limited
            selection={s}
            inline={s.inlineStyle}
            attrs={attrs}
            tokens={p.tokens}
            bg={bg}
            vars={p.vars}
            onStyle={p.onStyle}
            onAttr={() => {}}
            onWrap={p.onWrap}
            canWrap={!!el && !lockedEl(el)}
            onAlign={(dir) => {
              const props = p.doc ? alignProps(p.doc, s.path, dir) : null;
              if (props) p.onProps(props);
            }}
            onReplaceImage={null}
          />
        </div>
        <footer className="guest-foot" inert={p.offline ? true : undefined}>
          <button className="btn" onClick={p.onDuplicate}>
            <Icon name="copy" size={16} />
            {strings.live.duplicate}
          </button>
          <button className="icon-btn danger" aria-label={strings.live.delete} title={strings.live.delete} onClick={p.onDelete}>
            <Icon name="trash" size={16} />
          </button>
        </footer>
      </div>
    </aside>
  );
}

/** The element under a point (client px) on a board, as the editor finds it; never a locked element */
export function pickAt(frame: HTMLIFrameElement | null | undefined, clientX: number, clientY: number): { el: Element; path: string } | null {
  const doc = frame?.contentDocument;
  if (!frame || !doc?.body) return null;
  const r = frame.getBoundingClientRect();
  const k = r.width / (frame.offsetWidth || r.width) || 1;
  let t = doc.elementFromPoint((clientX - r.left) / k, (clientY - r.top) / k);
  while (t && lockedEl(t) && t !== doc.body) t = t.parentElement;
  if (!t || t === doc.body || t === doc.documentElement) return null;
  const path = pathOf(t);
  return path == null ? null : { el: t, path };
}
