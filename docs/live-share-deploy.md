# Deploying live share

Live share needs three public pieces. Nothing in this repo deploys them; these are the steps for whoever runs the hosts.

| Piece | What it is | Built from | Default address |
| --- | --- | --- | --- |
| Relay | Passes encrypted frames between an owner's Easel and its guests | `relay/worker.mjs` (Cloudflare) or `relay/node.mjs` (any Node host) | `wss://easel.d-t-it.com/live/ws` |
| Link page (shell) | Holds the key from the link's `#`, talks to the relay | `dist/live/shell/` | `https://easel.d-t-it.com/live/` |
| Board host | Runs the guest canvas and the boards, framed by the link page | `dist/live/room/` | `https://room.easel.d-t-it.com/` |

The board host must be a different origin from the link page (that is what keeps a board's scripts away from the key). It must be its own host name, not a path. A second-level name (`room.easel.d-t-it.com`) is outside Cloudflare's free Universal SSL, which covers one level only, so it is served as a Worker custom domain: that issues its own certificate for the name at no cost.

## 1. Build

```bash
npm ci
npm run build    # dist/live/shell and dist/live/room, with config.js and _headers for the default addresses
npm run site     # copies them to site/dist/live/ and site/dist-room/
```

For other addresses, build with `EASEL_LIVE_SHELL=https://… EASEL_LIVE_ROOM=https://… EASEL_LIVE_RELAY=wss://…/live/ws npm run build`. Owners then start Easel with `--relay <that wss URL>` (or `EASEL_RELAY`). The relay's welcome tells their Easel where links point (`GUEST_URL`). Easel only accepts an `https://` address there, or a loopback `http://` one for local testing.

## 2. Relay on Cloudflare (Worker + Durable Object)

Durable Objects with the SQLite backend run on the Workers free plan; `relay/wrangler.toml` already declares one.

1. `cd relay`
2. Check `wrangler.toml`:
   - `GUEST_URL` is the link page (`https://easel.d-t-it.com/live/`).
   - `routes` puts the Worker on `easel.d-t-it.com/live/ws/*` in zone `d-t-it.com`.
3. `npx wrangler login`, then `npx wrangler deploy`. This bundles `worker.mjs` with `core.mjs` and `../server/live/proto.mjs`.
4. Check that the route reaches the Worker and not the static site:
   - `curl -i https://easel.d-t-it.com/live/ws/AAAAAAAAAAAAAAAA?as=guest` should answer `426` (expects a WebSocket).
   - A WebSocket client on the same address should be closed with code `4004` (no such room).
5. Optional: under Workers & Pages › the Worker › Settings › Observability, keep logs off or sampled. The relay logs nothing itself.

What it costs on the free plan:
- Each guest's messages count as Durable Object requests: 20 incoming WebSocket messages bill as 1 request, and outgoing ones are free.
- A 5-person, 1-hour session is about 3,300 requests, out of 100,000 a day.
- Idle rooms hibernate.
- Over the free limits, requests fail. Nothing is charged.

## 3. Relay on your own server (Node)

`node relay/node.mjs --port 4480` serves the relay on `ws://127.0.0.1:4480/live/ws`. It also serves the two static hosts on `--shell-port` and `--room-port`, for local use.

For a public server:
- Put it behind a TLS proxy (Caddy, nginx) that forwards `/live/ws/*` with WebSocket upgrade.
- Use `startRelay({ port, guestUrl })` from `relay/node.mjs` in a few lines of your own if you want only the relay.

Rooms live in memory. A restart drops them: guests keep their last view as *Disconnected* (cleared after 10 minutes), and owners reconnect by themselves into a fresh room. Ended rooms are remembered (id and time only) for 24 hours so late guests see "ended"; a restart forgets that list too, so such a guest sees *Disconnected* instead.

## 4. Link page (on the existing site)

`npm run site` already places it in `site/dist/live/` and writes `site/dist/_headers` with its rules. Deploy `site/dist` as today (Cloudflare Pages reads `_headers`).

On another static host, serve `/live/*` with these headers:

```
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; connect-src wss://easel.d-t-it.com; frame-src https://room.easel.d-t-it.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
```

Check:
- `https://easel.d-t-it.com/live/` shows "This link can't be opened" (no `#` part).
- The Worker route takes only `/live/ws/*`, not `/live/`.

## 5. Board host (new site)

1. Deploy `site/dist-room/` as a static-assets Worker: `cd site && npx wrangler deploy -c room.wrangler.toml` (after `npm run build && npm run site`). Its `_headers` file sets:
   - `Content-Security-Policy: frame-ancestors https://easel.d-t-it.com 'self'`, so only the link page can frame it.
   - `no-referrer` and `nosniff`.
2. `room.wrangler.toml` names the custom domain `room.easel.d-t-it.com`; the deploy creates the DNS record and the certificate (the first request can fail for a minute or two while it is issued). On another host, serve the folder at its own host name with a certificate for it, and build with `EASEL_LIVE_ROOM`.
3. No rewrites are needed:
   - The page is `/?room=…`.
   - Board files under `/b/<room>/…` never reach the host; the service worker (registered for `/b/` only) answers them.
4. Check that `https://room.easel.d-t-it.com/` opened directly says to open a live-share link instead.

## 6. End-to-end check

1. Start Easel with the default relay (or `--relay wss://…`), then **Share › Live share › Start**.
2. Open the comment link in a private window, give a name, and check that the boards show.
3. Edit a board file and check that the change appears in the guest window.
4. Leave a comment from the guest window and check that it appears with the *Guest* badge.
5. Press **Edit** in the popover, confirm, and open the edit link in another private window. Double-click a heading on a board, change the text, press Enter: the board file and your canvas change, and History lists it under the guest's name. **Stop editing**: the guest's tools go and comments still work.
6. **New link**: the guest window shows "This link was changed".
7. Start again, open a link, then **Stop**: the guest sees "The share has ended". Open the same link again: it still says "ended" (the relay remembers ended rooms for 24 hours).

## Updating

What to redeploy depends on what changed. Edit links changed only the guest canvas, which the board host serves: rebuild and redeploy the board host (section 5). The relay and the link page are unchanged, so the Worker and `site/dist/live/` need no new deploy for them. Roles stay invisible to the relay: it still only passes encrypted frames, and which link's key opens a guest's messages decides what that guest may do, on the owner's computer.

## Turning it off

- Remove the Worker route (or the Worker). Easel then shows "Live share isn't available yet" and nothing else changes.
- The static pages can stay; without the relay they show the unavailable message.
