// AI-generated with Claude Code, 2026-12-02
// The keyboard shortcut list (app/src/keys.ts, shown from the project menu) is the canvas's key handler written out: every key the
// handler acts on is listed, and every listed key is one the handler acts on. The handled keys are read from the handler's source
// (keyRef.current in app/src/App.tsx): each `if (` condition's modifiers and key literals, and the TOOLS table's keys.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import ts from "typescript";

import { TOOL_ROOT } from "../server/args.mjs";

let keys, tmp, handled;
before(async () => {
  const src = await fs.readFile(path.join(TOOL_ROOT, "app/src/keys.ts"), "utf8");
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "dc-keys-"));
  await fs.writeFile(path.join(tmp, "keys.mjs"), js);
  keys = await import(path.join(tmp, "keys.mjs"));
  handled = handledCombos(await fs.readFile(path.join(TOOL_ROOT, "app/src/App.tsx"), "utf8"));
});
after(() => fs.rm(tmp, { recursive: true, force: true }));

/** The combos the canvas's key handler acts on, as keys.ts writes them ("cmd+shift+z", "alt+c", "f2", "v") */
function handledCombos(app) {
  const start = app.indexOf("keyRef.current = (e: KeyboardEvent) => {");
  const end = app.indexOf("\n  };\n", start);
  const body = app.slice(start, end);
  const out = new Set();
  const name = (k) => {
    const x = k.toLowerCase();
    if (x === "+") return "=";
    if (x === " ") return "space";
    if (/^key[a-z]$/.test(x)) return x.slice(3);
    if (/^digit\d$/.test(x)) return x.slice(5);
    if (x === "backslash" || x === "\\\\") return "\\";
    return x;
  };
  for (const line of body.split("\n")) {
    const m = line.match(/\bif \((.*?)\)\s*(\{|return|$)/);
    if (!m) continue;
    const cond = m[1];
    // Typing in a field, a press on a button, an IME: guards, not shortcuts
    if (/isTyping\(e\)\s*\|\||closest\("button/.test(cond)) continue;
    const lits = [...cond.matchAll(/(?:\bk|e\.key|e\.code)\s*===\s*"([^"]+)"/g)].map((x) => name(x[1]));
    if (/e\.key\.startsWith\("Arrow"\)/.test(cond)) lits.push("arrowup", "arrowdown", "arrowleft", "arrowright");
    if (!lits.length) continue;
    const mods = [];
    if (/(^|[^!])\bcmd &&|\(e\.metaKey \|\| e\.ctrlKey\)/.test(cond)) mods.push("cmd");
    if (/e\.ctrlKey && !e\.metaKey/.test(cond)) mods.push("ctrl");
    if (/(^|[^!])e\.altKey/.test(cond)) mods.push("alt");
    if (/(^|[^!])e\.shiftKey &&/.test(cond)) mods.push("shift");
    for (const k of lits) {
      out.add([...mods, k].join("+"));
      // One branch for both (⌘Z undoes, ⇧⌘Z redoes): the shift variant is handled too
      if (/e\.shiftKey \?/.test(line)) out.add([...mods, "shift", k].join("+"));
    }
  }
  // The drawing tools: TOOLS' keys, matched by the last line of the handler
  const tools = app.slice(app.indexOf("const TOOLS"), app.indexOf("];", app.indexOf("const TOOLS")));
  for (const m of tools.matchAll(/key: "([A-Z])"/g)) out.add(m[1].toLowerCase());
  return out;
}

test("every key the canvas acts on is in the shortcut list", () => {
  const listed = new Set(keys.SHORTCUTS.flatMap((s) => s.combos));
  const missing = [...handled].filter((c) => !listed.has(c));
  assert.deepEqual(missing, [], `handled but not listed: ${missing.join(", ")}`);
});

test("every listed key is one the canvas acts on", () => {
  const extra = keys.SHORTCUTS.flatMap((s) => s.combos).filter((c) => !handled.has(c));
  assert.deepEqual(extra, [], `listed but not handled: ${extra.join(", ")}`);
});

test("no key is listed twice; each row says it in the platform's signs", () => {
  const all = keys.SHORTCUTS.flatMap((s) => s.combos);
  assert.equal(new Set(all).size, all.length, "a combo on two rows");
  assert.equal(keys.keyLabel("cmd+shift+z", "⌘"), "⇧⌘Z");
  assert.equal(keys.keyLabel("alt+c", "⌘"), "⌥C");
  assert.equal(keys.keyLabel("cmd+\\", "Ctrl+"), "Ctrl+\\");
  assert.equal(keys.keyLabel("arrowup", "⌘"), "↑");
});
