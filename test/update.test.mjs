// AI-generated with Claude Code, 2026-11-15, reviewed by Hyun Park
// New-version notice: version order, the command per install, when the registry is asked, and that it stays silent
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { classifyInstallFailure, install, installArgs, npmCommand, versionOnDisk, waitForNew } from "../server/selfupdate.mjs";
import { CACHE_MS, checkUpdate, createUpdater, EVERY_MS, installKind, isNewer, selfUpdatable, updateCommand, validVersion } from "../server/update.mjs";

test("isNewer: x.y.z order, pre-releases never offered", () => {
  assert.equal(isNewer("0.3.0", "0.2.0"), true);
  assert.equal(isNewer("0.10.0", "0.9.9"), true);
  assert.equal(isNewer("1.0.0", "0.99.0"), true);
  assert.equal(isNewer("0.2.0", "0.2.0"), false);
  assert.equal(isNewer("0.1.1", "0.2.0"), false);
  assert.equal(isNewer("0.3.0-beta.1", "0.2.0"), false);
  assert.equal(isNewer("0.2.0", "0.2.0-beta.1"), true);
});

test("updateCommand: npx cache, a project's node_modules, a global install", () => {
  assert.equal(updateCommand("/Users/a/.npm/_npx/1f2e3d/node_modules/easel-canvas"), "npx easel-canvas@latest");
  assert.equal(updateCommand("/Users/a/code/app/node_modules/easel-canvas"), "npm i -D easel-canvas@latest");
  assert.equal(updateCommand("/opt/homebrew/lib/node_modules/easel-canvas"), "npm i -g easel-canvas@latest");
  assert.equal(updateCommand("C:\\Users\\a\\AppData\\Roaming\\npm\\node_modules\\easel-canvas".split("\\").join(path.sep)), "npm i -g easel-canvas@latest");
  assert.equal(updateCommand("/Users/a/somewhere/easel"), "npx easel-canvas@latest");
});

test("installKind: npx's cache and a global install can update themselves; a project's node_modules and a checkout cannot", async () => {
  assert.deepEqual(installKind("/Users/a/.npm/_npx/1f2e3d/node_modules/easel-canvas"), { kind: "npx", prefix: "/Users/a/.npm/_npx/1f2e3d" });
  assert.deepEqual(installKind("/opt/homebrew/lib/node_modules/easel-canvas"), { kind: "global", prefix: "/opt/homebrew" });
  assert.deepEqual(installKind("/Users/a/code/app/node_modules/easel-canvas"), { kind: "project", prefix: null });
  assert.equal(installKind("/Users/a/somewhere/easel").kind, "other");
  const src = await fs.mkdtemp(path.join(os.tmpdir(), "easel-src-"));
  await fs.mkdir(path.join(src, "app"));
  assert.equal(installKind(src).kind, "source");
  assert.equal(updateCommand(src), "git pull");
  assert.deepEqual(selfUpdatable("/Users/a/.npm/_npx/1f2e3d/node_modules/easel-canvas"), { self: true });
  assert.deepEqual(selfUpdatable("/Users/a/code/app/node_modules/easel-canvas"), { self: false, why: "project" });
  assert.deepEqual(selfUpdatable(src), { self: false, why: "source" });
  // A global prefix this user cannot write to: the command, with the reason (no sudo)
  assert.deepEqual(selfUpdatable("/nonexistent-root-owned/lib/node_modules/easel-canvas"), { self: false, why: "permission" });
});

test("validVersion and installArgs: only x.y.z reaches npm, as one argument of an array", () => {
  for (const v of ["0.4.0", "10.20.300"]) assert.equal(validVersion(v), true);
  for (const v of ["0.4", "0.4.0-beta.1", "latest", "0.4.0; rm -rf ~", "$(id)", "^0.4.0", "0.4.0 --prefix /", "https://x/y.tgz", null, 4]) assert.equal(validVersion(v), false, String(v));
  assert.deepEqual(installArgs("npx", "/u/.npm/_npx/ab", "0.4.0"), ["install", "easel-canvas@0.4.0", "--prefix", "/u/.npm/_npx/ab", "--no-audit", "--no-fund", "--loglevel=error"]);
  assert.deepEqual(installArgs("global", "/opt/homebrew", "0.4.0").slice(0, 5), ["install", "-g", "easel-canvas@0.4.0", "--prefix", "/opt/homebrew"]);
  assert.throws(() => installArgs("npx", "/u/.npm/_npx/ab", "0.4.0 && echo"), /Not a release version/);
  assert.throws(() => installArgs("project", "/u/app", "0.4.0"), /cannot update itself/);
  assert.throws(() => installArgs("npx", "relative/dir", "0.4.0"), /No install folder/);
});

