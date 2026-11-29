---
description: Handle the AI requests waiting on the Easel canvas (comments marked For AI) for this agent
argument-hint: "[request id]"
---

Handle the requests the person left on the Easel canvas for you, following the `easel` skill (load it if it is not loaded yet).

Request: $ARGUMENTS

1. `list_requests`. If none is waiting for you, say so in one line and stop. If an id was given above, handle only that one.
2. For each waiting request meant for you, in order:
   1. `take_request` with its id. If it says `Already taken by …` or that it is for another agent, skip it.
   2. Change the board only through `write_board`: `read_board` and `get_tokens` first, then send the whole HTML, doing only what the request asks at its target (the element path in its context). Do not use file-editing tools.
   3. `check_tokens` for that file and `screenshot` the board (or the element); fix what is wrong.
   4. `finish_request` with `done` and a one-line reply saying what changed. If you cannot do it, `finish_request` with `failed` and the reason; never leave a taken request unfinished.
3. Reply in chat with one line per request: what changed, on which board. The person can undo each change from the board's activity tag.
