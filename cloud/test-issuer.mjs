// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// A stand-in for Google's sign-in, for local development and tests only (cloud/dev.mjs, test/cloud-*.test.mjs, the e2e). It speaks the
// part of OpenID Connect the Worker uses: /authorize (a page to type any email, Continue or Cancel), /token (code + PKCE verifier → an
// RS256 ID token), /jwks. Never used in production: the Worker uses it only when GOOGLE_ISSUER is set, which wrangler.toml never sets.
import http from "node:http";

const b64u = (b) => Buffer.from(b).toString("base64url");

export async function createIssuer({ issuer = "http://issuer.test", clientId = "test-client", clientSecret = "test-secret", now = () => Date.now() } = {}) {
  const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const pub = await crypto.subtle.exportKey("jwk", kp.publicKey);
  const kid = "test-key-1";
  const codes = new Map();
  const state = { issuer, clientId, clientSecret, claims: {} };

  async function sign(claims, { key = kp.privateKey, kidOverride = kid } = {}) {
    const head = b64u(JSON.stringify({ alg: "RS256", kid: kidOverride, typ: "JWT" }));
    const body = b64u(JSON.stringify(claims));
    const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${body}`)));
    return `${head}.${body}.${b64u(sig)}`;
  }
  /** The user approved: a code for these authorize parameters and this email (extra: claims to change, for negative tests) */
  function approve(params, email, extra = {}) {
    const code = b64u(crypto.getRandomValues(new Uint8Array(24)));
    codes.set(code, { params, email: email.toLowerCase(), extra });
    return code;
  }
  async function token(form) {
    const c = codes.get(form.get("code"));
    codes.delete(form.get("code"));
    if (!c) return { status: 400, body: { error: "invalid_grant" } };
    if (form.get("client_id") !== clientId || form.get("client_secret") !== clientSecret || form.get("redirect_uri") !== c.params.get("redirect_uri")) return { status: 400, body: { error: "invalid_client" } };
    const challenge = b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(form.get("code_verifier") ?? ""))));
    if (challenge !== c.params.get("code_challenge")) return { status: 400, body: { error: "invalid_grant", why: "pkce" } };
    const t = Math.floor(now() / 1000);
    const claims = { iss: issuer, aud: clientId, sub: `sub-${c.email}`, email: c.email, email_verified: true, nonce: c.params.get("nonce"), iat: t, exp: t + 3600, ...c.extra };
    return { status: 200, body: { id_token: await sign(claims), access_token: "unused", token_type: "Bearer" } };
  }
  const jwks = () => ({ keys: [{ ...pub, kid, alg: "RS256", use: "sig" }] });
  return { ...state, approve, token, jwks, sign, kid };
}

/** The issuer as an HTTP server on 127.0.0.1 (dev and e2e). Returns { url, issuer, close } */
export async function startIssuer({ port = 0, clientId = "test-client", clientSecret = "test-secret" } = {}) {
  let iss;
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const send = (status, body, type = "application/json") => {
      res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
      res.end(type === "application/json" ? JSON.stringify(body) : body);
    };
    const read = async () => {
      let s = "";
      for await (const c of req) s += c;
      return new URLSearchParams(s);
    };
    if (url.pathname === "/authorize" && req.method === "GET") {
      const q = url.searchParams;
      const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
      return send(
        200,
        `<!doctype html><meta charset="utf-8"><title>Test sign-in</title><body style="font:15px sans-serif;padding:40px"><h1>Test sign-in (not Google)</h1><form method="post" action="/authorize"><input type="hidden" name="q" value="${esc(q.toString())}"><label>Email <input name="email" id="email" value="${esc(q.get("login_hint") ?? "")}"></label> <button name="go" value="ok" id="continue">Continue</button> <button name="go" value="cancel" id="cancel">Cancel</button></form>`,
        "text/html; charset=utf-8",
      );
    }
    if (url.pathname === "/authorize" && req.method === "POST") {
      const f = await read();
      const q = new URLSearchParams(f.get("q") ?? "");
      const back = new URL(q.get("redirect_uri"));
      if (f.get("go") === "cancel") back.search = new URLSearchParams({ error: "access_denied", state: q.get("state") }).toString();
      else back.search = new URLSearchParams({ code: iss.approve(q, f.get("email") || "user@example.com"), state: q.get("state") }).toString();
      res.writeHead(302, { Location: back.toString() });
      return res.end();
    }
    if (url.pathname === "/token" && req.method === "POST") {
      const r = await iss.token(await read());
      return send(r.status, r.body);
    }
    if (url.pathname === "/jwks") return send(200, iss.jwks());
    send(404, { error: "not found" });
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  iss = await createIssuer({ issuer: url, clientId, clientSecret });
  return { url, issuer: iss, vars: { GOOGLE_ISSUER: url, GOOGLE_AUTH_URL: `${url}/authorize`, GOOGLE_TOKEN_URL: `${url}/token`, GOOGLE_JWKS_URL: `${url}/jwks`, GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret }, close: () => new Promise((r) => server.close(r)) };
}
