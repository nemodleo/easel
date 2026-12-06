-- AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
-- Easel Cloud, first schema. Times are milliseconds since the epoch (UTC). Every id the outside sees is random (base64url).
-- Canvas contents, comment text and guest names are never here: R2 holds ciphertext, comments.ct is ciphertext. The canvas
-- NAME is plain text (decision b as changed by the owner: the web dashboard and the admin can show it).

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,                 -- "ac_" + 16 base64url
  email TEXT NOT NULL UNIQUE,          -- lower-cased, verified by Google
  google_sub TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'cloud')),
  plan_until INTEGER,                  -- NULL: no end
  plan_changed_at INTEGER,
  requested_at INTEGER,                -- "Request Cloud" pressed and not yet answered
  digest INTEGER NOT NULL DEFAULT 1,   -- daily "new comments" mail
  digest_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  seen_at INTEGER NOT NULL
);

-- Browser sessions (dashboard, admin). id_hash = SHA-256 of the cookie value; the cookie value itself is never stored
CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_account ON sessions(account_id);

-- API tokens of a local Easel (Bearer). hash = SHA-256 of the token
CREATE TABLE tokens (
  hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  used_at INTEGER NOT NULL
);
CREATE INDEX tokens_account ON tokens(account_id);

-- A sign-in in progress (10 minutes). state is the OAuth state sent to Google; bind_hash ties it to the browser that started it
CREATE TABLE logins (
  state TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,              -- PKCE verifier for Google
  nonce TEXT NOT NULL,
  bind_hash TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('web', 'app')),
  next TEXT,                           -- web: where to go after (a local path from a fixed list)
  app_port INTEGER,                    -- app: the 127.0.0.1 port of the running Easel
  app_state TEXT,                      -- app: Easel's own state, echoed back to it
  app_challenge TEXT,                  -- app: Easel's PKCE challenge (S256) for the one-time code
  created_at INTEGER NOT NULL
);

-- One-time codes handed to the loopback callback, exchanged once for an API token (2 minutes)
CREATE TABLE app_codes (
  hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  challenge TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE canvases (
  id TEXT PRIMARY KEY,                 -- 16 base64url (96 random bits), the public id in links
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  write_hash TEXT NOT NULL,            -- SHA-256 of the comment link's write ticket
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'down')),
  down_by TEXT CHECK (down_by IN ('owner', 'admin', 'plan')),
  down_kind TEXT,                      -- admin: phishing | illegal | copyright | other
  down_at INTEGER,
  delete_at INTEGER,                   -- down: when the data goes (30 days)
  version TEXT,                        -- the current upload (NULL until the first one is committed)
  manifest INTEGER,                    -- index of the manifest file in that version
  files INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  boards INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER                   -- last committed upload
);
CREATE INDEX canvases_account ON canvases(account_id);
CREATE INDEX canvases_delete ON canvases(delete_at);

-- An upload in progress: its declared file sizes reserve quota until it is committed or replaced
CREATE TABLE uploads (
  id TEXT PRIMARY KEY,
  canvas_id TEXT NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL,
  version TEXT NOT NULL,
  sizes TEXT NOT NULL,                 -- JSON array of declared ciphertext sizes
  bytes INTEGER NOT NULL,
  done TEXT NOT NULL DEFAULT '[]',     -- JSON array of indexes stored
  boards INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX uploads_canvas ON uploads(canvas_id);

-- Guest comments waiting for the owner's Easel (ciphertext, base64url)
CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  canvas_id TEXT NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  ct TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX comments_canvas ON comments(canvas_id, created_at);

CREATE TABLE views (
  canvas_id TEXT NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  day INTEGER NOT NULL,                -- days since the epoch
  n INTEGER NOT NULL,
  PRIMARY KEY (canvas_id, day)
);

CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  canvas_id TEXT,                      -- the id from the guest page, if any (not checked against canvases: it may be gone)
  kind TEXT NOT NULL CHECK (kind IN ('phishing', 'illegal', 'copyright', 'other')),
  link TEXT,                           -- the full link the reporter chose to paste (it opens the canvas)
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'closed', 'actioned')),
  created_at INTEGER NOT NULL
);
CREATE INDEX reports_canvas ON reports(canvas_id);

-- Append-only: who, when, what, why. Accounts are named by id only (an account's deletion leaves its rows without an email)
CREATE TABLE audit (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,                 -- "admin:<email>" | "self" | "system"
  account_id TEXT,
  canvas_id TEXT,
  action TEXT NOT NULL,
  detail TEXT,
  reason TEXT
);
CREATE INDEX audit_account ON audit(account_id, seq);
CREATE INDEX audit_canvas ON audit(canvas_id, seq);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;

-- Fixed-window counters for rate limits. k is a hash (no addresses are stored)
CREATE TABLE rate (
  k TEXT PRIMARY KEY,
  win INTEGER NOT NULL,
  n INTEGER NOT NULL
);
