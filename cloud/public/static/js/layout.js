// AI-generated with Claude Code, 2026-12-08, reviewed by Hyun Park
// A canvas's board layout fitted into its dashboard frame (docs/design/screens/cloud-board-feel-b-moves.html, move 3). Pure: no DOM, no
// network, so test/cloud-layout.test.mjs runs it in Node and frames.js draws what it returns. The input is the owner's board.json from a
// decrypted manifest: owner-authored data, so every number is checked, sizes and counts are capped and nothing here can run long.
//
// The frame is 264 x 165 (16:10) with 12 inside, so the layout gets 240 x 141. Scale = min(240 / W, 141 / H) over the boards and the
// title notes (row labels), centred. When a 1440 board would come out under 12 px the scale stops at 1/120: the layout is then shown from
// its top-left and the frame clips the rest. Boards keep at least 2 px between them (each is inset by what the scaled gap lacks). Title
// notes become grey bars, half an em a character wide; their words are never drawn (they would be under 13 px).

export const FRAME_W = 264;
export const FRAME_H = 165;
export const PAD = 12;
export const MIN_SCALE = 1 / 120;
/** Boards drawn per frame (a canvas may hold thousands; the frame is 264 px wide anyway) */
export const MAX_DRAW = 400;
/** Entries looked at in board.json's boards and notes, whatever they hold */
export const MAX_SCAN = 5000;
export const MAX_LABELS = 100;
const COORD = 1e7;
const SIZE = 1e6;
const GAP = 2;

const isNum = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const r2 = (v) => Math.round(v * 100) / 100;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const plain = (o) => !!o && typeof o === "object" && !Array.isArray(o);

/** board.boards → [{ file, x, y, w, h, title }] (valid entries only, at most `max`) and how many valid boards were seen */
export function readBoards(board, max = MAX_DRAW) {
  const out = [];
  let total = 0;
  if (!plain(board) || !plain(board.boards)) return { boards: out, total };
  let seen = 0;
  for (const file in board.boards) {
    if (!own(board.boards, file)) continue;
    if (++seen > MAX_SCAN) break;
    const b = board.boards[file];
    if (!plain(b) || !isNum(b.x, -COORD, COORD) || !isNum(b.y, -COORD, COORD) || !isNum(b.w, 1, SIZE) || !isNum(b.h, 1, SIZE)) continue;
    total++;
    if (out.length >= max) continue;
    const title = typeof b.title === "string" && b.title.trim() ? b.title.trim().slice(0, 200) : String(file).replace(/\.html?$/i, "").split("/").pop().slice(0, 200);
    out.push({ file: String(file), x: b.x, y: b.y, w: b.w, h: b.h, title });
  }
  return { boards: out, total };
}

/** board.notes of kind "title" → row labels { x, y, w, em } (w: half an em a character, at most maxW) */
export function readLabels(board) {
  const out = [];
  if (!plain(board) || !plain(board.notes)) return out;
  let seen = 0;
  for (const id in board.notes) {
    if (!own(board.notes, id)) continue;
    if (++seen > MAX_SCAN || out.length >= MAX_LABELS) break;
    const n = board.notes[id];
    if (!plain(n) || n.kind !== "title" || typeof n.text !== "string" || !n.text.trim()) continue;
    if (!isNum(n.x, -COORD, COORD) || !isNum(n.y, -COORD, COORD)) continue;
    const em = isNum(n.size, 4, 2000) ? n.size : 72;
    const chars = Math.min(n.text.trim().length, 4000);
    const w = Math.min(chars * em * 0.5, isNum(n.maxW, 1, SIZE) ? n.maxW : SIZE);
    out.push({ x: n.x, y: n.y, w, em });
  }
  return out;
}

/** Board rows: boards sorted by top, a new row when a board starts below every board of the current row */
export function countRows(boards) {
  const s = [...boards].sort((a, b) => a.y - b.y);
  let rows = 0;
  let bottom = -Infinity;
  for (const b of s) {
    if (b.y >= bottom) {
      rows++;
      bottom = b.y + b.h;
    } else bottom = Math.max(bottom, b.y + b.h);
  }
  return rows;
}

/** The smallest gap between two boards that face each other (overlap on the other axis); Infinity when none do */
export function minGap(boards) {
  let g = Infinity;
  for (let i = 0; i < boards.length; i++) {
    const a = boards[i];
    for (let j = i + 1; j < boards.length; j++) {
      const b = boards[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (oy > 0 && ox <= 0) g = Math.min(g, -ox);
      else if (ox > 0 && oy <= 0) g = Math.min(g, -oy);
    }
  }
  return g;
}

/**
 * board.json → what the frame draws, or null when there is nothing to draw:
 * { scale, clamped, total, rows, boards: [{ file, title, x, y, w, h }], labels: [{ x, y, w, h }] } in frame pixels (0..264, 0..165;
 * anything past the frame is left out). total: valid boards in board.json (more than boards.length when capped).
 */
export function fitLayout(board, { max = MAX_DRAW } = {}) {
  const { boards, total } = readBoards(board, max);
  if (!boards.length) return null;
  const labels = readLabels(board);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of boards) (x0 = Math.min(x0, b.x)), (y0 = Math.min(y0, b.y)), (x1 = Math.max(x1, b.x + b.w)), (y1 = Math.max(y1, b.y + b.h));
  for (const l of labels) (x0 = Math.min(x0, l.x)), (y0 = Math.min(y0, l.y)), (x1 = Math.max(x1, l.x + l.w)), (y1 = Math.max(y1, l.y + l.em));
  const W = x1 - x0;
  const H = y1 - y0;
  let scale = Math.min((FRAME_W - 2 * PAD) / W, (FRAME_H - 2 * PAD) / H);
  if (!Number.isFinite(scale) || scale <= 0) return null;
  const clamped = scale < MIN_SCALE;
  if (clamped) scale = MIN_SCALE;
  const ox = clamped ? PAD - x0 * scale : (FRAME_W - W * scale) / 2 - x0 * scale;
  const oy = clamped ? PAD - y0 * scale : (FRAME_H - H * scale) / 2 - y0 * scale;
  const inset = Math.min(GAP, Math.max(0, GAP - minGap(boards) * scale));
  const inFrame = (r) => r.x < FRAME_W && r.y < FRAME_H && r.x + r.w > 0 && r.y + r.h > 0;
  const outBoards = [];
  for (const b of boards) {
    const w = Math.max(1, b.w * scale - inset);
    const h = Math.max(1, b.h * scale - inset);
    const r = { file: b.file, title: b.title, x: r2(b.x * scale + ox + (b.w * scale - w) / 2), y: r2(b.y * scale + oy + (b.h * scale - h) / 2), w: r2(w), h: r2(h) };
    if (inFrame(r)) outBoards.push(r);
  }
  const outLabels = [];
  for (const l of labels) {
    const r = { x: r2(l.x * scale + ox), y: r2((l.y + l.em * 0.28) * scale + oy), w: r2(Math.max(1, l.w * scale)), h: r2(Math.max(1.5, l.em * 0.44 * scale)) };
    if (inFrame(r)) outLabels.push(r);
  }
  return { scale, clamped, total, rows: countRows(boards), boards: outBoards, labels: outLabels };
}
