// Builds easel.d-t-it.com into site/dist/. What the page states is taken from the repo at build time: the version, licence and
// Node range (package.json), the install lines (README.md), the tool count (bin/mcp.mjs), the 29 Nov 2026 run the hero replays
// and whose diff of home.html the "file" section shows (site/run2/: every version of the boards it wrote, run.json, the prompts and
// the tool-call log), the 19 Nov 2026 run that section 2 replays (site/run/) and the demo's Ticket that section 3 lets you click.
// Usage: npm run site   (then node site/stills.mjs once to remake the hero stills and the social image, and npm run site again)
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { lockupEls, INK, PAPER } from "../brand/lib.mjs";

const SITE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(SITE);
const DIST = path.join(SITE, "dist");
const RUN = path.join(SITE, "run");
const RUN2 = path.join(SITE, "run2");
const DEMO = path.join(ROOT, "examples", "demo");
const ORIGIN = "https://easel.d-t-it.com/";

const read = (p) => fs.readFile(p, "utf8");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fail = (msg) => {
  throw new Error(msg);
};

/* ---------- Facts from the repo ---------- */

const pkg = JSON.parse(await read(path.join(ROOT, "package.json")));
const repoSlug = (pkg.repository?.url ?? "").match(/github\.com\/([^/]+\/[^/.]+)/)?.[1] ?? fail("package.json: repository.url");
const GH = `https://github.com/${repoSlug}`;
const NPM = `https://www.npmjs.com/package/${pkg.name}`;
const node = (pkg.engines?.node ?? "").match(/(\d+)/)?.[1] ?? fail("package.json: engines.node missing");
const licence = pkg.license ?? fail("package.json: license missing");
const mcpSrc = await read(path.join(ROOT, "bin", "mcp.mjs"));
const toolCount = [...mcpSrc.matchAll(/^\s*tool\(\s*\n\s*"([a-z_]+)"/gm)].length;
if (!toolCount) fail("bin/mcp.mjs: could not count the tools");
const AGENT_NAMES = { claude: "Claude Code", codex: "Codex", cursor: "Cursor" };

/* ---------- README: the install lines, copied exactly ---------- */

const readme = await read(path.join(ROOT, "README.md"));
const anchors = new Set([...readme.matchAll(/^#{2,3} (.+)$/gm)].map((m) => m[1].toLowerCase().replace(/[^a-z0-9 -]/g, "").trim().replace(/ /g, "-")));
const doc = (anchor) => (anchors.has(anchor) ? `${GH}#${anchor}` : fail(`README has no heading for #${anchor}`));
const installRow = (agent) => {
  const m = readme.match(new RegExp(`^\\| \\*\\*${agent}\\*\\* \\| \`([^\`]+)\` \\| (.+?) \\|$`, "m")) ?? fail(`README: no install row for ${agent}`);
  return { cmd: m[1], what: m[2] };
};
const DEMO_CMD = "npx easel-canvas@latest --demo";
for (const c of [DEMO_CMD, "npx easel-canvas connect"]) if (!readme.includes(c)) fail(`README no longer says ${c}`);
/** README inline markdown (backticks only) to HTML */
const md = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");

/* ---------- The 29 Nov 2026 run the hero replays, and its diff of home.html (section 4) ---------- */

const run2 = JSON.parse(await read(path.join(RUN2, "run.json")));
const HERO_KEYS = ["home", "empty", "ticket", "fork"];
for (const k of HERO_KEYS) if (!run2.boards.some((b) => b.key === k)) fail(`site/run2/run.json: no board ${k}`);
const RUN2_FILES = run2.boards.flatMap((b) => b.versions.map((v) => v.src));
for (const f of RUN2_FILES) if (!existsSync(path.join(SITE, f))) fail(`site/${f} is missing (run.json names it)`);
const forkB = run2.boards.find((b) => b.fork) ?? fail("site/run2/run.json: no fork");
const homeB = run2.boards.find((b) => b.key === "home");
const youC = run2.comments.find((c) => c.author === "You") ?? fail("site/run2/run.json: no comment of yours");
if (!youC.replies?.length) fail("site/run2/run.json: your comment has no reply");
const HERO_DATA = { t0: run2.t0, end: run2.end, boards: run2.boards.map(({ key, file, title, versions, fork }) => ({ key, file, title, versions, ...(fork ? { fork } : {}) })), spans: run2.spans, comments: run2.comments.map(({ id, file, path: p, author, text, t, replies }) => ({ id, file, path: p, author, text, t, replies: replies.map(({ author: a, text: x, t: rt }) => ({ author: a, text: x, t: rt })) })), person: run2.person, claude2Read: run2.claude2Read, agents: Object.fromEntries(Object.entries(run2.agents).map(([k, a]) => [k, { done: a.done }])) };
const mainJs = await read(path.join(SITE, "main.js"));
const heroLen = Number(mainJs.match(/\[D\.end, ([\d.]+)\]/)?.[1] ?? fail("main.js: no [D.end, …] key"));
const dur = (s) => (s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`);
const RUN2_DATE = new Date(run2.t0).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Seoul" });
const STAGE_DESC = `A recording of Easel's canvas, replayed: Claude Code, Codex and Cursor start at the same second on a film festival app. Codex asks for the Ticket while Cursor is polishing it, so Easel gives Codex a fork, ${forkB.file}, and it designs a cancelled ticket there. Claude Code makes My cut and Codex makes Empty day. You click the Show ticket bar on My cut and leave a note: “${youC.text}” A second Claude Code reads your selection, changes that bar and replies: “${youC.replies[0].text}”`;

// section 4: home.html before and after the fix, line by line (the fix keeps the line count, so lines pair up by number)
const h1 = (await read(path.join(SITE, homeB.versions.at(-2).src))).split("\n");
const h2 = (await read(path.join(SITE, homeB.versions.at(-1).src))).split("\n");
if (h1.at(-1) === "") h1.pop();
if (h2.at(-1) === "") h2.pop();
if (h1.length !== h2.length) fail("home.html: the fix changed the line count; the diff in build.mjs pairs lines by number");
const changed = h1.map((l, i) => (l !== h2[i] ? i : -1)).filter((i) => i >= 0);
if (!changed.length || changed.at(-1) - changed[0] > 4) fail(`home.html: ${changed.length} changed lines, not one block`);
if (!h2.some((l) => /\.ticket-bar\{[^}]*background:var\(--ink\)/.test(l))) fail("home.2.html: the bar's rule no longer says background:var(--ink)");
const c0 = changed[0], c1 = changed.at(-1) + 1;
const ctx0 = Math.max(0, c0 - 3), ctx1 = Math.min(h1.length, c1 + 3);
const ln = (no, mark, text, cls = "") => `<div class="ln${cls ? ` ${cls}` : ""}"><span>${no}</span><span>${mark}</span><span>${esc(text)}</span></div>`;
const DIFF = [
  `<div class="ln fold"><span></span><span></span><span>@@ -${ctx0 + 1},${ctx1 - ctx0} +${ctx0 + 1},${ctx1 - ctx0} @@  ${ctx0} lines above, unchanged</span></div>`,
  ...h1.slice(ctx0, c0).map((l, i) => ln(ctx0 + i + 1, "", l)),
  ...h1.slice(c0, c1).map((l, i) => ln(c0 + i + 1, "−", l, "del")),
  ...h2.slice(c0, c1).map((l) => ln("", "+", l, "add")),
  ...h1.slice(c1, ctx1).map((l, i) => ln(c1 + i + 1, "", l)),
  `<div class="ln fold"><span></span><span></span><span>${h1.length - ctx1} lines below, unchanged</span></div>`,
].join("");
const DIFF_STAT = `${changed.length} lines changed · ${h1.length - changed.length} the same`;
const DIFF_LABEL = `lines ${c0 + 1} to ${c1} changed`;
const POINT_BOARDS = ["ticket.html", "empty-day.html"]; // section 3 clicks the Ticket; section 2 starts from the demo's Empty day
for (const f of POINT_BOARDS) if (!existsSync(path.join(DEMO, "screens", f))) fail(`examples/demo/screens/${f} is gone: sections 2 and 3 use it`);

/* ---------- The real run, 19 Nov 2026 ---------- */

const run = JSON.parse(await read(path.join(RUN, "run.json")));
const ORDER = ["claude", "codex", "cursor"];
const RUN_DATE = new Date(run.t0).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const runEnd = Math.max(...ORDER.map((k) => run.times[k] ?? fail(`run.json: no time for ${k}`)));
const SHOWN = new Set();
const runAgents = ORDER.map((k) => {
  const ev = run.events[k] ?? fail(`run.json: no events for ${k}`);
  const claim = ev.find((e) => e.tool === "claim_board") ?? fail(`run.json: ${k} never claimed`);
  const comment = ev.find((e) => e.tool === "add_comment") ?? fail(`run.json: ${k} left no comment`);
  const writes = ev.filter((e) => e.tool === "write_board").map((e) => ({ t: e.t, shows: e.shows ?? fail(`run.json: a write of ${k} shows no file`) }));
  for (const w of writes) {
    if (!existsSync(path.join(RUN, "screens", w.shows))) fail(`site/run/screens/${w.shows} is missing (run.json says ${k} wrote it)`);
    SHOWN.add(w.shows);
  }
  const origin = run.origins?.[claim.got];
  return {
    key: k,
    name: AGENT_NAMES[k],
    done: run.times[k],
    file: claim.got,
    title: run.titles?.[claim.got] ?? claim.got,
    forked: !!claim.forked,
    forkAt: origin?.at ?? null,
    forkWhile: origin?.while ?? null,
    claim: claim.t,
    writes,
    comment: { t: comment.t, text: comment.text ?? comment.args?.text ?? fail(`run.json: ${k}'s comment has no text`) },
    calls: ev.map((e) => [e.t, e.tool, e.tool === "claim_board" ? `→ ${e.got}` : e.tool === "check_tokens" && e.issues != null ? `${e.issues} issues` : "", e.src === "placed" ? 1 : 0]),
  };
});
const anyPlaced = runAgents.some((a) => a.calls.some((c) => c[3]));
// What the clock line says, from the log: each claim, first write, comment and finish, in time order
const says = [[0, "Three agents start on the same board"]];
for (const a of runAgents) {
  says.push([a.claim, a.forked ? `${a.name} is given a fork, ${a.file}` : `${a.name} claims the board itself`]);
  says.push([a.writes[0].t, a.forked ? `${a.name} writes its fork` : `${a.name} writes the board`]);
  if (a.writes.length > 1) says.push([a.writes.at(-1).t, `${a.name} writes again`]);
  says.push([a.comment.t, `${a.name} leaves a comment`]);
  says.push([a.done, `${a.name} is done`]);
}
says.sort((x, y) => x[0] - y[0]);
says.push([runEnd, "All three done. Nothing was overwritten"]);
const RUN_DATA = { t0: run.t0, end: runEnd, before: "demo/screens/empty-day.html", agents: runAgents, says };
const PROMPT = (await read(path.join(RUN, "prompt.txt"))).match(/Task: (.*)/)?.[1] ?? fail("prompt.txt: no Task line");
const ASK_SHORT = "Redesign the “Empty day” phone board so that an empty Wednesday feels like an invitation.";
if (!/^redesign the "Empty day" phone board .*so that an empty Wednesday feels like an invitation/.test(PROMPT)) fail("prompt.txt changed: re-cut the quote in section 5");

/* ---------- Install (section 6) and beside (section 5) ---------- */

const INSTALL = [
  { key: "claude", tab: "Claude Code", ...installRow("Claude Code") },
  { key: "codex", tab: "Codex", ...installRow("Codex") },
  { key: "cursor", tab: "Cursor", ...installRow("Cursor") },
];
const cmdBlock = (cmd, { primary = false, big = false, label } = {}) =>
  `<div class="cmd${big ? " big" : ""}" data-copy="${esc(cmd)}"><code>${esc(cmd)}</code><button class="copy${primary ? " primary" : ""}" type="button"${label ? ` aria-label="Copy the ${esc(label)} line"` : ""}>Copy</button></div>`;
const INSTALL_TABS = INSTALL.map(
  (r, i) => `<button role="tab" type="button" id="itab-${r.key}" aria-controls="ipanel-${r.key}" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}">${esc(r.tab)}</button>`,
).join("\n        ");
const INSTALL_PANELS = INSTALL.map(
  (r, i) => `<div class="ipanel" role="tabpanel" id="ipanel-${r.key}" aria-labelledby="itab-${r.key}"${i ? " data-later" : ""}>
        <h3 class="ipanel-h">${esc(r.tab)}</h3>
        ${cmdBlock(r.cmd, { big: true, label: r.tab })}
        <p class="install-after">You get: ${md(r.what)}.</p>
      </div>`,
).join("\n      ");
const BESIDE = [
  { key: "claude", tab: "Claude desktop", name: "Claude desktop", note: "Open the canvas in the app’s Browser pane, inside the window, next to your chat with Claude Code. We checked this in Claude desktop on 17 Nov 2026." },
  { key: "codex", tab: "Codex app", name: "Codex app", note: "Keep the canvas in a browser window beside the Codex app. The Easel plugin gives Codex the canvas tools." },
  { key: "cursor", tab: "Cursor", name: "Cursor", note: "Keep the canvas in a browser window beside Cursor. The easel skill and npx easel-canvas connect give Cursor’s agent the tools." },
];
const BESIDE_TABS = BESIDE.map(
  (a, i) => `<button role="tab" type="button" id="btab-${a.key}" aria-controls="win-stage" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}" data-app="${a.key}" data-name="${esc(a.name)}" data-note="${esc(a.note)}">${esc(a.tab)}</button>`,
).join("\n        ");

/* ---------- Clean output, copy what the page loads ---------- */

await fs.rm(DIST, { recursive: true, force: true });
await fs.mkdir(path.join(DIST, "demo", "screens"), { recursive: true });
await fs.mkdir(path.join(DIST, "run", "screens"), { recursive: true });
for (const f of POINT_BOARDS) await fs.copyFile(path.join(DEMO, "screens", f), path.join(DIST, "demo", "screens", f));
await fs.cp(RUN2, path.join(DIST, "run2"), { recursive: true });
await fs.cp(path.join(DEMO, "assets"), path.join(DIST, "demo", "assets"), { recursive: true });
for (const f of SHOWN) await fs.copyFile(path.join(RUN, "screens", f), path.join(DIST, "run", "screens", f));
await fs.cp(path.join(RUN, "assets"), path.join(DIST, "run", "assets"), { recursive: true });
await fs.cp(path.join(RUN, "stills"), path.join(DIST, "run", "stills"), { recursive: true });
await fs.cp(path.join(SITE, "media"), path.join(DIST, "media"), { recursive: true });
// Live share: the link page goes under /live/ here; the board host is a second site (site/dist-room → room.easel.d-t-it.com, deployed with site/room.wrangler.toml).
// Both come from npm run build (tools/live-build.mjs); docs/live-share-deploy.md says where each goes
const LIVE = path.join(ROOT, "dist", "live");
const ROOM_DIST = path.join(SITE, "dist-room");
if (existsSync(path.join(LIVE, "shell", "index.html"))) {
  await fs.mkdir(path.join(DIST, "live"), { recursive: true });
  for (const f of await fs.readdir(path.join(LIVE, "shell"))) if (f !== "_headers") await fs.copyFile(path.join(LIVE, "shell", f), path.join(DIST, "live", f));
  await fs.copyFile(path.join(LIVE, "shell", "_headers"), path.join(DIST, "_headers"));
  await fs.rm(ROOM_DIST, { recursive: true, force: true });
  await fs.cp(path.join(LIVE, "room"), ROOM_DIST, { recursive: true });
} else console.warn("site: no dist/live (run npm run build first); the live-share pages are left out");
for (const f of ["style.css", "main.js", "favicon.svg", "robots.txt"]) await fs.copyFile(path.join(SITE, f), path.join(DIST, f));
// Icons from brand/png (made by node brand/build.mjs), and a manifest for home-screen icons only (no service worker, not an installable app)
const ICONS = ["favicon-32.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png"];
for (const f of ICONS) {
  if (!existsSync(path.join(ROOT, "brand", "png", f))) fail(`brand/png/${f} is missing: run node brand/build.mjs`);
  await fs.copyFile(path.join(ROOT, "brand", "png", f), path.join(DIST, f));
}
const MANIFEST = {
  name: "Easel",
  short_name: "Easel",
  icons: [
    { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
  theme_color: "#ebeae6",
  background_color: "#ebeae6",
  display: "browser",
};
await fs.writeFile(path.join(DIST, "site.webmanifest"), JSON.stringify(MANIFEST, null, 2) + "\n");

/* ---------- Stills with JS off: the hero (made by site/stills.mjs) and the run's three results ---------- */

const heroStill = ["hero-light.webp", "hero-dark.webp"].every((f) => existsSync(path.join(SITE, "media", f))) && existsSync(path.join(SITE, "stills.json"));
const [stillW, stillH] = heroStill ? JSON.parse(await read(path.join(SITE, "stills.json"))).hero : [0, 0];
const HERO_NOSCRIPT = heroStill
  ? `<picture><source srcset="media/hero-dark.webp" media="(prefers-color-scheme: dark)"><img src="media/hero-light.webp" width="${stillW}" height="${stillH}" alt="The end of the recorded run: My cut with its Show ticket bar in Ink after Claude Code’s fix, Codex’s Empty day, Cursor’s polished Ticket and Codex’s cancelled ticket in a fork beside it, and the run’s comments."></picture>`
  : "";
const REC_NOSCRIPT = runAgents
  .map((a) => `<figure><img src="run/stills/${a.file.replace(".html", ".webp")}" width="390" height="844" loading="lazy" alt="${esc(a.name)}’s ${esc(a.title)} board as the run left it"><figcaption><b>${esc(a.name)}</b> · ${esc(a.file)} · ${a.done} s</figcaption></figure>`)
  .join("");
for (const a of runAgents) if (!existsSync(path.join(RUN, "stills", a.file.replace(".html", ".webp")))) fail(`site/run/stills: no still for ${a.file}`);
// The social card and the header lockup come from brand/ (node brand/build.mjs): the card is copied in as media/og.png
const OG_SRC = path.join(ROOT, "brand", "png", "social-card.png");
const ogImage = existsSync(OG_SRC);
if (ogImage) await fs.copyFile(OG_SRC, path.join(DIST, "media", "og.png"));
// Header: the lockup fitted for 20 px, its tile in the text colour and the mark cut out in the page colour (so it turns over in dark)
const lock = lockupEls(20);
const MARK = `<svg width="${Math.ceil(lock.width)}" height="20" viewBox="0 0 ${Math.ceil(lock.width)} 20" aria-hidden="true" focusable="false">${lock.els.replaceAll(`fill="${INK}"`, 'style="fill:currentColor"').replaceAll(`fill="${PAPER}"`, 'style="fill:var(--bg)"')}</svg>`;

/* ---------- The page ---------- */

const facts = {
  VERSION: esc(pkg.version),
  MARK,
  ORIGIN,
  GH,
  NPM,
  PKG: esc(pkg.name),
  DOC_INSTALL: doc("install-into-your-agent"),
  DOC_CONNECT: doc("connect-your-ai-agent"),
  DOC_README: `${GH}#readme`,
  DEMO_CMD_BLOCK: cmdBlock(DEMO_CMD, { primary: true, label: "demo" }),
  DEMO_CMD: esc(DEMO_CMD),
  RUN_DATE,
  RUN_SECONDS: String(runEnd),
  RUN_DATA: JSON.stringify(RUN_DATA).replace(/</g, "\\u003c"),
  RUN_PLACED: anyPlaced ? " Codex’s CLI logs no times: its calls are drawn hollow, in the order it made them, between the times its files and comment recorded." : "",
  REC_NOSCRIPT,
  HERO_NOSCRIPT,
  ASK: esc(ASK_SHORT),
  DIFF,
  DIFF_STAT,
  DIFF_LABEL,
  STAGE_DESC: esc(STAGE_DESC),
  HERO_DATA: JSON.stringify(HERO_DATA).replace(/</g, "\\u003c"),
  RUN2_DATE,
  RUN2_LEN: dur(run2.end),
  HERO_LEN: dur(heroLen),
  INSTALL_TABS,
  INSTALL_PANELS,
  BESIDE_TABS,
  BESIDE_NOTE: esc(BESIDE[0].note),
  TOOLS: String(toolCount),
  LICENCE: esc(licence),
  NODE: node,
  OG_META: ogImage
    ? `<meta property="og:image" content="${ORIGIN}media/og.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="Easel">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:image" content="${ORIGIN}media/og.png">`
    : `<meta name="twitter:card" content="summary">`,
};
let html = await read(path.join(SITE, "index.html"));
html = html.replace(/\{\{([A-Z_0-9]+)\}\}/g, (m, k) => (k in facts ? facts[k] : fail(`Unknown placeholder ${m}`)));
await fs.writeFile(path.join(DIST, "index.html"), html);
const now = new Date();
await fs.writeFile(path.join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${ORIGIN}</loc><lastmod>${now.toISOString().slice(0, 10)}</lastmod></url>\n</urlset>\n`);

/* ---------- Checks: every local file the page names exists, every #anchor has its id, no file is left unused ---------- */

const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const problems = [];
for (const [, ref] of html.matchAll(/\shref="#([^"]*)"/g)) if (!ids.has(ref)) problems.push(`#${ref} has no element`);
for (const [, attr] of html.matchAll(/\saria-(?:controls|labelledby|describedby)="([^"]+)"/g)) for (const id of attr.split(/\s+/)) if (!ids.has(id)) problems.push(`aria reference ${id} has no element`);
const local = new Set();
for (const [, ref] of html.matchAll(/\s(?:src|href|srcset)="([^"]+)"/g)) if (!/^(https?:|mailto:|\/\/|data:|#)/.test(ref) && ref !== "./") local.add(ref.split(/[ ?#]/)[0]);
const js = await read(path.join(SITE, "main.js"));
for (const [, ref] of js.matchAll(/["`]((?:demo|run|media)\/[a-z0-9./_-]+\.(?:html|webp|png))["`]/g)) local.add(ref);
for (const ref of RUN2_FILES) local.add(ref);
for (const ref of local) if (!existsSync(path.join(DIST, ref))) problems.push(`${ref} is named but not in dist`);
for (const icon of MANIFEST.icons) if (!existsSync(path.join(DIST, icon.src))) problems.push(`site.webmanifest names ${icon.src}, not in dist`);
for (const f of ICONS) if (!html.includes(`"${f}"`) && !MANIFEST.icons.some((i) => i.src === f)) problems.push(`${f} is copied but never used`);
for (const [, url] of html.matchAll(/\shref="(https?:[^"]+)"/g)) if (!url.startsWith(GH) && !url.startsWith(NPM) && !url.startsWith(ORIGIN)) problems.push(`external link outside the project: ${url}`);
if (!/rel="canonical" href="https:\/\/easel\.d-t-it\.com\/"/.test(html)) problems.push("canonical link missing");
for (const f of await fs.readdir(path.join(DIST, "media"))) if (!html.includes(`media/${f}`) && !js.includes(`media/${f}`)) problems.push(`media/${f} is copied but never used`);
if (problems.length) fail(`Site checks failed:\n  ${problems.join("\n  ")}`);

/* ---------- Report: what a visit loads ---------- */

const size = async (rel) => (await fs.stat(path.join(DIST, rel))).size;
const sum = async (list) => (await Promise.all(list.map(size))).reduce((a, b) => a + b, 0);
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const fonts = ["anton-latin-400.woff2", "jetbrains-mono-latin-400.woff2"];
const page = ["index.html", "style.css", "main.js", "favicon.svg"];
const hero = [...RUN2_FILES, ...fonts.map((f) => `run2/assets/fonts/${f}`), "run2/assets/ticket-qr.svg"];
const rec = [...SHOWN].map((f) => `run/screens/${f}`).concat(fonts.map((f) => `run/assets/fonts/${f}`));
const lazy = ["media/canvas-light.webp"];
const total = await sum([...page, ...hero, ...rec, ...lazy]);
console.log(`Built ${path.relative(ROOT, DIST)}/ · ${pkg.name} ${pkg.version} · ${toolCount} MCP tools · hero: run of ${RUN2_DATE} · section 2: run of ${RUN_DATE}, ${runEnd} s`);
console.log(`  page (html, css, js, icon)            ${kb(await sum(page))}`);
console.log(`  hero: ${RUN2_FILES.length} board versions, fonts, QR   ${kb(await sum(hero))}  (run of ${RUN2_DATE}, ${dur(run2.end)} shown in ${dur(heroLen)})`);
console.log(`  section 2 run boards (near viewport)  ${kb(await sum(rec))}  (${SHOWN.size} files)`);
console.log(`  canvas capture, section 5 (lazy)      ${kb(await sum(lazy))}  (dark: ${kb(await size("media/canvas-dark.webp"))})`);
console.log(`  everything a light-mode visit loads   ${kb(total)}`);
if (!heroStill) console.log("  no hero stills yet (JS-off fallback): run node site/stills.mjs, then npm run site again");
if (!ogImage) console.log("  no brand/png/social-card.png: run node brand/build.mjs, then npm run site again");
