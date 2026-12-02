// AI-generated with Claude Code, 2026-11-30, reviewed by Hyun Park
// The icon set: app/src/iconPaths.ts is what tools/icons/set.mjs draws (run `npm run icons` after changing the set), every icon is
// one of the parts' grammar (18 grid, nothing outside the box), and every icon the app names exists.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import { ICONS } from "../tools/icons/set.mjs";

const generated = readFileSync(new URL("../app/src/iconPaths.ts", import.meta.url), "utf8");

test("iconPaths.ts is generated from tools/icons/set.mjs and up to date", () => {
  for (const [k, v] of Object.entries(ICONS)) {
    const o = { d: v.d };
    if (v.dash) o.cells = v.dash;
    if (v.fill) o.fill = v.fill;
    assert.ok(generated.includes(`  ${k}: ${JSON.stringify(o)},`), `${k} is stale: run npm run icons`);
  }
  assert.equal((generated.match(/^ {2}[A-Za-z]+: \{/gm) || []).length, Object.keys(ICONS).length);
});

test("every coordinate sits on the 18 grid box", () => {
  for (const [k, v] of Object.entries(ICONS)) {
    // absolute moves and line ends only (relative arcs and curves are checked by eye on the design board)
    for (const m of `${v.d}${v.dash ?? ""}${v.fill ?? ""}`.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) {
      const [x, y] = [Number(m[1]), Number(m[2])];
      assert.ok(x >= 1.5 && x <= 16.5 && y >= 1.5 && y <= 16.5, `${k}: ${m[0]} is outside the 2..16 live area`);
    }
  }
});

test("every icon name used by the app exists in the set", () => {
  const dir = new URL("../app/src/", import.meta.url);
  const src = readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && f !== "iconPaths.ts").map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
  const used = new Set([...src.matchAll(/<Icon name="([A-Za-z]+)"/g)].map((m) => m[1]));
  for (const n of used) assert.ok(n in ICONS, `<Icon name="${n}"> is not in the set`);
});
