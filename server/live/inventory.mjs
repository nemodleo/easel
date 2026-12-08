// AI-generated with Claude Code, 2026-12-05, reviewed by Hyun Park
// Every app route, classified for live share. "view"/"comment": a guest with that link gets a guest version of it (dispatch.mjs
// GUEST_ROUTES must implement exactly these). "later": a guest may get it in a later stage (editing). "owner": never reaches a
// guest. test/live-inventory.test.mjs fails when the server has a route this table does not name, so a new route is a decision.
// Edit links add guest-only routes under /api/guest/ (dispatch.mjs GUEST_ROUTES, role "edit"): they are not app routes, so not here.
// Static files (screens/**, assets/**, a board's root paths) are served by dispatch.mjs staticFile, not by this table.
export const INVENTORY = {
  // index.mjs
  "GET /api/update": "owner",
  "POST /api/update": "owner",
  "GET /api/health": "owner", // dir, root, pid
  "GET /api/projects": "owner",
  "GET /api/board": "view", // guest version: no dir, no screens path
  "GET /api/file": "later",
  // routes.mjs
  "POST /api/edit": "owner", // guests with the edit link use their own routes instead (/api/guest/*, dispatch.mjs and guestEdit.mjs)
  "POST /api/undo": "owner",
  "POST /api/redo": "owner",
  "GET /api/thumb": "later", // renders with a headless browser on the owner's machine
  "GET /api/assets": "later",
  "POST /api/assets": "owner",
  "GET /api/element": "later",
  "GET /api/file-hash": "later",
  "GET /api/outline": "later",
  "GET /api/selection": "owner", // the owner's selection for AI
  "PUT /api/selection": "owner",
  "GET /api/comments": "view", // guest version: no requests for AI
  "POST /api/comments": "comment", // guest version: add and reply, author set by the owner's side, never for AI
  "POST /api/screenshot": "owner",
  "POST /api/place": "owner",
  // boards.mjs
  "PUT /api/board": "owner",
  "POST /api/boards/create": "owner",
  "GET /api/boards/templates": "owner",
  "POST /api/boards/delete": "owner",
  "POST /api/boards/duplicate": "owner",
  "GET /api/boards/refs": "owner",
  "POST /api/boards/rename": "owner",
  "POST /api/history/undo": "owner",
  "POST /api/history/redo": "owner",
  "GET /api/history": "owner",
  "POST /api/notes": "owner",
  "POST /api/pages": "owner",
  // forks.mjs
  "GET /api/boards/occupancy": "later",
  "POST /api/boards/write": "owner",
  "POST /api/boards/claim": "owner",
  "POST /api/boards/release": "owner",
  "POST /api/boards/use": "owner",
  "POST /api/boards/keep": "owner",
  // activity.mjs
  "GET /api/activity": "owner",
  "POST /api/history/goto": "owner",
  "POST /api/history/undo-steps": "owner",
  "GET /api/history/step-file": "owner",
  // chat.mjs: local AI agents
  "POST /api/chat": "owner",
  "POST /api/chat/cancel": "owner",
  "GET /api/chat": "owner",
  "POST /api/chat/permission": "owner",
  "GET /api/chat/permission": "owner",
  "POST /api/chat/permission/answer": "owner",
  "POST /api/chat/revert": "owner",
  "POST /api/chat/undo-run": "owner",
  "POST /api/chat/redo-run": "owner",
  "GET /api/chat/runs": "owner",
  "GET /api/chat/run-file": "owner",
  "GET /api/agents": "owner",
  "POST /api/agents/custom": "owner",
  "POST /api/refs": "owner",
  "PUT /api/context": "owner",
  "PUT /api/errors": "owner",
  "GET /api/errors": "owner",
  // requests.mjs
  "POST /api/agents/hello": "owner",
  "POST /api/agents/bye": "owner",
  "GET /api/agents/connected": "owner",
  "GET /api/requests/settings": "owner",
  "POST /api/requests/settings": "owner",
  "GET /api/requests": "owner",
  "POST /api/requests": "owner",
  "POST /api/pick/resolve": "owner",
  // tokens.mjs
  "GET /api/tokens": "later",
  "PUT /api/tokens": "owner",
  "GET /api/lint": "owner",
  // snapshot.mjs
  "GET /api/me": "owner", // git user.name
  "GET /api/snapshots": "owner",
  "POST /api/snapshot": "owner",
  // export.mjs
  "GET /api/export": "owner",
  "POST /api/export": "owner",
  "POST /api/export/estimate": "owner",
  "POST /api/export/reveal": "owner",
  // live share itself (server/live/routes.mjs)
  "GET /api/live": "owner",
  "POST /api/live/start": "owner",
  "POST /api/live/stop": "owner",
  "POST /api/live/rotate": "owner",
  "POST /api/live/owner": "owner",
  "POST /api/live/edit": "owner",
  "POST /api/live/undo-guest": "owner",
  // Easel Cloud (server/cloud/routes.mjs): the owner's account, upload and link keys; never a guest's (cloud guests read from the cloud)
  "GET /api/cloud": "owner",
  "POST /api/cloud/refresh": "owner",
  "POST /api/cloud/signin": "owner",
  "POST /api/cloud/signin/cancel": "owner",
  "POST /api/cloud/signout": "owner",
  "POST /api/cloud/request": "owner",
  "POST /api/cloud/upload": "owner",
  "POST /api/cloud/auto": "owner",
  "POST /api/cloud/takedown": "owner",
  "POST /api/cloud/restore": "owner",
  "POST /api/cloud/delete": "owner",
  "POST /api/cloud/rotate": "owner",
  "POST /api/cloud/pull": "owner",
  "POST /api/cloud/dashboard": "owner",
  "POST /api/cloud/estimate": "owner",
};