test("npmCommand: node + npm-cli.js beside node without a shell; plain npm only where it is not a .cmd", () => {
  const has = (want) => (p) => p.split(path.sep).join("/").endsWith(want);
  assert.deepEqual(npmCommand({ execPath: "/opt/node/bin/node", exists: has("lib/node_modules/npm/bin/npm-cli.js"), platform: "darwin" }), ["/opt/node/bin/node", path.join("/opt/node/bin", "../lib/node_modules/npm/bin/npm-cli.js")]);
  assert.deepEqual(npmCommand({ execPath: "/x/node", exists: () => false, platform: "linux" }), ["npm"]);
  assert.equal(npmCommand({ execPath: "C:/n/node.exe", exists: () => false, platform: "win32" }), null);
});

test("classifyInstallFailure: permission, network, no npm, anything else", () => {
  assert.equal(classifyInstallFailure("npm ERR! code EACCES\nnpm ERR! permission denied, mkdir '/usr/local/lib/node_modules/easel-canvas'"), "permission");
  assert.equal(classifyInstallFailure("npm ERR! code ENOTFOUND request to https://registry.npmjs.org failed"), "network");
  assert.equal(classifyInstallFailure("", "ENOENT"), "nonpm");
  assert.equal(classifyInstallFailure("npm ERR! code E404"), "failed");
});

/** An npx-style copy in a temp dir: <tmp>/_npx/ab/node_modules/easel-canvas with a package.json at `version` */
async function npxCopy(version) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "easel-npx-"));
  const root = path.join(tmp, "_npx/ab/node_modules/easel-canvas");
  await fs.mkdir(path.join(root, "bin"), { recursive: true });
  await fs.writeFile(path.join(root, "package.json"), JSON.stringify({ name: "easel-canvas", version }));
  await fs.writeFile(path.join(root, "bin/server.mjs"), "");
  return { tmp, root };
}
/** A stand-in installer: a node script that writes the version it was asked for (or fails, or writes another) */
async function fakeInstaller(tmp, body) {
  const f = path.join(tmp, "installer.mjs");
  await fs.writeFile(f, body);
  return { EASEL_UPDATE_INSTALLER: JSON.stringify([process.execPath, f]) };
}

test("install: npm's arguments reach the installer as an array; the version on disk is checked before it counts", async () => {
  const { tmp, root } = await npxCopy("0.3.0");
  const seen = path.join(tmp, "args.json");
  const env = await fakeInstaller(tmp, `import fs from "node:fs"; const a = process.argv.slice(2); fs.writeFileSync(${JSON.stringify(seen)}, JSON.stringify(a));
const v = a[1].split("@")[1]; fs.writeFileSync(a[3] + "/node_modules/easel-canvas/package.json", JSON.stringify({ name: "easel-canvas", version: v }));`);
  assert.deepEqual(await install({ version: "0.4.0", root, env }), { ok: true, root });
  assert.deepEqual(JSON.parse(await fs.readFile(seen, "utf8")).slice(0, 4), ["install", "easel-canvas@0.4.0", "--prefix", path.join(tmp, "_npx/ab")]);
  assert.equal(versionOnDisk(root), "0.4.0");
});

test("install: fallbacks say why, and nothing is handed over", async () => {
  const { tmp, root } = await npxCopy("0.3.0");
  let env = await fakeInstaller(tmp, `console.error("npm ERR! code EACCES permission denied"); process.exit(1);`);
  assert.deepEqual((({ ok, why }) => ({ ok, why }))(await install({ version: "0.4.0", root, env })), { ok: false, why: "permission" });
  env = await fakeInstaller(tmp, `console.error("npm ERR! code ENOTFOUND"); process.exit(1);`);
  assert.equal((await install({ version: "0.4.0", root, env })).why, "network");
  env = await fakeInstaller(tmp, `/* says it worked, wrote nothing */`);
  const r = await install({ version: "0.4.0", root, env });
  assert.equal(r.ok, false);
  assert.match(r.detail, /holds 0\.3\.0, not 0\.4\.0/);
  assert.equal((await install({ version: "0.4.0; echo hi", root, env })).ok, false, "never an odd version");
  assert.equal((await install({ version: "0.4.0", root: "/Users/a/code/app/node_modules/easel-canvas", env })).ok, false, "a project's copy is not replaced");
  env = await fakeInstaller(tmp, `setTimeout(() => {}, 60000);`);
  assert.equal((await install({ version: "0.4.0", root, env, timeout: 300 })).why, "network", "a hung npm times out");
});

