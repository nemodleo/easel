# Easel MCP tools

The `easel` MCP server (`npx -y -p easel-canvas easel-mcp`) finds the canvas running for the folder the agent works in (each canvas registers itself in `~/.easel/servers/`). Every tool talks to that canvas; when none is running, the call fails with `Easel is not running for this project` (run `npx -y easel-canvas@latest up`, then call again). File names are relative to the screens folder, e.g. `home.html`.

## See

| Tool | Arguments | Returns / does |
| --- | --- | --- |
| `list_boards` | `page?` | `dir` (screens folder, relative to the project), `pages`, `boards` (file, title, x, y, w, h, page, `editing` = who is writing it now, `origin` for a variant or fork), `missingFiles` |
| `read_board` | `file` | The board's HTML exactly as stored |
| `get_selection` | none | What the person is looking at: `selection` (clicked element: file, `path` like `0/2/1`, tag, text, outerHTML up to 4 KB, computed styles), `mode` (canvas, edit, focus, play), `page`, `visibleArtboards`, `selectedArtboards`, `dirty`, recent `edits`, `erroredArtboards`, `firstError`. Call it first for "fix this" / "이거 고쳐" style messages |
| `screenshot` | `file`, `path?` | PNG of the board or one element, returned inline, saved under `<design folder>/.easel/screenshots/`. Needs Playwright's Chromium (`npx playwright install chromium`); if it is missing, say so and rely on `check_tokens` / `list_errors` |
| `list_errors` | none | Boards with script errors, failed images, missing files, and the first error |
| `get_tokens` | none | `tokens.json`: colours per theme, font sizes, weights, radii, spacing, fonts, minimum tap target. `registered: false` when the project has none: keep to the file's existing styles |
| `check_tokens` | `file?` | Off-token colours, font sizes, weights, radii, and spacing not a multiple of 4, per file (all screens when `file` is omitted). `registered: false` means there is nothing to check against |

## Write

| Tool | Arguments | Returns / does |
| --- | --- | --- |
| `claim_board` | `file` | Call before editing an existing board with your own file tools. Returns `{ file, forked, message }`: edit the returned `file`. When another agent is editing the board, that is a fork beside it (`forked: true`) |
| `write_board` | `file`, `html` | Writes the whole board through Easel (also creates a new file, which is then placed on the canvas). Same fork rule as `claim_board`; keep writing to the file it names |
| `create_board` | `file?`, `title?`, `template?` (`blank`, `mobile` 390×844, `desktop` 1440×900, `doc`), `x?`, `y?`, `w?`, `h?`, `page?` | New board from a template, placed on the canvas; edit the file afterwards |
| `place_board` | `file`, `x?`, `y?`, `title?`, `page?` | Sets a board's position, title and page in `board.json` |

Boards you claimed or wrote are released when your MCP session ends.

## Talk

| Tool | Arguments | Returns / does |
| --- | --- | --- |
| `list_comments` | `file?`, `unresolved?`, `for_agent?` | Comments (`docs/design/comments.json`) for one board or all, optionally only unresolved ones, or only the ones marked For AI (requests) |
| `add_comment` | `file`, `text`, `path?`, `author?` | Comment on a board or an element; the author defaults to your agent's name |
| `reply_comment` | `id`, `text`, `resolve?`, `author?` | Reply, and with `resolve: true` also resolve |
| `resolve_comment` | `id`, `resolved?` | Resolve (or reopen with `resolved: false`) |

## Requests from the canvas

When the person sends AI requests to "the agent you're talking to", each request is a comment marked For AI that waits on the canvas until an agent takes it.

| Tool | Arguments | Returns / does |
| --- | --- | --- |
| `list_requests` | none | Waiting and taken requests. Each waiting one meant for you comes with the context block Easel's own chat would send (target file, element path and source excerpt, issues, token rules). Requests taken by another agent, or addressed to one, are marked to skip |
| `take_request` | `id` | Takes one request, atomically: a second agent gets `Already taken by …`, a request for another agent is refused. Also claims its board and returns it with the context. Change the board only through `write_board`; no file-editing tools |
| `finish_request` | `id`, `status` (`done` or `failed`), `reply` | Done: the reply is added to the comment and it is resolved; the canvas shows the changed board and its Undo. Failed: the reply says why; the person can send it again or use Easel's chat |
| `resolve_pick` | `html?`, `selector?`, `text?` | An element the person picked on the Easel page with your host's picker (or a pasted snippet, a selector, visible text) → board `file`, element `path`, `outerHTML`. Easel's board frame carries `data-easel-file` and, while something is selected, `data-easel-path`. With no arguments: what is selected in Easel now |

## Arrange

| Tool | Arguments | Returns / does |
| --- | --- | --- |
| `list_notes` | `page?` | Canvas notes (titles and sticky notes) |
| `add_note` | `kind` (`title` or `sticky`), `text`, `x`, `y`, `w?`, `page?` | Adds a note, e.g. a title above a row of variants |
| `update_note` | `id`, `text?`, `x?`, `y?`, `w?`, `page?`, `color?`, `size?`, `bold?`, `italic?` | Edits a note |
| `delete_note` | `id` | Deletes a note (the person can undo it) |
| `list_pages` | none | Canvas pages; the first is the default |
| `manage_page` | `action` (`add`, `rename`, `delete`, `move`), `id?`, `name?`, `index?` | Manages pages; a deleted page's items move to the first page |
| `save_snapshot` | `message?` | Commits only the design folder to git (or copies it to `.easel/snapshots/` outside git). Only when the person asks to save |

Everything an agent changes lands in the canvas's undo history, tagged with the agent's name, so the person can take it back.
