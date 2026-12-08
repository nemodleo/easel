// AI-generated with Claude Code, 2026-12-08
// Translation completeness on every surface (tools/i18n-check.mjs, docs/dev/translations.md): each locale has exactly English's keys,
// and each message function takes as many arguments as the English one. A new string added in English only fails here.
import assert from "node:assert/strict";
import { test } from "node:test";

import { report } from "../tools/i18n-check.mjs";

const rows = await report();

test("every surface has at least one locale besides English", () => {
  for (const s of ["app", "cloud", "link page", "link page (cloud)"]) assert.ok(rows.some((r) => r.surface === s), s);
});

for (const r of rows)
  test(`${r.surface} (${r.file}): ${r.lang} has English's ${r.keys} keys`, () => {
    assert.deepEqual(r.missing, [], `missing in ${r.lang}`);
    assert.deepEqual(r.extra, [], `only in ${r.lang}`);
    assert.deepEqual(r.arity, [], "argument counts differ");
  });
