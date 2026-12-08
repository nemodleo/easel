#!/usr/bin/env node
// AI-generated with Claude Code, 2026-10-09, reviewed by Hyun Park
// Usage: easel-canvas [--dir <design folder>] [--port 4317] [--open] [--demo] [--init] | easel-canvas up|status [--json] | easel-canvas connect [--agents …] [--dry-run]
//        | easel-canvas export [--out <dir>] [--page …] [--boards a.html,b.html] [--single-file] [--pdf] [--png]
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { parseArgs, TOOL_ROOT } from "../server/args.mjs";

const args = parseArgs();
const pkg = JSON.parse(readFileSync(path.join(TOOL_ROOT, "package.json"), "utf8"));

if (args.version) {
  console.log(pkg.version);
  process.exit(0);
}
if (args.help) {
  console.log(`Easel ${pkg.version} — an HTML design canvas for AI agents

Usage
  npx easel-canvas@latest                 open ./docs/design (or the current folder if it has screens/)
  npx easel-canvas@latest --demo          copy the demo project to ./easel-demo and open it
  npx easel-canvas@latest --init          create ./docs/design with a starter screen, then open it
  npx easel-canvas@latest --dir <folder>  open a specific design folder
  npx easel-canvas@latest up              start the canvas in the background unless one runs for this project; print its URL
  npx easel-canvas status                 print the URL of the canvas running for this project (exit 1 when there is none)
  npx easel-canvas connect                add the Easel MCP server to your agents' configs (run in the project)
  npx easel-canvas export                 write a view-only copy of the canvas to ./easel-export (no canvas needed)

Options
  --port <n>   port to listen on (default 4317; when it is busy and --port is not given, the next free one)
  --open       open the canvas in your browser (--demo and --init do this; --no-open to skip)
  --relay <url>  live-share relay (default wss://easel.d-t-it.com/live/ws, or EASEL_RELAY; see README "Live share")
  --cloud <url>  Easel Cloud (default https://cloud.easel.d-t-it.com, or EASEL_CLOUD; see README "Easel Cloud")
  -h, --help   show this help
  -v, --version

up, status
  --json           one JSON object: running, url, port, pid, dir (up adds started, and log for a new canvas)
  up opens the browser when it starts a canvas (--no-open to skip) and takes --dir, --port and --init as above.

connect
  --agents <list>  claude,cursor,gemini,codex (default: Claude Code, plus the others found on this machine)
  --dry-run        print what would be written, write nothing
  Writes .mcp.json, .cursor/mcp.json, .gemini/settings.json in the project and [mcp_servers.easel] in ~/.codex/config.toml.

export
  --out <dir>        folder to write to (default <project>/easel-export; replaces the previous export there)
  --page <name|id>   only this page
  --boards a,b       only these boards (file names under screens/)
  --single-file      one self-contained .html instead of a web folder
  --pdf, --png       one PDF page / one 2x PNG per board (needs Playwright's Chromium)
  The web folder is static: host it on Vercel, GitHub Pages or a PR preview, or open index.html.

A design folder holds screens/*.html (one board per file). Easel keeps board.json and
comments.json next to them. The MCP server (npx -y -p easel-canvas easel-mcp) finds the canvas
running for the folder your agent works in; pass --port <n> to it to pick one by hand.
Docs: ${pkg.homepage}`);
  process.exit(0);
}