test("waitForNew: true once another pid answers; false when the new process died or the time is up", async () => {
  const at = (pid) => async () => ({ ok: true, json: async () => ({ pid }) });
  assert.equal(await waitForNew({ port: 1, pid: 10, fetchImpl: at(11), ms: 2000 }), true);
  assert.equal(await waitForNew({ port: 1, pid: 10, fetchImpl: at(10), ms: 600 }), false, "still the old one");
  assert.equal(await waitForNew({ port: 1, pid: 10, fetchImpl: at(11), alive: () => false }), false);
});

async function setup() {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "easel-update-"));
  const root = path.join(home, ".npm/_npx/abc/node_modules/easel-canvas"); // an npx install: no app/ sources
  await fs.mkdir(root, { recursive: true });
  let calls = 0;
  const reply = { status: 200, body: { version: "0.3.0" } };
  const fetchImpl = async () => (calls++, { ok: reply.status === 200, json: async () => reply.body });
  return { home, root, fetchImpl, reply, calls: () => calls };
}

test("checkUpdate: a newer version with its command and how it updates, the answer kept an hour", async () => {
  const s = await setup();
  const opts = { current: "0.2.0", env: {}, root: s.root, home: s.home, fetchImpl: s.fetchImpl };
  assert.deepEqual(await checkUpdate({ ...opts, now: 1000 }), { current: "0.2.0", latest: "0.3.0", command: "npx easel-canvas@latest", kind: "npx", self: true });
  assert.equal(s.calls(), 1);
  await checkUpdate({ ...opts, now: 1000 + 59 * 60 * 1000 });
  assert.equal(s.calls(), 1, "59 minutes later the kept answer is used");
  await checkUpdate({ ...opts, now: 1000 + 61 * 60 * 1000 });
  assert.equal(s.calls(), 2, "after an hour it asks again");
  await checkUpdate({ ...opts, now: 500 });
  assert.equal(s.calls(), 3, "a clock set back does not keep an answer from the future");
  assert.equal(CACHE_MS, 60 * 60 * 1000);
  assert.equal(await checkUpdate({ ...opts, current: "0.3.0", now: 1000 }), null, "up to date: nothing");
});

test("checkUpdate: silent when it cannot or should not ask", async () => {
  const s = await setup();
  const opts = { current: "0.2.0", root: s.root, home: s.home, now: 1000 };
  assert.equal(await checkUpdate({ ...opts, env: { EASEL_NO_UPDATE_CHECK: "1" }, fetchImpl: s.fetchImpl }), null);
  assert.equal(await checkUpdate({ ...opts, env: { CI: "true" }, fetchImpl: s.fetchImpl }), null);
  const src = path.join(s.home, "checkout");
  await fs.mkdir(path.join(src, "app"), { recursive: true });
  assert.equal(await checkUpdate({ ...opts, env: {}, root: src, fetchImpl: s.fetchImpl }), null, "a source checkout updates with git");
  assert.equal(s.calls(), 0, "none of these asked the registry");
  assert.equal(await checkUpdate({ ...opts, env: {}, fetchImpl: async () => { throw new Error("offline"); } }), null);
  s.reply.status = 500;
  assert.equal(await checkUpdate({ ...opts, env: {}, fetchImpl: s.fetchImpl }), null);
  s.reply.status = 200;
  s.reply.body = { nope: true };
  assert.equal(await checkUpdate({ ...opts, env: {}, fetchImpl: s.fetchImpl }), null, "an odd answer is ignored");
  s.reply.body = { version: "9.9.9; rm -rf ~" };
  assert.equal(await checkUpdate({ ...opts, env: {}, fetchImpl: s.fetchImpl }), null, "a version that is not x.y.z is never offered");
});

test("createUpdater: a page load asks only when the answer is older than an hour; the timer every few hours; the terminal once per version", async () => {
  const s = await setup();
  let t = 1000;
  const news = [];
  const u = createUpdater({ current: "0.2.0", env: {}, root: s.root, home: s.home, fetchImpl: s.fetchImpl, now: () => t, onNews: (x) => news.push(x.latest), every: 50 });
  try {
    await Promise.all([u.get(), u.get()]);
    assert.equal(s.calls(), 1, "two loads at once: one question");
    t += 30 * 60 * 1000;
    await u.get();
    assert.equal(s.calls(), 1);
    t += 31 * 60 * 1000;
    await fs.rm(path.join(s.home, "update.json"));
    await u.get();
    assert.equal(s.calls(), 2, "past the hour a load asks again");
    t += 2 * 60 * 60 * 1000;
    await fs.rm(path.join(s.home, "update.json"));
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(s.calls() >= 3, "the timer asked on its own");
    assert.deepEqual(news, ["0.3.0"], "said once");
    assert.equal(EVERY_MS, 3 * 60 * 60 * 1000);
  } finally {
    u.close();
  }
});
