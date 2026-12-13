#!/usr/bin/env node
// Translation completeness: every locale on every surface has exactly English's keys, and every message function takes the same
// number of arguments. English is the source; a key missing from a locale is a gap, a key only in a locale is stale.
// Surfaces (see docs/dev/translations.md): the app (app/src/strings.ts), the Cloud pages (cloud/src/i18n.mjs) and the link page
// (app/live/shell/shell.js and cloud.js, where each table is one side of a `ko ? {…} : {…}`).
// Usage: node tools/i18n-check.mjs   (exit 1 when any surface has a gap; test/i18n-keys.test.mjs runs the same check)
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Every leaf of a table as path → arity (-1 for a plain value) */
function leaves(o, p = "", out = new Map()) {
  if (typeof o === "object" && o !== null) for (const [k, v] of Object.entries(o)) leaves(v, p ? `${p}.${k}` : k, out);
  else out.set(p, typeof o === "function" ? o.length : -1);
  return out;
}

/** app/src/strings.ts: transpiled to a temporary module, then its `languages` export */
async function appTables() {
  const src = await fs.readFile(path.join(ROOT, "app/src/strings.ts"), "utf8");
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "easel-i18n-"));
  try {
    await fs.writeFile(path.join(tmp, "strings.mjs"), js);
    const { languages } = await import(pathToFileURL(path.join(tmp, "strings.mjs")).href);
    return Object.fromEntries(Object.entries(languages).map(([lang, t]) => [lang, leaves(t)]));
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

/** cloud/src/i18n.mjs: its LANGS export (the module has no imports and touches no globals) */
async function cloudTables() {
  const { LANGS } = await import(pathToFileURL(path.join(ROOT, "cloud/src/i18n.mjs")).href);
  return Object.fromEntries(Object.entries(LANGS).map(([lang, t]) => [lang, leaves(t)]));
}

/** Keys of an object literal (one level; arrow functions and function expressions count their parameters) */
function literalKeys(node, sf) {
  const out = new Map();
  for (const p of node.properties) {
    const name = p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : p.name?.getText(sf);
    if (!name) continue;
    const init = ts.isPropertyAssignment(p) ? p.initializer : null;
    const fn = init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) ? init : ts.isMethodDeclaration(p) ? p : null;
    out.set(name, fn ? fn.parameters.length : -1);
  }
  return out;
}

/** The link page: `const <name> = ko ? {…ko…} : {…en…}` in a browser script, read from its syntax tree (it cannot be imported) */
async function shellTables(file, name) {
  const src = await fs.readFile(path.join(ROOT, file), "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  let found;
  const visit = (n) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name && n.initializer && ts.isConditionalExpression(n.initializer)) found = n.initializer;
    if (!found) ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!found || !ts.isObjectLiteralExpression(found.whenTrue) || !ts.isObjectLiteralExpression(found.whenFalse)) throw new Error(`${file}: no \`const ${name} = ko ? {…} : {…}\``);
  return { ko: literalKeys(found.whenTrue, sf), en: literalKeys(found.whenFalse, sf) };
}

/** Compare each locale with English: missing keys, extra keys, functions whose argument count differs */
export function compare(tables) {
  const en = tables.en;
  const out = {};
  for (const [lang, t] of Object.entries(tables)) {
    if (lang === "en") continue;
    out[lang] = {
      missing: [...en.keys()].filter((k) => !t.has(k)),
      extra: [...t.keys()].filter((k) => !en.has(k)),
      arity: [...en.keys()].filter((k) => t.has(k) && t.get(k) !== en.get(k)),
    };
  }
  return out;
}

export async function surfaces() {
  return [
    { name: "app", file: "app/src/strings.ts", tables: await appTables() },
    { name: "cloud", file: "cloud/src/i18n.mjs", tables: await cloudTables() },
    { name: "link page", file: "app/live/shell/shell.js", tables: await shellTables("app/live/shell/shell.js", "T") },
    { name: "link page (cloud)", file: "app/live/shell/cloud.js", tables: await shellTables("app/live/shell/cloud.js", "CT") },
  ];
}

export async function report() {
  const rows = [];
  for (const s of await surfaces()) {
    const n = s.tables.en.size;
    for (const [lang, r] of Object.entries(compare(s.tables)))
      rows.push({ surface: s.name, file: s.file, lang, keys: n, ...r, ok: !r.missing.length && !r.extra.length && !r.arity.length });
  }
  return rows;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const rows = await report();
  for (const r of rows) {
    console.log(`${r.ok ? "ok  " : "FAIL"} ${r.surface.padEnd(18)} ${r.lang}  ${r.keys} keys  (${r.file})`);
    for (const k of r.missing) console.log(`       missing in ${r.lang}: ${k}`);
    for (const k of r.extra) console.log(`       only in ${r.lang}: ${k}`);
    for (const k of r.arity) console.log(`       arguments differ: ${k}`);
  }
  process.exitCode = rows.every((r) => r.ok) ? 0 : 1;
}
