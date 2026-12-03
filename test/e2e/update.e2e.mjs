// AI-generated with Claude Code, 2026-11-15 and 2026-12-03, reviewed by Hyun Park
// New-version notice and the one-click update. The server runs from a copy of Easel laid out like npx's cache
// (<tmp>/_npx/ab/node_modules/easel-canvas), a stand-in registry says what is latest, and a stand-in installer (EASEL_UPDATE_INSTALLER)
// does what npm would, in place, so no real npm runs: the dot and the row appear, one click shows progress and, after the server
// restarted on the same port, the confirmation; a failed install keeps the old server and offers the command; nothing during an AI run;
// nothing when up to date.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import { startEnv, TOOL, wait } from "./helpers.mjs";

let env, registry, tmp, root;
let latest = "9.9.0";
const installer = { mode: "ok" };
let current;

before(async () => {
  current = JSON.parse(await fs.readFile(path.join(TOOL, "package.json"), "utf8")).version;
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "easel-npx-e2e-"));
  root = path.join(tmp, "_npx/ab/node_modules/easel-canvas");
  await fs.mkdir(root, { recursive: true });
  for (const d of ["bin", "server", "dist", "examples"]) await fs.cp(path.join(TOOL, d), path.join(root, d), { recursive: true });
  await fs.copyFile(path.join(TOOL, "package.json"), path.join(root, "package.json"));
  await fs.symlink(path.join(TOOL, "node_modules"), path.join(root, "node_modules"));
  // The stand-in npm: `install easel-canvas@<v> --prefix <p> …` writes <v> into the copy's package.json, in place, as npm would; its
  // mode comes from a file the tests change (ok, eacces: fails for permission, nostart: installs a copy that cannot start)
  const fake = path.join(tmp, "installer.mjs");
  await fs.writeFile(
    fake,
    `import fs from "node:fs"; import path from "node:path";
const a = process.argv.slice(2); const mode = fs.readFileSync(${JSON.stringify(path.join(tmp, "mode"))}, "utf8");
fs.appendFileSync(${JSON.stringify(path.join(tmp, "calls"))}, JSON.stringify(a) + "\\n");
if (mode === "eacces") { console.error("npm ERR! code EACCES\\nnpm ERR! permission denied, rename '" + a[3] + "/node_modules/easel-canvas'"); process.exit(243); }
const dir = path.join(a[a.indexOf("--prefix") + 1], "node_modules/easel-canvas");
const p = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")); p.version = a[1].split("@")[1];
fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(p, null, 2));
if (mode === "nostart") { fs.copyFileSync(path.join(dir, "bin/server.mjs"), path.join(dir, "bin/server.mjs.ok")); fs.writeFileSync(path.join(dir, "bin/server.mjs"), "process.exit(3);\\n"); }`,
  );
  await fs.writeFile(path.join(tmp, "mode"), "ok");
  registry = http.createServer((req, res) => (res.setHeader("content-type", "application/json"), res.end(JSON.stringify({ version: latest }))));
  await new Promise((r) => registry.listen(0, "127.0.0.1", r));
  env = await startEnv({
    root,
    env: {
      EASEL_UPDATE_URL: `http://127.0.0.1:${registry.address().port}/easel-canvas/latest`,
      EASEL_UPDATE_INSTALLER: JSON.stringify([process.execPath, fake]),
      DESIGN_CANVAS_AGENT_CMD: JSON.stringify({ claude: ["node", path.join(TOOL, "test/e2e/fake-agent.mjs")] }),
    },
  });
});
after(async () => {
  await env?.close();
  registry?.close();
  await fs.rm(tmp, { recursive: true, force: true });
});

const setMode = (m) => fs.writeFile(path.join(tmp, "mode"), m);
const health = () => fetch(env.url + "/api/health").then((r) => r.json());
/** Opens the project menu and returns its first row */
async function firstRow(page) {
  await page.locator(".oc-head .oc-project").click();
  const menu = page.locator(".menu.project-menu");
  await menu.waitFor();
  return menu.getByRole("menuitem").first();
}

test("a newer version: a dot by the project's name that moves nothing, a row on top of the project menu, no toast; the terminal says it", async () => {
  const { page, url } = env;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.waitForSelector(".board");
  const dot = page.locator(".oc-head .oc-project .oc-news");
  await dot.waitFor();
  assert.equal(await dot.getAttribute("aria-label"), "Easel 9.9.0 is out");
  assert.equal(await dot.evaluate((e) => getComputedStyle(e).position), "absolute", "laid over the name: the card's other controls stay put");
  const ink = await dot.evaluate((e) => getComputedStyle(e).backgroundColor);
  const accent = await page.evaluate(() => { const i = document.createElement("i"); i.style.color = "var(--accent)"; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; });
  assert.notEqual(ink, accent, "never the orange");
  assert.equal(await page.locator(".toast").count(), 0, "no toast at launch");
  const row = await firstRow(page);
  assert.match(await row.innerText(), new RegExp(`^Update to 9\\.9\\.0\\s+${current.replace(/\./g, "\\.")} → 9\\.9\\.0$`));
  assert.equal(await row.isDisabled(), false);
  await page.keyboard.press("Escape");
  assert.match(env.log(), /Easel 9\.9\.0 is out \(you have [\d.]+\)\. Update from the project menu, or run npx easel-canvas@latest\./);
  assert.deepEqual(env.errors, []);
});

