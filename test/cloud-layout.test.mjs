// AI-generated with Claude Code, 2026-12-08, reviewed by Hyun Park
// The dashboard's layout drawing (cloud/public/static/js/layout.js): the three canvases of the board-feel boards (Intercut 0.034,
// Farmclub 0.062, Easel UI's 105 boards clamped at 1/120), hostile board.json (NaN, negative, zero and huge sizes, thousands of boards,
// junk notes) that must neither hang nor draw outside the frame, and the dashboard's copy of the protocol module.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { FRAME_H, FRAME_W, MAX_DRAW, MIN_SCALE, countRows, fitLayout, minGap } from "../cloud/public/static/js/layout.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const fixture = (n) => JSON.parse(fs.readFileSync(path.join(HERE, "fixtures/cloud-layout", `${n}.json`), "utf8"));
const inside = (r) => r.x < FRAME_W && r.y < FRAME_H && r.x + r.w > 0 && r.y + r.h > 0;
/** Smallest space between two drawn boards that face each other */
const drawnGap = (bs) => minGap(bs);

test("Intercut (12 boards, 3 rows): scale 0.034, centred, height-bound, posters 36 x 51", () => {
  const f = fitLayout(fixture("intercut"));
  assert.ok(Math.abs(f.scale - 0.034) < 0.0005, String(f.scale));
  assert.equal(f.clamped, false);
  assert.equal(f.total, 12);
  assert.equal(f.rows, 3);
  assert.equal(f.boards.length, 12);
  assert.equal(f.labels.length, 3);
  const poster = f.boards.find((b) => b.title === "Poster · night");
  assert.ok(Math.abs(poster.w - 36.26) < 0.05 && Math.abs(poster.h - 51.3) < 0.05, JSON.stringify(poster));
  const minX = Math.min(...f.boards.map((b) => b.x));
  const maxX = Math.max(...f.boards.map((b) => b.x + b.w));
  assert.ok(Math.abs(minX - (FRAME_W - maxX)) < 0.05, "centred across");
  assert.ok(Math.abs(f.labels[0].y - 12.67) < 0.05, "the first row label sits at the top inner edge");
  assert.ok(drawnGap(f.boards) >= 2 - 0.02, "2 px between boards");
});

test("Farmclub (9 phone boards, 2 rows): scale 0.062, phones 24 x 52", () => {
  const f = fitLayout(fixture("farmclub"));
  assert.ok(Math.abs(f.scale - 0.062) < 0.0005, String(f.scale));
  assert.equal(f.clamped, false);
  assert.equal(f.rows, 2);
  const b = f.boards[0];
  assert.ok(Math.abs(b.w - 24.03) < 0.05 && Math.abs(b.h - 52.01) < 0.05, JSON.stringify(b));
  assert.ok(Math.abs(f.labels[0].h - 1.97) < 0.05, "label bar thickness grows with the scale");
});

test("Easel UI (105 boards): the scale stops at 1/120 (a 1440 board stays 12 px), shown from the top-left and clipped", () => {
  const f = fitLayout(fixture("easel-ui"));
  assert.equal(f.clamped, true);
  assert.equal(f.scale, MIN_SCALE);
  assert.ok(Math.abs(f.scale - 0.0083) < 0.0001);
  assert.equal(f.total, 105);
  assert.ok(f.boards.length < 105, "boards past the frame's bottom are left out");
  assert.ok(f.boards.every(inside) && f.labels.every(inside));
  const b1440 = f.boards.find((b) => b.title === "AI chat");
  assert.ok(Math.abs(b1440.w - 10.67) < 0.05 && Math.abs(b1440.h - 6.17) < 0.05, `1440 x 900 drawn ${b1440.w} x ${b1440.h} (12 x 7.5 less the 2 px gap)`);
  assert.ok(drawnGap(f.boards) >= 2 - 0.02, "2 px between boards even where the scaled gap is 0.67");
  assert.ok(Math.min(...f.boards.map((b) => b.y), ...f.labels.map((l) => l.y)) >= 12 - 0.01, "top inner edge");
});