if (args.command === "connect") {
  const { connect } = await import("../server/connect.mjs");
  const { rootOf } = await import("../server/fsutil.mjs");
  try {
    const lines = await connect({ project: args.dirGiven ? rootOf(args.dir) : process.cwd(), agents: args.agents, dryRun: args.dryRun });
    console.log(lines.join("\n"));
    if (!args.dryRun) console.log("\nStart the canvas with npx easel-canvas@latest, then restart your agent so it loads the MCP server.");
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  process.exit(0);
}

if (args.command === "up" || args.command === "status") {
  const { describe, findCanvas, up } = await import("../server/up.mjs");
  let r;
  try {
    r = args.command === "up" ? await up({ dir: args.dir, dirGiven: args.dirGiven, port: args.portGiven ? args.port : null, init: args.init, open: !args.noOpen, prod: args.prod }) : await findCanvas({ dir: args.dir, dirGiven: args.dirGiven });
  } catch (e) {
    if (args.json) console.log(JSON.stringify({ running: false, dir: args.dir, error: e.message }));
    else console.error(e.message);
    process.exit(1);
  }
  if (args.json) console.log(JSON.stringify(r ?? { running: false, dir: args.dir }));
  else console.log(describe(r, args.dir));
  process.exit(r ? 0 : 1);
}

if (args.command === "export") {
  const { exportDesign } = await import("../server/export.mjs");
  const { closeBrowser } = await import("../server/browser.mjs");
  const formats = [...(args.singleFile ? ["single"] : []), ...(args.pdf ? ["pdf"] : []), ...(args.png ? ["png"] : [])];
  let code = 0;
  for (const f of formats.length ? formats : ["web"]) {
    try {
      const r = await exportDesign({ dir: args.dir, out: args.out ?? undefined, format: f === "single" ? "web" : f, singleFile: f === "single", page: args.page ?? undefined, boards: args.boards ?? undefined });
      const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
      console.log(`${{ web: "Web folder", single: "Single file", pdf: "PDF", png: "PNG" }[r.kind]}: ${r.main}  (${r.files} file${r.files === 1 ? "" : "s"}, ${kb(r.bytes)})`);
      for (const s of r.skipped) console.log(`  skipped ${s.ref} in ${s.from}: ${s.reason}`);
      if (r.deploy) console.log(`  Host it: ${r.deploy}   (or GitHub Pages / a PR preview: it is plain static files)`);
    } catch (e) {
      console.error(`Export failed: ${e.message}${e.status === 409 ? " Use --out <dir> to pick another folder." : ""}`);
      code = 1;
    }
  }
  await closeBrowser();
  process.exit(code);
}

let dir = args.dir;
let open = args.open;
if (args.demo) {
  dir = path.resolve("easel-demo");
  if (!existsSync(dir)) {
    cpSync(path.join(TOOL_ROOT, "examples/demo"), dir, { recursive: true });
    console.log(`Copied the demo project to ${dir}`);
  }
  open = true;
} else if (args.init) {
  if (!existsSync(path.join(dir, "screens"))) {
    const { newBoardHtml } = await import("../server/boards.mjs");
    const { projectName } = await import("../server/fsutil.mjs");
    mkdirSync(path.join(dir, "screens"), { recursive: true });
    writeFileSync(path.join(dir, "screens/home.html"), newBoardHtml({ title: "Home", w: 390, h: 844, template: "mobile", brand: projectName(dir) }));
    console.log(`Created ${path.join(dir, "screens/home.html")}`);
  }
  open = true;
}

if (!existsSync(dir)) {
  console.error(`No design folder at ${dir}

Try one of:
  npx easel-canvas@latest --demo          open the demo project
  npx easel-canvas@latest --init          start a new design folder here (./docs/design)
  npx easel-canvas@latest --dir <folder>  open an existing folder of screens/*.html`);
  process.exit(1);
}

const { createServer } = await import("../server/index.mjs");
const { attach, closeBrowser, extraRoutes } = await import("../server/routes.mjs");
const { waitForNew } = await import("../server/selfupdate.mjs");
let app;
let child = null; // after a hand-over: the new server, which this process only waits on
const start = async (port, autoPort) => {
  const a = await createServer({ dir, port, dev: !args.prod, extraRoutes, autoPort, register: true, updateCheck: true });
  await attach(a, { relay: args.relay, cloud: args.cloud });
  a.ctx.handover = handover;
  return a;
};
/**
 * One-click update (server/selfupdate.mjs installed the new files at root): this server lets go of its port, the new one starts on the
 * same port and folder, and this process stays as its parent (Ctrl+C and the terminal still reach it). If the new one has not answered
 * in 30 s it is stopped and this one listens again, so there is always a canvas. Resolves to whether the new one took over.
 */
async function handover(root) {
  const port = app.port;
  await app.close();
  const next = spawn(process.execPath, [path.join(root, "bin", "server.mjs"), "--dir", dir, "--port", String(port), "--no-open", ...(args.prod ? ["--prod"] : []), ...(args.relay ? ["--relay", args.relay] : []), ...(args.cloud ? ["--cloud", args.cloud] : [])], { stdio: "inherit", env: process.env, windowsHide: true });
  let dead = false;
  next.on("exit", () => (dead = true));
  next.on("error", () => (dead = true));
  if (await waitForNew({ port, pid: process.pid, alive: () => !dead })) {
    child = next;
    next.on("exit", (code, sig) => process.exit(code ?? (sig ? 1 : 0)));
    return true;
  }
  try {
    next.kill("SIGTERM");
  } catch {}
  await new Promise((r) => (dead ? r() : next.once("exit", r), setTimeout(r, 3000)));
  app = await start(port, false);
  app.ctx.updateState = { phase: "failed", why: "restart" };
  console.error(`The new Easel did not start on port ${port}; this one keeps running.`);
  return false;
}
try {
  app = await start(args.port, !args.portGiven);
} catch (e) {
  if (e.code !== "EADDRINUSE") throw e;
  console.error(e.message);
  process.exit(1);
}
console.log(`Easel: ${app.url}  (design folder ${dir})${app.port !== args.port ? `  port ${args.port} was busy` : ""}`);

if (open && !args.noOpen) {
  const [cmd, cmdArgs] = process.platform === "darwin" ? ["open", [app.url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", app.url]] : ["xdg-open", [app.url]];
  spawn(cmd, cmdArgs, { stdio: "ignore", detached: true, windowsHide: true }).on("error", () => {}).unref();
}

process.on("exit", () => app.unregister());
for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"])
  process.on(sig, async () => {
    if (child) return void child.kill(sig); // the new server ends, then this process with it
    app.unregister();
    await closeBrowser();
    process.exit(0);
  });