test("at 480 the mark sits on the page's name, and the project's row in its menu carries it", async () => {
  const { page, url } = env;
  await page.setViewportSize({ width: 480, height: 900 });
  await page.goto(url);
  await page.waitForSelector(".board");
  await wait(800);
  if (await page.locator(".oc-head .oc-project").count()) return; // the project's name stayed in the card at this width
  await page.locator(".oc-head .oc-page .oc-news").waitFor();
  await page.locator(".oc-head .oc-page").click();
  await page.locator(".menu").getByRole("menuitem", { name: /project menu$/ }).locator(".menu-dot").waitFor();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("an AI run is going: the row waits and says why", async () => {
  const { page, url } = env;
  await page.goto(url);
  await page.waitForSelector(".board");
  const { id } = (await env.api("POST", "/api/chat", { agent: "claude", text: "go slow" })).body;
  for (let i = 0; i < 50 && !(await env.api("GET", "/api/update")).body.busy; i++) await wait(100);
  const row = await firstRow(page);
  assert.match(await row.innerText(), /Update to 9\.9\.0\s+Waits for the AI run to finish/);
  assert.equal(await row.isDisabled(), true);
  await page.keyboard.press("Escape");
  // The server says the same to a page that asks anyway
  const r = await page.evaluate(() => fetch("/api/update", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(async (x) => ({ status: x.status, why: (await x.json()).why })));
  assert.deepEqual(r, { status: 409, why: "busy" });
  await env.api("POST", "/api/chat/cancel", { id });
  for (let i = 0; i < 100 && (await env.api("GET", "/api/update")).body.busy; i++) await wait(200);
  assert.equal((await env.api("GET", "/api/update")).body.busy, false, "the run ended");
});

test("only the page itself can ask for the update: no Origin, another origin, or a form post are refused", async () => {
  const post = (headers, body = "{}") => fetch(env.url + "/api/update", { method: "POST", headers, body }).then((r) => r.status);
  assert.equal(await post({ "Content-Type": "application/json" }), 403, "no Origin (a script on this machine)");
  assert.equal(await post({ "Content-Type": "application/json", Origin: "https://evil.example" }), 403);
  assert.equal(await post({ "Content-Type": "text/plain", Origin: env.url }), 403, "a simple cross-site form body");
});

test("a failed install: the old server keeps running and the row offers the command with the reason", async () => {
  const { page, url } = env;
  await setMode("eacces");
  await page.goto(url);
  await page.waitForSelector(".board");
  const before = (await health()).pid;
  await (await firstRow(page)).click();
  const t = page.locator(".toast", { hasText: "Could not update to 9.9.0" });
  await t.waitFor({ timeout: 15000 });
  assert.match(await t.innerText(), /No permission to install there without admin rights/);
  assert.equal(await t.locator(".toast-action").innerText(), "Copy command");
  assert.equal((await health()).pid, before, "the same server");
  const row = await firstRow(page);
  assert.match(await row.innerText(), /^Copy the update command\s+No permission to install there without admin rights$/);
  await page.keyboard.press("Escape");
});

test("a new copy that does not start: the old one listens again on the same port and says so", async () => {
  const { page, url } = env;
  await setMode("nostart");
  await page.goto(url);
  await page.waitForSelector(".board");
  await firstRow(page);
  await page.locator(".menu.project-menu").getByRole("menuitem", { name: "Try updating again" }).click();
  const t = page.locator(".toast", { hasText: "Could not update to 9.9.0" });
  await t.waitFor({ timeout: 60000 });
  assert.match(await t.innerText(), /The new version did not start; this one keeps running/);
  assert.equal((await env.api("GET", "/api/health")).status, 200, "a canvas on the port");
  // Put the copy back as it was (the stand-in installed a broken one at 9.9.0)
  await fs.rename(path.join(root, "bin/server.mjs.ok"), path.join(root, "bin/server.mjs"));
  const p = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
  await fs.writeFile(path.join(root, "package.json"), JSON.stringify({ ...p, version: current }, null, 2));
});

test("one click: Updating… then, after the restart on the same port, the same link and Updated to 9.9.0 once; then up to date", async () => {
  const { page, url } = env;
  await setMode("ok");
  await page.goto(url + "/#page-main");
  await page.waitForSelector(".board");
  const hash = await page.evaluate(() => location.hash);
  const before = (await health()).pid;
  await firstRow(page);
  await page.locator(".menu.project-menu").getByRole("menuitem", { name: "Try updating again" }).click();
  await page.locator(".toast", { hasText: "Updating to 9.9.0…" }).waitFor();
  const done = page.locator(".toast", { hasText: "Updated to 9.9.0" });
  await done.waitFor({ timeout: 60000 });
  const h = await health();
  assert.notEqual(h.pid, before, "a new server…");
  assert.equal(new URL(page.url()).port, String(env.port), "…on the same port");
  assert.equal(await page.evaluate(() => location.hash), hash, "the same link");
  assert.equal((await env.api("GET", "/api/update")).body.current, "9.9.0");
  const calls = (await fs.readFile(path.join(tmp, "calls"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(calls.at(-1).slice(0, 4), ["install", "easel-canvas@9.9.0", "--prefix", await fs.realpath(path.join(tmp, "_npx/ab"))]);
  // Up to date: no dot, no row, and the confirmation only once
  assert.equal(await page.locator(".oc-head .oc-news").count(), 0);
  await page.reload();
  await page.waitForSelector(".board");
  await wait(1200);
  assert.equal(await done.count(), 0, "said once");
  const row = await firstRow(page);
  assert.doesNotMatch(await row.innerText(), /Update/);
  await page.keyboard.press("Escape");
  assert.deepEqual(env.errors, []);
});
