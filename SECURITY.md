# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Email **hello@d-t-it.com** with:

- what an attacker can do, and against which part (see the scope below),
- the steps or a proof of concept,
- the Easel version (`npx easel-canvas --version`) or the commit, and your OS and browser if it matters.

Easel has one maintainer; you will get a reply by email. Please allow time for a fix before you publish details.

## Supported versions

Easel is pre-1.0. Fixes go into `main` and the next npm release of `easel-canvas`; older versions are not patched, so update to the latest release. The hosted services at d-t-it.com run code from this repository.

## Scope

In scope, all in this repository:

| Part | Code | Runs |
| --- | --- | --- |
| The local server and the canvas app | `bin/`, `server/`, `app/src/` | On your machine (`npx easel-canvas`) |
| The MCP server and the agent plugin | `bin/mcp.mjs`, `plugin/` | On your machine, started by your agent |
| The live-share relay | `relay/` | Hosted at `wss://easel.d-t-it.com/live/ws`, or self-hosted |
| The link page and the board host | `app/live/` (built into `dist/live/`) | Hosted at `easel.d-t-it.com/live/` and `room.easel.d-t-it.com`, or self-hosted |
| The Easel Cloud Worker, its pages and scripts | `cloud/` | Hosted at `cloud.easel.d-t-it.com`, or self-hosted |
| The link and encryption protocol | `server/live/proto.mjs`, `server/cloud/proto.mjs` | Everywhere above |

Out of scope: the HTML of your own boards (a board is your project's code and runs with the same access to the canvas page as you have; open only design folders you trust), findings that need a compromised machine or browser, denial of service by volume against the hosted services, and missing hardening headers without a concrete attack.

## What the encryption protects, and what it does not

**Live share.** A live-share link is `https://<link page>#<room>.<secret>`. Browsers do not send the part after `#` to any server. The link page derives the key from it (Web Crypto) and every message between the owner's Easel and a guest is AES-GCM-256 with a fresh IV and an AAD that names the room and the direction. The relay passes frames it cannot open. The relay does see the room id, which link a guest presents (an id, sent in clear so the owner's Easel knows which key to try), when people connect, and the size and timing of frames; the host in front of it (Cloudflare for the hosted relay) sees IP addresses.

**Easel Cloud.** A Cloud link is `https://<link page>#c.<id>.<secret>`, and a comment link adds `.<write ticket>`. Easel encrypts every file before upload with a key derived from the secret (HKDF, salted with the canvas id and a Cloud-only label, so a live-share secret cannot open Cloud data or the other way round), AES-GCM-256 with an AAD that names the canvas, the upload version and the file index. The Worker stores ciphertext in R2 and D1, and keeps only the SHA-256 of the write ticket, of session cookies and of API tokens. In plain text the server holds: the account's email address, each **canvas name**, sizes and file counts, upload and view times, daily view counts, reports and the admin audit log. Rate limits use client addresses hashed with a secret salt.

Limits that follow from how this works:

- **Whoever has the link has the key.** Share a link the way you would share your screen. **New link** (live share) and **New links** (Cloud) replace a leaked link.
- **The code that decrypts is served by the same operator.** The link page, and the Cloud dashboard when Easel opens it with your links (`/dashboard#k=…`, kept in that tab's `sessionStorage` to draw your canvases' layouts), run JavaScript served from d-t-it.com. An operator who changed that code could read what the page decrypts. This repository is public so that anyone can check what the hosted services run; self-host the relay, the link page and the Cloud Worker if you need to remove that trust.
- **Metadata is not hidden.** Canvas names, sizes, timing and who signed in are visible to the Cloud operator, as listed above.
- **Boards run apart from the key.** The link page shows boards in a frame on a second origin (the board host), so a board's scripts cannot read the key or the connection. A board can still show its viewer anything it likes.

## The local server

`npx easel-canvas` listens on 127.0.0.1 only. It accepts changes, and the live connection, only from requests with no `Origin` (the CLI, the MCP server) or from the canvas page itself on a local host name, so other web pages open in your browser cannot drive it. During live share, guests reach your machine only through an allow-list of guest routes inside Easel (`server/live/`), and a test fails when a new route is added without deciding whether guests may use it.
