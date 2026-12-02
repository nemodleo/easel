// AI-generated with Claude Code, 2026-12-02
// Things that act on an element sit at the element (2026-12-02, actions on the element): the element toolbar, the inline AI composer,
// the comment composer from the toolbar and a run's result marker. place() puts a box 8px above its target (clear of the element's
// move tab), below it when there is no room above, centred on it and kept inside the bounds (under the top cards, above the dock, left of an open column). useAnchored()
// keeps a box there through pan and zoom: it writes the position straight onto the element on every view change (no React render),
// so it moves with the canvas in the same frame.
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import type { ViewStore } from "./viewStore";

export type Box = { x: number; y: number; w: number; h: number };
export type Bounds = { left: number; top: number; right: number; bottom: number };

/** Space kept from the target: one gap, or one above and one below (the element's move tab stands 20 over its top-left corner) */
export type Gap = number | { above: number; below: number };
/** Where a box of `size` goes for `target`: above with the gap, else below, else pinned to the top of the bounds; centred, then clamped */
export function place(target: Box, size: { w: number; h: number }, b: Bounds, gap: Gap = 8): { x: number; y: number; below: boolean } {
  const g = typeof gap === "number" ? { above: gap, below: gap } : gap;
  let below = false;
  let y = target.y - g.above - size.h;
  if (y < b.top) {
    const under = target.y + target.h + g.below;
    if (under + size.h <= b.bottom) {
      y = under;
      below = true;
    } else y = b.top;
  }
  y = Math.max(b.top, Math.min(y, b.bottom - size.h));
  let x = target.x + target.w / 2 - size.w / 2;
  x = Math.max(b.left, Math.min(x, b.right - size.w));
  return { x: Math.round(x), y: Math.round(y), below };
}

/** Keeps `ref` placed at `target()` (window px) inside `bounds`, through every view change; hidden while there is no target */
export function useAnchored(ref: RefObject<HTMLElement | null>, store: ViewStore, target: () => Box | null, bounds: Bounds, gap: Gap = 8) {
  const live = useRef({ target, bounds, gap });
  live.current = { target, bounds, gap };
  const apply = () => {
    const el = ref.current;
    if (!el) return;
    const t = live.current.target();
    if (!t) {
      el.style.visibility = "hidden";
      return;
    }
    const p = place(t, { w: el.offsetWidth, h: el.offsetHeight }, live.current.bounds, live.current.gap);
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    el.style.visibility = "";
    el.dataset.below = p.below ? "true" : "false";
  };
  useLayoutEffect(apply);
  useEffect(() => store.subscribe(apply), [store]);
  return apply;
}

/** At an element: 8 over its move tab (20 tall, over the top-left corner) above, 8 past its resize handles below */
export const ELEMENT_GAP: Gap = { above: 28, below: 12 };
