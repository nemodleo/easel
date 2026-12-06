// AI-generated with Claude Code, 2026-12-06
// Board names under a title note zoomed far out (app/src/labelYield.ts): a title held at its 12px minimum grows from its top-left
// corner and covers the names under it; those names give way. A title at its own size, and names it does not reach, are untouched
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import ts from "typescript";

import { TOOL_ROOT } from "../server/args.mjs";

let ly, tmp;
before(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "dc-ly-"));
  const src = await fs.readFile(path.join(TOOL_ROOT, "app/src/labelYield.ts"), "utf8");
  await fs.writeFile(path.join(tmp, "labelYield.mjs"), ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  ly = await import(path.join(tmp, "labelYield.mjs"));
});
after(() => tmp && fs.rm(tmp, { recursive: true, force: true }));

test("a title is scaled up only below 12px on screen", () => {
  assert.equal(ly.titleScale(72, 1), 1);
  assert.equal(ly.titleScale(72, 12 / 72), 1, "exactly 12px: its own size");
  assert.ok(Math.abs(ly.titleScale(72, 0.09) - 12 / (72 * 0.09)) < 1e-9);
});

test("the demo at 9%: the identity title covers Brand sheet; Site, first screen beside it keeps its name", () => {
  const z = 0.0882;
  const s = ly.titleScale(72, z);
  // "Intercut No.14 — identity" at (0, -260), about 700 × 79 at its own size (it reaches x ≈ 1320 scaled)
  const title = { x: 0, y: -260, w: 700 * s, h: 79 * s };
  // a 28px label, its title row 4px above the board; names in canvas coordinates
  const name = (x, w) => ({ x, y: -(4 + 17) / z, w: w / z, h: 17 / z });
  const names = [
    { file: "brand.html", box: name(0, 80) },
    { file: "site.html", box: name(1540, 110) },
  ];
  assert.deepEqual(ly.yieldedLabels([title], names), ["brand.html"]);
});

test("no title held at its minimum: no name gives way, whatever overlaps on the canvas itself", () => {
  assert.deepEqual(ly.yieldedLabels([], [{ file: "a.html", box: { x: 0, y: 0, w: 10, h: 10 } }]), []);
  // edges that only touch do not count
  assert.deepEqual(ly.yieldedLabels([{ x: 0, y: 0, w: 10, h: 10 }], [{ file: "a.html", box: { x: 10, y: 0, w: 10, h: 10 } }]), []);
});
