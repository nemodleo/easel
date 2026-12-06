// AI-generated with Claude Code, 2026-12-06
// Zoomed far out, a title note keeps about 12px on screen (it scales up from its top-left corner), so it grows past its place on the
// canvas and can cover the names of the boards under it. Then the title wins and those board names give way (hidden, place kept).
// A title at its own size, and a board name it does not cover, are left exactly as they were. No imports, so the tests can load it.

export type Box = { x: number; y: number; w: number; h: number };

/** A title note never drops below this many px on screen */
export const TITLE_MIN_PX = 12;

/** How much a title of font size `fs` (canvas px) is scaled up at `zoom`; 1 when it is big enough on its own */
export const titleScale = (fs: number, zoom: number) => (fs * zoom < TITLE_MIN_PX ? TITLE_MIN_PX / (fs * zoom) : 1);

const meets = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The boards whose name (its box, canvas coordinates) a scaled-up title (its scaled box) covers */
export function yieldedLabels(titles: Box[], names: { file: string; box: Box }[]): string[] {
  if (!titles.length) return [];
  return names.filter((n) => titles.some((t) => meets(t, n.box))).map((n) => n.file);
}
