#!/usr/bin/env node
// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Live share, what a guest waits for: a local relay and both guest hosts shaped like a real connection (--delay ms each way, --rate
// Mbit/s), the owner's canvas on a fixture (the demo's 12 boards, or N generated ones), and a fresh Chromium guest opening the link.
// Prints the time from opening the link to the name prompt, the first board visible and every board in view; the bytes the relay sent
// the guest for that first load; and, for an edit to one board in view, the time until the guest shows it and the bytes it cost.
// Usage: node tools/perf/live.mjs [--boards 12|N] [--delay 80] [--rate 5] [--runs 3] [--app <checkout>] [--json]
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import { startLocal } from "../../relay/node.mjs";
import { generate } from "./gen.mjs";

const TOOL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? Number(process.argv[i + 1]) : d;
};
const strArg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
// --app <checkout>: measure another build (its bin/server.mjs and dist/live) with this tool and relay, e.g. the commit before a change
const APP = path.resolve(strArg("app", TOOL));
const BOARDS = arg("boards", 12);
const DELAY = arg("delay", 80);
const RATE = arg("rate", 5);
const RUNS = arg("runs", 3);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () =>
  new Promise((r) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
const log = (...a) => process.env.PERF_DEBUG && process.stderr.write(a.join(" ") + "\n");
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

const dir = await fs.mkdtemp(path.join(os.tmpdir(), "easel-live-perf-"));
const design = path.join(dir, "design");
if (BOARDS === 12) await fs.cp(path.join(TOOL, "examples/demo"), design, { recursive: true });
else await generate(design, BOARDS);
const local = await startLocal({ port: await freePort(), shellPort: await freePort(), roomPort: await freePort(), delay: DELAY, rate: (RATE * 1e6) / 8, dist: path.join(APP, "dist/live") });
const port = await freePort();
const url = `http://localhost:${port}`;
const proc = spawn(process.execPath, [path.join(APP, "bin/server.mjs"), "--dir", design, "--port", String(port), "--no-open"], {
  stdio: process.env.PERF_DEBUG ? "inherit" : "ignore",
  env: { ...process.env, EASEL_HOME: path.join(dir, "home"), EASEL_RELAY: local.relayUrl },
});
for (let i = 0; i < 200; i++) {
  try {
    if ((await fetch(url + "/api/health")).ok) break;
  } catch {}
  await wait(100);
}
const start = await (await fetch(url + "/api/live/start", { method: "POST", headers: { Origin: url, "Content-Type": "application/json" }, body: JSON.stringify({ owner: "Perf" }) })).json();
if (start.status !== "on") throw new Error(`live share did not start: ${start.error}`);
const link = start.links.view;
log("owner on", link);
const browser = await chromium.launch();

/** In the board host frame: boards in the window, and how many of them have their page loaded */
const inView = () => {
  const out = { want: 0, done: 0, files: [] };
  for (const b of document.querySelectorAll(".board")) {
    const r = b.getBoundingClientRect();
    if (r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight || r.width < 4) continue;
    out.want++;
    const f = b.querySelector("iframe");
    let ok = false;
    try {
      const d = f?.contentDocument;
      ok = !!d && d.readyState === "complete" && d.body && d.body.childElementCount > 0 && !d.URL.startsWith("about:");
    } catch {}
    if (ok) {
      out.done++;
      out.files.push(decodeURIComponent(new URL(f.src).pathname.split("/screens/")[1] ?? ""));
    }
  }
  return out;
};

const runs = [];
for (let run = 0; run < RUNS; run++) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  const page = await ctx.newPage();
  const marks = {};
  const t0 = Date.now();
  const at = (k) => (marks[k] ??= Date.now() - t0);
  page.on("websocket", () => at("socket"));
  ctx.on("request", (r) => {
    const u = r.url();
    if (u.startsWith(local.roomOrigin) && new URL(u).pathname === "/") at("roomPage");
    if (u.endsWith("/guest.js")) at("guestJsStart");
    if (u.endsWith("/sw.js")) at("swScript");
  });
  ctx.on("requestfinished", (r) => r.url().endsWith("/guest.js") && at("guestJsDone"));
  const bytes0 = local.relay.stats.toGuests;
  const frames0 = local.relay.stats.framesToGuests;
  await page.goto(link);
  log("goto done");
  let room;
  while (!(room = page.frames().find((f) => f.url().startsWith(local.roomOrigin)))) await wait(10);
  // Polled from here, so the times are at most ~20 ms late
  for (let i = 0; i < 3000; i++) {
    const s = await room.evaluate(() => ({ prompt: !!document.querySelector(".live-modal input") })).catch(() => ({}));
    if (s.prompt) {
      at("prompt");
      break;
    }
    await wait(20);
  }
  log("prompt", marks.prompt);
  let first = null;
  let all = null;
  let seen = null;
  for (let i = 0; i < 6000 && !all; i++) {
    const v = await room.evaluate(inView).catch(() => null);
    if (v?.done > 0 && !first) first = Date.now() - t0;
    if (v && v.want > 0 && v.done >= v.want) {
      all = Date.now() - t0;
      seen = v;
    }
    await wait(20);
  }
  log("all", all);
  await wait(300);
  const firstBytes = local.relay.stats.toGuests - bytes0;
  const firstFrames = local.relay.stats.framesToGuests - frames0;
  // One edit to a board in view: time until the guest's frame shows it, and what it cost
  const file = seen.files[0];
  const p = path.join(design, "screens", file);
  const before = await fs.readFile(p, "utf8");
  const mark = `EDIT-${run}-${Date.now()}`;
  const b1 = local.relay.stats.toGuests;
  const f1 = local.relay.stats.framesToGuests;
  const te = Date.now();
  await fs.writeFile(p, before.replace(/<body([^>]*)>/i, `<body$1><p>${mark}</p>`));
  let edit = null;
  for (let i = 0; i < 1500 && !edit; i++) {
    const hit = await room
      .evaluate(([file, mark]) => {
        for (const f of document.querySelectorAll(".board iframe")) {
          if (!decodeURIComponent(f.src).includes(`/screens/${file}`)) continue;
          try {
            if (f.contentDocument?.body?.innerText.includes(mark)) return true;
          } catch {}
        }
        return false;
      }, [file, mark])
      .catch(() => false);
    if (hit) edit = Date.now() - te;
    else await wait(20);
  }
  await wait(1500); // late requests the reload made
  const editBytes = local.relay.stats.toGuests - b1;
  const editFrames = local.relay.stats.framesToGuests - f1;
  await fs.writeFile(p, before);
  await wait(800);
  runs.push({ ...marks, firstBoard: first, allInView: all, boardsInView: seen.want, firstBytes, firstFrames, edit, editBytes, editFrames });
  await ctx.close();
}
await browser.close();
proc.kill();
await local.close();
await fs.rm(dir, { recursive: true, force: true });

const keys = ["socket", "roomPage", "guestJsStart", "guestJsDone", "swScript", "prompt", "firstBoard", "allInView", "boardsInView", "firstBytes", "firstFrames", "edit", "editBytes", "editFrames"];
const summary = Object.fromEntries(keys.map((k) => [k, median(runs.map((r) => r[k] ?? NaN))]));
if (process.argv.includes("--json")) console.log(JSON.stringify({ boards: BOARDS, delay: DELAY, rate: RATE, runs, median: summary }, null, 1));
else {
  console.log(`live share, ${BOARDS} boards, ${DELAY} ms each way, ${RATE} Mbit/s, median of ${RUNS} fresh guests`);
  for (const k of keys) console.log(`  ${k.padEnd(14)} ${summary[k]}${/Bytes/.test(k) ? " B" : /Frames|InView$/.test(k) && k !== "allInView" ? "" : " ms"}`);
}
