# Contributing to Easel

Thanks for helping. Bug reports, fixes and translations are welcome. For a new feature or anything that changes a screen, open an issue first so we can agree on the direction before you build it.

Security problems: please follow [SECURITY.md](SECURITY.md) instead of opening an issue.

## Language

English for commits, pull requests, issues and docs. UI strings are translated per locale (see [Translations](#translations)).

## Setup

Node.js 20 or later (CI runs 22 and 24) and npm.

```bash
git clone https://github.com/nemodleo/easel.git
cd easel
npm ci
npx playwright install chromium   # optional: screenshots, thumbnails, PDF/PNG export and the e2e tests
```

## Run it

```bash
npm run demo                         # the demo project in examples/demo, opens the browser
npm start -- --dir path/to/design    # your own design folder (the default port is 4317)
```

Run from a checkout, the server rebuilds the app (`dist/`) before it starts whenever a file under `app/` is newer than the build, so after a change to the UI a restart is enough. `npm run build` builds everything, including the live-share pages in `dist/live/`. The page does not hot-reload; reload the browser.

To try the MCP server against a running canvas, point your agent at `node bin/mcp.mjs` (`npm run mcp`).

### Live share, locally

```bash
npm run build                                          # builds dist/live (the link page and the board host)
node relay/node.mjs                                    # relay :4480, link page :4481, board host :4482
node bin/server.mjs --relay ws://127.0.0.1:4480/live/ws
```

Then **Share › Live share › Start**, copy the link and open it in another browser profile. Deploying the relay: [docs/live-share-deploy.md](docs/live-share-deploy.md).

### Easel Cloud, locally

Needs the Wrangler CLI on your `PATH` (`npm i -g wrangler`, or set `WRANGLER` to its path).

```bash
npm run build
npm run cloud:dev                                      # wrangler dev --local on :8787: local D1 and R2, a test Google sign-in, mail to the console
EASEL_CLOUD=http://localhost:8787 node bin/server.mjs
```

Nothing in `cloud:dev` talks to Cloudflare or Google. Deploying the Worker: [docs/cloud-deploy.md](docs/cloud-deploy.md).

## Tests

```bash
npm run typecheck
npm run build        # several unit tests start the server, which needs the build
npm test             # unit and Worker tests (node --test test/*.test.mjs), about 20 s
npm run i18n:check   # every locale has English's keys (also part of npm test)
npm run test:e2e     # Playwright end-to-end tests, one at a time, about 10 minutes; the Cloud test also needs Wrangler
```

CI (`.github/workflows/ci.yml`) runs typecheck, the translation check, the build and `npm test` on every pull request. It does not run the e2e suite: run `npm run test:e2e` yourself when you change the app's behaviour, and say so in the pull request.

Add a test with every fix and every feature. Build before `npm test`: several tests start the server and fail without `dist/`. Tests that drive Chromium skip themselves when it is not installed.

If you change `app/src/style.css`, run `npm run design:css` so the boards in `docs/design` keep matching the app.

## Screens: design first

Changes to what people see go through the design canvas before code, in this repository's own `docs/design` (Easel is designed in Easel):

1. **Proposal.** Add boards for the change to `docs/design/screens/` (one HTML file per screen, placed in `docs/design/board.json`; `npm start -- --dir docs/design` opens them). Show the current screen next to the proposal, in English and Korean, at the widths that matter.
2. **Approval.** Open the pull request with captures of the boards and wait for the maintainer's go-ahead on the direction.
3. **Build.** Implement it.
4. **As built.** Add captures of the finished screens next to the proposal on the board, and put before/after images in the pull request. Captures for a pull request go in `docs/pr/<branch>/`.

Copy, layout and colour changes count as screen changes. Pure fixes that restore the designed behaviour do not need a proposal, but do need a before/after capture.

## Commits and pull requests

- Branch from `main` with a short English name (`cloud-upload-retry`, `fix-export-fonts`).
- Commit titles are imperative and say what changes: `Add owner route for a canvas's sealed manifest`. A surface prefix is fine when it helps (`Cloud: …`). The body says why and anything a reviewer should know.
- One concern per commit; split design boards, captures and code into separate commits.
- Pull requests are merged with a merge commit. Fill in the template: what changed, how you verified it, captures for screen changes.
- Keep the package small: anything new under `bin/`, `server/` or `dist/` ships to npm (see `files` in `package.json`); `npm pack --dry-run` shows the list.

## Translations

All UI text lives in string tables, never inline: `app/src/strings.ts` (the app), `cloud/src/i18n.mjs` (Cloud pages) and `app/live/shell/` (the link page). English is the source. When you add or change a string, add it in every language on that surface; `npm run i18n:check` and `npm run typecheck` fail otherwise. If you cannot write the Korean, say so in the pull request and the maintainer will add it.

To add a language, see [docs/dev/translations.md](docs/dev/translations.md): it explains where each surface's strings are, the planned one-file-per-locale layout and what a new locale needs today.

## Repository map

See [What's in this repo](README.md#whats-in-this-repo) in the README. Background: [docs/dev/PLAN.md](docs/dev/PLAN.md) (the original plan) and [tasks.md](tasks.md) (the work log).

## Licence

By contributing you agree that your contribution is licensed under the [MIT licence](LICENSE).
