// AI-generated with Claude Code, 2026-12-06
// Live share, following a person: the part of the canvas each person is looking at (the centre of their clear area in canvas
// coordinates, their zoom, that area's size in CSS px, and their page). The owner's side checks every one before passing it on,
// guests' and its own alike: finite numbers in bounds and a page that exists. Nothing here is written anywhere.

export const VIEW_LIMITS = {
  /** Canvas coordinates of the centre (boards live well inside this) */
  coord: 1e6,
  zoomMin: 0.01,
  zoomMax: 8,
  /** The visible area's size in CSS px */
  sizeMin: 50,
  sizeMax: 16384,
  /** Page ids are short (board.json) */
  page: 100,
  /** Viewport updates per second per person (more are dropped) */
  rate: 20,
};

const num = (n) => typeof n === "number" && Number.isFinite(n);
const r = (n, k) => Math.round(n * k) / k;

/**
 * v: { x, y, zoom, w, h, page } as sent; pages: the page ids board.json has (a Set). Returns the same shape rounded, or null when
 * anything is missing, not a finite number, out of bounds, or names a page that does not exist
 */
export function cleanViewport(v, pages) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const { x, y, zoom, w, h } = v;
  if (![x, y, zoom, w, h].every(num)) return null;
  const L = VIEW_LIMITS;
  if (Math.abs(x) > L.coord || Math.abs(y) > L.coord) return null;
  if (zoom < L.zoomMin || zoom > L.zoomMax) return null;
  if (w < L.sizeMin || w > L.sizeMax || h < L.sizeMin || h > L.sizeMax) return null;
  let page = null;
  if (v.page != null) {
    if (typeof v.page !== "string" || !v.page || v.page.length > L.page || !pages?.has(v.page)) return null;
    page = v.page;
  }
  return { x: r(x, 10), y: r(y, 10), zoom: r(zoom, 1e4), w: Math.round(w), h: Math.round(h), page };
}

/** A per-person limiter: true while under VIEW_LIMITS.rate updates in the last second */
export function viewRate() {
  let n = 0;
  let t = 0;
  return () => {
    const now = Date.now();
    if (now - t > 1000) (n = 0), (t = now);
    return ++n <= VIEW_LIMITS.rate;
  };
}
