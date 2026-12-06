// AI-generated with Claude Code, 2026-12-06
// Live share, following a person (like Figma's follow): the arithmetic, kept apart from React so it can be tested. Each person
// shares the part of the canvas in their clear area (the window minus the cards): its centre in canvas coordinates, their zoom and
// the area's size in CSS px. A follower fits that same region into their own clear area, so different window sizes see the same
// part of the canvas, and moves there in a short eased step per update instead of jumping.

export type View = { x: number; y: number; zoom: number };
export type Area = { x: number; y: number; w: number; h: number };
/** What a person is looking at: canvas-space centre, zoom, the visible area's size (CSS px), and their page (null: no pages) */
export type SharedView = { x: number; y: number; zoom: number; w: number; h: number; page: string | null };

/** The shared view of `v` (the canvas's view) seen through `area` (window px, relative to the canvas) */
export function shareOf(v: View, area: Area, page: string | null): SharedView {
  const r = (n: number, k: number) => Math.round(n * k) / k;
  return { x: r((area.x + area.w / 2 - v.x) / v.zoom, 10), y: r((area.y + area.h / 2 - v.y) / v.zoom, 10), zoom: r(v.zoom, 1e4), w: Math.round(area.w), h: Math.round(area.h), page };
}

/** The view that shows `s`'s region inside `area`, whole (the smaller of the two scales), centred, within the zoom limits */
export function fitShared(s: SharedView, area: Area, min: number, max: number): View {
  const ww = s.w / s.zoom;
  const wh = s.h / s.zoom;
  const zoom = Math.min(max, Math.max(min, Math.min(area.w / ww, area.h / wh)));
  return { zoom, x: area.x + area.w / 2 - s.x * zoom, y: area.y + area.h / 2 - s.y * zoom };
}

/** The view at `t` (0..1) of the way from `a` to `b` around the area's centre: the centre moves straight, the zoom evenly in scale */
export function between(a: View, b: View, t: number, area: Area): View {
  const cx = area.x + area.w / 2;
  const cy = area.y + area.h / 2;
  const ax = (cx - a.x) / a.zoom;
  const ay = (cy - a.y) / a.zoom;
  const bx = (cx - b.x) / b.zoom;
  const by = (cy - b.y) / b.zoom;
  const zoom = Math.exp(Math.log(a.zoom) + (Math.log(b.zoom) - Math.log(a.zoom)) * t);
  const wx = ax + (bx - ax) * t;
  const wy = ay + (by - ay) * t;
  return { zoom, x: cx - wx * zoom, y: cy - wy * zoom };
}

/** Ease-out (fast start, soft landing): each update starts where the last one was heading, so a moving target reads as one glide */
export const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** Two shared views close enough that following them again would not move anything visible */
export function sameShared(a: SharedView | null | undefined, b: SharedView | null | undefined) {
  if (!a || !b) return a === b;
  return a.page === b.page && a.w === b.w && a.h === b.h && Math.abs(a.zoom - b.zoom) < 1e-4 && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
}
