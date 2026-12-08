// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Runs the cloud Worker locally: `wrangler dev --local` (Miniflare's D1 and R2, kept in a folder), the migrations applied first, and the test
// issuer (cloud/test-issuer.mjs) in place of Google. Nothing here talks to Cloudflare or Google. Used by `npm run cloud:dev` and the e2e.
//   node cloud/dev.mjs [--port 8787] [--persist <dir>] [--guest-url http://localhost:4481/live/] [--admins admin@example.com]
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { startIssuer } from "./test-issuer.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WRANGLER = process.env.WRANGLER ?? "wrangler";
const quiet = { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1", NO_COLOR: "1", WRANGLER_LOG: "warn" };

function run(args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(WRANGLER, args, { cwd: HERE, env: quiet, stdio: ["ignore", "pipe", "pipe"], ...opts });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`wrangler ${args.join(" ")} failed:\n${out}`))));
  });
}

export async function startCloud({ port = 8787, persist, guestUrl = "http://localhost:4481/live/", admins = "admin@example.com", digestHour = "0", vars = {} } = {}) {
  const dir = persist ?? fs.mkdtempSync(path.join(os.tmpdir(), "easel-cloud-"));
  const issuer = await startIssuer();
  await run(["d1", "migrations", "apply", "DB", "--local", "--persist-to", dir]);
  const publicUrl = `http://localhost:${port}`;
  const all = {
    PUBLIC_URL: publicUrl,
    GUEST_URL: guestUrl,
    GUEST_ORIGIN: new URL(guestUrl).origin,
    ADMIN_EMAILS: admins,
    MAIL_PROVIDER: "console",
    RATE_SALT: "local",
    DIGEST_HOUR: digestHour,
    ...issuer.vars,
    ...vars,
  };
  const args = ["dev", "--local", "--ip", "127.0.0.1", "--port", String(port), "--local-upstream", `localhost:${port}`, "--upstream-protocol", "http", "--persist-to", dir, "--test-scheduled", "--show-interactive-dev-session=false", "--log-level", all.DEBUG ? "log" : "warn", ...Object.entries(all).flatMap(([k, v]) => ["--var", `${k}:${v}`])];
  const proc = spawn(WRANGLER, args, { cwd: HERE, env: quiet, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
  let log = "";
  proc.stdout.on("data", (d) => (log += d));
  proc.stderr.on("data", (d) => (log += d));
  const end = Date.now() + 60000;
  for (;;) {
    try {
      if ((await fetch(`${publicUrl}/api/config`)).ok) break;
    } catch {}
    if (proc.exitCode != null || Date.now() > end) {
      issuer.close();
      throw new Error(`wrangler dev did not start:\n${log}`);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return {
    url: publicUrl,
    dir,
    issuer,
    log: () => log,
    /** Runs the hourly job now (wrangler dev --test-scheduled) */
    cron: () => fetch(`${publicUrl}/__scheduled?cron=7+*+*+*+*`),
    async close() {
      try {
        process.kill(-proc.pid, "SIGTERM");
      } catch {
        proc.kill("SIGTERM");
      }
      await new Promise((r) => (proc.exitCode != null ? r() : proc.on("close", r)));
      await issuer.close();
      if (!persist) fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const arg = (k, d) => {
    const i = process.argv.indexOf(`--${k}`);
    return i > 0 ? process.argv[i + 1] : d;
  };
  const c = await startCloud({ port: Number(arg("port", 8787)), persist: arg("persist", path.join(HERE, ".wrangler", "local")), guestUrl: arg("guest-url", "http://localhost:4481/live/"), admins: arg("admins", "admin@example.com") });
  console.log(`Easel Cloud (local): ${c.url}  (data in ${c.dir})`);
  console.log(`Test sign-in page:   ${c.issuer.url}/authorize  (any email; admins: ${arg("admins", "admin@example.com")})`);
  console.log(`Start Easel with:    EASEL_CLOUD=${c.url} npx easel-canvas`);
  const stop = async () => (await c.close(), process.exit(0));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