test("hostile board.json: nothing to draw is null; bad numbers are skipped; never outside the frame", () => {
  for (const b of [null, undefined, 0, "x", [], {}, { boards: null }, { boards: [] }, { boards: "x" }, { boards: { a: null } }])
    assert.equal(fitLayout(/** @type {any} */ (b)), null, JSON.stringify(b));
  const bad = { x: NaN, y: 0, w: 100, h: 100 };
  const junk = {
    boards: {
      nan: bad,
      inf: { x: Infinity, y: 0, w: 1, h: 1 },
      neg: { x: 0, y: 0, w: -10, h: 100 },
      zero: { x: 0, y: 0, w: 0, h: 0 },
      huge: { x: 0, y: 0, w: 1e300, h: 1e300 },
      far: { x: 1e200, y: 0, w: 10, h: 10 },
      str: { x: "0", y: "0", w: "10", h: "10" },
      arr: [1, 2, 3],
      ok: { x: 0, y: 0, w: 1440, h: 900, title: 42 },
    },
    notes: { a: { kind: "title", x: 0, y: -200, text: 7 }, b: { kind: "title", x: NaN, y: 0, text: "x" }, c: { kind: "title", x: 0, y: -200, text: "Row".repeat(100000), maxW: -1 }, d: null },
  };
  const f = fitLayout(junk);
  assert.equal(f.total, 1);
  assert.equal(f.boards.length, 1);
  assert.equal(f.boards[0].title, "ok", "a title that is not a string falls back to the file name");
  assert.ok(f.boards.every(inside) && f.labels.every(inside));
  for (const r of [...f.boards, ...f.labels]) for (const k of ["x", "y", "w", "h"]) assert.ok(Number.isFinite(r[k]), `${k} finite`);
  // A __proto__ key from JSON is an own property like any other, never the prototype
  const proto = JSON.parse('{"boards":{"__proto__":{"x":0,"y":0,"w":100,"h":100},"a":{"x":200,"y":0,"w":100,"h":100}}}');
  assert.equal(fitLayout(proto).total, 2);
  // One tiny board and one far away: the scale is finite and positive
  const spread = fitLayout({ boards: { a: { x: -1e7, y: -1e7, w: 1, h: 1 }, b: { x: 1e7, y: 1e7, w: 1e6, h: 1e6 } } });
  assert.ok(spread.scale > 0 && Number.isFinite(spread.scale));
});

test("thousands of boards: at most MAX_DRAW are drawn, quickly, and the total still counts them", () => {
  const boards = {};
  for (let i = 0; i < 20000; i++) boards[`b${i}.html`] = { x: (i % 100) * 1520, y: Math.floor(i / 100) * 1000, w: 1440, h: 900 };
  const notes = {};
  for (let i = 0; i < 20000; i++) notes[`n${i}`] = { kind: "title", x: 0, y: i * 1000 - 200, text: "Row" };
  const t0 = performance.now();
  const f = fitLayout({ boards, notes });
  const ms = performance.now() - t0;
  assert.ok(ms < 1000, `${ms} ms`);
  assert.ok(f.boards.length <= MAX_DRAW);
  assert.ok(f.total >= MAX_DRAW && f.total <= 5000, "counted up to the scan cap");
  assert.ok(f.labels.length <= 100);
  assert.ok(f.boards.every(inside));
});

test("rows and gaps", () => {
  assert.equal(countRows([]), 0);
  assert.equal(countRows([{ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 5, w: 10, h: 10 }, { x: 0, y: 30, w: 10, h: 10 }]), 2);
  assert.equal(minGap([{ x: 0, y: 0, w: 10, h: 10 }]), Infinity);
  assert.equal(minGap([{ x: 0, y: 0, w: 10, h: 10 }, { x: 14, y: 0, w: 10, h: 10 }]), 4);
  // Touching boards (gap 0) are still drawn apart
  const f = fitLayout({ boards: { a: { x: 0, y: 0, w: 1440, h: 900 }, b: { x: 1440, y: 0, w: 1440, h: 900 } } });
  assert.ok(f.boards[1].x - (f.boards[0].x + f.boards[0].w) >= 2 - 0.02);
});

test("the dashboard's proto.js is the same file as server/cloud/proto.mjs", () => {
  const a = fs.readFileSync(path.join(ROOT, "server/cloud/proto.mjs"), "utf8");
  const b = fs.readFileSync(path.join(ROOT, "cloud/public/static/js/proto.js"), "utf8");
  assert.equal(b, a, "copy server/cloud/proto.mjs to cloud/public/static/js/proto.js");
});
