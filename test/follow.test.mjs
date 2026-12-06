// AI-generated with Claude Code, 2026-12-06
// Following a person (app/src/follow.ts): what each person shares (the centre of their clear area in canvas coordinates, zoom, the
// area's size), and how a follower with another window size fits the same region, eases towards it, and tells two views apart
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import ts from "typescript";

import { TOOL_ROOT } from "../server/args.mjs";

let f, tmp;
before(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "dc-follow-"));
  const src = await fs.readFile(path.join(TOOL_ROOT, "app/src/follow.ts"), "utf8");
  await fs.writeFile(path.join(tmp, "follow.mjs"), ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  f = await import(path.join(tmp, "follow.mjs"));
});
after(() => fs.rm(tmp, { recursive: true, force: true }));

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
/** The canvas region a view shows through an area (world coordinates) */
const region = (v, a) => ({ x0: (a.x - v.x) / v.zoom, y0: (a.y - v.y) / v.zoom, x1: (a.x + a.w - v.x) / v.zoom, y1: (a.y + a.h - v.y) / v.zoom });

test("share: the centre of the clear area in canvas coordinates, the zoom and the area's size", () => {
  const s = f.shareOf({ x: 100, y: 50, zoom: 2 }, { x: 264, y: 60, w: 800, h: 600 }, "p1");
  assert.deepEqual(s, { x: (264 + 400 - 100) / 2, y: (60 + 300 - 50) / 2, zoom: 2, w: 800, h: 600, page: "p1" });
});

test("fit: a follower in a smaller or larger window sees the same region, whole and centred", () => {
  const leader = { x: -300, y: -120, zoom: 0.8 };
  const la = { x: 0, y: 0, w: 1440, h: 900 };
  const s = f.shareOf(leader, la, null);
  const want = region(leader, la);
  for (const fa of [{ x: 0, y: 0, w: 1440, h: 900 }, { x: 12, y: 60, w: 700, h: 500 }, { x: 0, y: 0, w: 2560, h: 1300 }]) {
    const v = f.fitShared(s, fa, 0.04, 4);
    const got = region(v, fa);
    // Same centre; the region shown contains the leader's (one axis exactly, the other with room to spare)
    close((got.x0 + got.x1) / 2, (want.x0 + want.x1) / 2, 0.06);
    close((got.y0 + got.y1) / 2, (want.y0 + want.y1) / 2, 0.06);
    assert.ok(got.x0 <= want.x0 + 0.1 && got.x1 >= want.x1 - 0.1 && got.y0 <= want.y0 + 0.1 && got.y1 >= want.y1 - 0.1);
    assert.ok(Math.abs(got.x1 - got.x0 - (want.x1 - want.x0)) < 0.1 || Math.abs(got.y1 - got.y0 - (want.y1 - want.y0)) < 0.1, "one axis fits exactly");
  }
  // The same window: the same view
  const same = f.fitShared(s, la, 0.04, 4);
  close(same.zoom, 0.8, 1e-3);
  close(same.x, -300, 0.2);
  // The zoom limits hold
  assert.equal(f.fitShared({ ...s, zoom: 8 }, { x: 0, y: 0, w: 4000, h: 4000 }, 0.04, 4).zoom, 4);
});

test("between: starts and ends on the two views, the centre moves straight and the zoom evenly in scale", () => {
  const a = { x: 0, y: 0, zoom: 0.5 };
  const b = { x: -400, y: -200, zoom: 2 };
  const area = { x: 0, y: 0, w: 1000, h: 800 };
  assert.deepEqual(f.between(a, b, 0, area), a);
  const end = f.between(a, b, 1, area);
  close(end.x, b.x, 1e-9);
  close(end.zoom, b.zoom, 1e-9);
  close(f.between(a, b, 0.5, area).zoom, 1, 1e-9);
  assert.equal(f.easeOut(0), 0);
  assert.equal(f.easeOut(1), 1);
  assert.ok(f.easeOut(0.5) > 0.5);
});

test("same: small differences do not count, a page or size change does", () => {
  const s = { x: 1, y: 2, zoom: 0.5, w: 800, h: 600, page: null };
  assert.ok(f.sameShared(s, { ...s, x: 1.2 }));
  assert.ok(!f.sameShared(s, { ...s, x: 2 }));
  assert.ok(!f.sameShared(s, { ...s, page: "p1" }));
  assert.ok(!f.sameShared(s, { ...s, w: 801 }));
  assert.ok(!f.sameShared(s, null));
  assert.ok(f.sameShared(null, null));
});
