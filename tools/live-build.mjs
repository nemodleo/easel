// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Finishes the live-share guest build (after vite --mode guest wrote dist/live/room/guest.js and guest.css): the board host's page and
// service worker, and the shell (the link page) with the protocol module beside it. Both get config.js and a Cloudflare-Pages style
// _headers file for the production hosts; relay/node.mjs serves its own config.js for a local try-out. docs/live-share-deploy.md.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "dist", "live");
/** Production hosts; override with EASEL_LIVE_SHELL / EASEL_LIVE_ROOM / EASEL_LIVE_RELAY / EASEL_LIVE_CLOUD when building for your own */
const SHELL = process.env.EASEL_LIVE_SHELL ?? "https://easel.d-t-it.com";
const ROOM = process.env.EASEL_LIVE_ROOM ?? "https://room.easel.d-t-it.com";
const RELAY = process.env.EASEL_LIVE_RELAY ?? "wss://easel.d-t-it.com/live/ws";
/** Easel Cloud (cloud/): the link page reads cloud links' sealed copies from here (docs/cloud-deploy.md) */
const CLOUD = process.env.EASEL_LIVE_CLOUD ?? "https://cloud.easel.d-t-it.com";

const room = path.join(OUT, "room");
const shell = path.join(OUT, "shell");
await fs.mkdir(shell, { recursive: true });
await fs.copyFile(path.join(ROOT, "app/live/room/index.html"), path.join(room, "index.html"));
await fs.copyFile(path.join(ROOT, "app/live/room/sw.js"), path.join(room, "sw.js"));
await fs.copyFile(path.join(ROOT, "app/live/shell/index.html"), path.join(shell, "index.html"));
await fs.copyFile(path.join(ROOT, "app/live/shell/shell.js"), path.join(shell, "shell.js"));
await fs.copyFile(path.join(ROOT, "server/live/proto.mjs"), path.join(shell, "proto.js"));
await fs.copyFile(path.join(ROOT, "app/live/shell/cloud.js"), path.join(shell, "cloud.js"));
await fs.copyFile(path.join(ROOT, "server/cloud/proto.mjs"), path.join(shell, "cloud-proto.js"));
// The lockup the site header uses (20 px, light and dark) and the favicon, from brand/ (not in the npm package, so copied here)
for (const f of ["lockup-20.svg", "lockup-20-dark.svg", "favicon.svg"]) await fs.copyFile(path.join(ROOT, "brand", f), path.join(shell, f));
await fs.copyFile(path.join(ROOT, "brand", "favicon.svg"), path.join(room, "favicon.svg"));
await fs.writeFile(path.join(room, "config.js"), `window.EASEL_LIVE = ${JSON.stringify({ shell: SHELL })};\n`);
await fs.writeFile(path.join(shell, "config.js"), `window.EASEL_LIVE = ${JSON.stringify({ relay: RELAY, room: ROOM, cloud: CLOUD })};\n`);

// The shell holds the key: its own scripts only, the relay, the cloud (sealed copies) and the board host, nobody may frame it, no referrer leaves it
const shellCsp = `default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; connect-src ${RELAY.replace(/\/live\/ws$/, "")} ${CLOUD}; frame-src ${ROOM}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
await fs.writeFile(
  path.join(shell, "_headers"),
  `/live/*\n  Content-Security-Policy: ${shellCsp}\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  Cache-Control: no-cache\n`,
);
// The board host runs the owner's boards: only the shell may frame its page (the service worker controls /b/ only, no header needed)
await fs.writeFile(
  path.join(room, "_headers"),
  `/*\n  Content-Security-Policy: frame-ancestors ${SHELL} 'self'\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  Cache-Control: no-cache\n`,
);
console.log(`live share: ${path.relative(ROOT, shell)} (link page, ${SHELL}/live/) and ${path.relative(ROOT, room)} (board host, ${ROOM})`);
