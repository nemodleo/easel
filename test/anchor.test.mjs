// AI-generated with Claude Code, 2026-12-02
// Where things at an element go (app/src/anchor.ts place()): above with the gap, below when there is no room above, pinned to the top of
// the bounds when neither fits, centred on the element and kept inside the bounds
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import ts from "typescript";

import { TOOL_ROOT } from "../server/args.mjs";

let an, tmp;
before(async () => {
  const src = await fs.readFile(path.join(TOOL_ROOT, "app/src/anchor.ts"), "utf8");
  // The hooks are not under test: React's imports become stubs
  const js = ts
    .transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } })
    .outputText.replace(/import \{[^}]*\} from "react";/, "const useEffect = () => {}, useLayoutEffect = () => {}, useRef = (v) => ({ current: v });");
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "dc-anchor-"));
  await fs.writeFile(path.join(tmp, "anchor.mjs"), js);
  an = await import(path.join(tmp, "anchor.mjs"));
});
after(() => fs.rm(tmp, { recursive: true, force: true }));

const B = { left: 12, top: 56, right: 1428, bottom: 840 };
const SIZE = { w: 400, h: 36 };

test("above the element with the gap, centred on it", () => {
  assert.deepEqual(an.place({ x: 500, y: 300, w: 100, h: 40 }, SIZE, B, 8), { x: 350, y: 256, below: false });
  assert.deepEqual(an.place({ x: 500, y: 300, w: 100, h: 40 }, SIZE, B, an.ELEMENT_GAP), { x: 350, y: 236, below: false });
});

test("below when there is no room above; pinned under the top cards when neither fits", () => {
  assert.deepEqual(an.place({ x: 500, y: 70, w: 100, h: 40 }, SIZE, B, an.ELEMENT_GAP), { x: 350, y: 122, below: true });
  assert.deepEqual(an.place({ x: 500, y: 60, w: 100, h: 790 }, SIZE, B, 8), { x: 350, y: 56, below: false });
});

test("kept inside the bounds sideways and at the foot", () => {
  assert.equal(an.place({ x: -200, y: 300, w: 100, h: 40 }, SIZE, B).x, 12, "an element off the left edge");
  assert.equal(an.place({ x: 1400, y: 300, w: 100, h: 40 }, SIZE, B).x, 1428 - 400, "near the right (an open column's edge)");
  assert.equal(an.place({ x: 500, y: 1200, w: 100, h: 40 }, SIZE, B).y, 840 - 36, "an element below the window: just over the dock");
});

test("below first (a request's marker under its element, the toolbar keeping the place above); above when there is no room below", () => {
  assert.deepEqual(an.place({ x: 500, y: 300, w: 100, h: 40 }, SIZE, B, { above: 28, below: 12, first: "below" }), { x: 350, y: 352, below: true });
  assert.deepEqual(an.place({ x: 500, y: 300, w: 100, h: 40 }, SIZE, B, { above: 8, below: 8, first: "below" }), { x: 350, y: 348, below: true });
  assert.deepEqual(an.place({ x: 500, y: 780, w: 100, h: 40 }, SIZE, B, { above: 8, below: 8, first: "below" }), { x: 350, y: 736, below: false });
});
