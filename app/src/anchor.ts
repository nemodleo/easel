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
export type Gap = number | { above: number; below: number; first?: "below"; side?: "right" };
/** Where a box of `size` goes for `target`: above with the gap, else below, else pinned to the top of the bounds; centred, then clamped */
export function place(target: Box, size: { w: number; h: number }, b: Bounds, gap: Gap = 8): { x: number; y: number; below: boolean } {
  const g = typeof gap === "number" ? { above: gap, below: gap } : gap;
  let below = false;
  let y = target.y - g.above - size.h;
  // Beside it on the right, centred on its line (a board request's marker after the board's tags): growing downward
  if (typeof gap !== "number" && gap.side === "right") {
    const line = Math.min(size.h, 36);
    const x = Math.max(b.left, Math.min(target.x + target.w + g.above, b.right - size.w));
    const y = Math.max(b.top, Math.min(target.y + target.h / 2 - line / 2, b.bottom - size.h));
    return { x: Math.round(x), y: Math.round(y), below: true };
  }
  // Below first (a request's marker on the element the toolbar sits above), above when there is no room below
  if (typeof gap !== "number" && gap.first === "below" && target.y + target.h + g.below + size.h <= b.bottom) return { ...placeX(target, size, b), y: Math.round(Math.max(b.top, target.y + target.h + g.below)), below: true };
  if (y < b.top) {
    const under = target.y + target.h + g.below;
    if (under + size.h <= b.bottom) {
      y = under;
      below = true;
    } else y = b.top;
  }
  y = Math.max(b.top, Math.min(y, b.bottom - size.h));
  return { ...placeX(target, size, b), y: Math.round(y), below };
}
/**
 * A small pill for an element that should not cover what follows it (a request being worked on): outside the board's edge, level
 * with the element, on the right, then on the left, where it covers no other board; above the element when the toolbar is not there;
 * below it as the last resort
 */
export function placeBeside(el: Box, board: Box, size: { w: number; h: number }, b: Bounds, toolbar: boolean, others: Box[] = [], gap = 24): { x: number; y: number; below: boolean; side: "right" | "left" | "above" | "below" } {
  const level = Math.round(Math.max(b.top, Math.min(el.y + el.h / 2 - size.h / 2, b.bottom - size.h)));
  // A free spot: inside the bounds and over no other board (the gap clears the pins' flags on the board's edge)
  const free = (x: number) => x >= b.left && x + size.w <= b.right && !others.some((o) => x < o.x + o.w && o.x < x + size.w && level < o.y + o.h && o.y < level + size.h);
  const right = board.x + board.w + gap;
  if (free(right)) return { x: Math.round(right), y: level, below: true, side: "right" };
  const left = board.x - gap - size.w;
  if (free(left)) return { x: Math.round(left), y: level, below: true, side: "left" };
  // Above stays inside the board, off its own name and tags
  const up = el.y - 8 - size.h;
  if (!toolbar && up >= Math.max(b.top, board.y)) return { ...placeX(el, size, b), y: Math.round(up), below: false, side: "above" };
  return { ...placeX(el, size, b), y: Math.round(Math.max(b.top, Math.min(el.y + el.h + 8, b.bottom - size.h))), below: true, side: "below" };
}
const placeX = (target: Box, size: { w: number }, b: Bounds) => ({ x: Math.round(Math.max(b.left, Math.min(target.x + target.w / 2 - size.w / 2, b.right - size.w))) });

/** Keeps `ref` placed at `target()` (window px) inside `bounds`, through every view change; hidden while there is no target. `avoid`:
 * boxes of this selector earlier in the page that it would overlap push it on, past them (request markers at elements close together) */
export type Placer = (target: Box, size: { w: number; h: number }, bounds: Bounds) => { x: number; y: number; below: boolean };
export function useAnchored(ref: RefObject<HTMLElement | null>, store: ViewStore, target: () => Box | null, bounds: Bounds, gap: Gap = 8, avoid?: string, placer?: Placer) {
  const live = useRef({ target, bounds, gap, avoid, placer });
  live.current = { target, bounds, gap, avoid, placer };
  const apply = () => {
    const el = ref.current;
    if (!el) return;
    const t = live.current.target();
    if (!t) {
      el.style.visibility = "hidden";
      return;
    }
    const size = { w: el.offsetWidth, h: el.offsetHeight };
    const p = live.current.placer ? live.current.placer(t, size, live.current.bounds) : place(t, size, live.current.bounds, live.current.gap);
    if (live.current.avoid)
      for (const o of document.querySelectorAll<HTMLElement>(live.current.avoid)) {
        if (o === el) break;
        if (o.style.visibility === "hidden") continue;
        const ox = parseFloat(o.style.left), oy = parseFloat(o.style.top);
        const hit = p.x < ox + o.offsetWidth && ox < p.x + el.offsetWidth && p.y < oy + o.offsetHeight && oy < p.y + el.offsetHeight;
        if (hit) p.y = p.below ? oy + o.offsetHeight + 6 : oy - 6 - el.offsetHeight;
      }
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
