// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// State changes of plans and canvases (decision g), in one place so the API, the dashboard, the admin pages and the scheduled job
// all do the same thing:
//   open ──owner take down / admin takedown / plan lowered or expired──▶ down (links paused at once, data kept 30 days)
//   down ──restore (owner: own take-down; admin: any; plan raised: plan pauses)──▶ open
//   down past delete_at, "Delete now", account deletion ──▶ gone (R2 objects and D1 rows removed)
import { DAY, KEEP_MS, RECORD_MS, audit, now } from "./util.mjs";
import { mail } from "./mail.mjs";

/** Every R2 object under a prefix, deleted in pages of 1000 */
export async function deletePrefix(env, prefix) {
  let cursor;
  for (;;) {
    const page = await env.BLOBS.list({ prefix, cursor, limit: 1000 });
    const keys = page.objects.map((o) => o.key);
    if (keys.length) await env.BLOBS.delete(keys);
    if (!page.truncated) break;
    cursor = page.cursor;
  }
}

export async function pauseCanvas(env, c, { by, kind = null, actor, reason = null }) {
  const t = now(env);
  await env.DB.prepare("UPDATE canvases SET status = 'down', down_by = ?1, down_kind = ?2, down_at = ?3, delete_at = ?4 WHERE id = ?5").bind(by, kind, t, t + KEEP_MS, c.id).run();
  await audit(env, { actor, account: c.account_id, canvas: c.id, action: by === "admin" ? "takedown" : by === "plan" ? "pause-plan" : "take-down", detail: kind, reason });
  return { deleteAt: t + KEEP_MS };
}
export async function restoreCanvas(env, c, { actor, reason = null }) {
  await env.DB.prepare("UPDATE canvases SET status = 'open', down_by = NULL, down_kind = NULL, down_at = NULL, delete_at = NULL WHERE id = ?1").bind(c.id).run();
  await audit(env, { actor, account: c.account_id, canvas: c.id, action: "restore", reason });
}

/** The canvas, its blobs, waiting comments, views and uploads: gone */
export async function deleteCanvas(env, c, { actor, reason = null, why = "delete" }) {
  await deletePrefix(env, `c/${c.id}/`);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM comments WHERE canvas_id = ?1").bind(c.id),
    env.DB.prepare("DELETE FROM views WHERE canvas_id = ?1").bind(c.id),
    env.DB.prepare("DELETE FROM uploads WHERE canvas_id = ?1").bind(c.id),
    env.DB.prepare("DELETE FROM canvases WHERE id = ?1").bind(c.id),
  ]);
  await audit(env, { actor, account: c.account_id, canvas: c.id, action: why, reason });
}

/**
 * A plan change (admin, or expiry by the scheduled job). Lowering pauses every open canvas (kept 30 days); raising brings back the ones
 * the plan paused (an admin's or the owner's own take-down stays). until: ms or null
 */
export async function setPlan(env, account, { plan, until = null, actor, reason }) {
  const t = now(env);
  const before = account.plan;
  await env.DB.prepare("UPDATE accounts SET plan = ?1, plan_until = ?2, plan_changed_at = ?3, requested_at = CASE WHEN ?1 = 'cloud' THEN NULL ELSE requested_at END WHERE id = ?4")
    .bind(plan, plan === "cloud" ? until : null, t, account.id)
    .run();
  await audit(env, { actor, account: account.id, action: "plan", detail: { from: before, to: plan, until: plan === "cloud" ? until : null }, reason });
  let paused = 0;
  let restored = 0;
  if (plan === "free" && before !== "free") {
    const { results } = await env.DB.prepare("SELECT * FROM canvases WHERE account_id = ?1 AND status = 'open'").bind(account.id).all();
    for (const c of results) await pauseCanvas(env, c, { by: "plan", actor, reason });
    paused = results.length;
  } else if (plan === "cloud") {
    const { results } = await env.DB.prepare("SELECT * FROM canvases WHERE account_id = ?1 AND status = 'down' AND down_by = 'plan'").bind(account.id).all();
    for (const c of results) await restoreCanvas(env, c, { actor, reason });
    restored = results.length;
  }
  await mail(env, account.email, plan === "cloud" ? { kind: "plan-up", until, restored } : { kind: "plan-down", paused, keepUntil: t + KEEP_MS, expired: actor === "system" });
  return { paused, restored };
}

/** Everything of one account: canvases (blobs and rows), sessions, tokens, codes; the audit keeps the account id only */
export async function deleteAccount(env, account, { actor }) {
  const { results } = await env.DB.prepare("SELECT * FROM canvases WHERE account_id = ?1").bind(account.id).all();
  for (const c of results) await deleteCanvas(env, c, { actor, why: "delete-with-account" });
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE account_id = ?1").bind(account.id),
    env.DB.prepare("DELETE FROM tokens WHERE account_id = ?1").bind(account.id),
    env.DB.prepare("DELETE FROM app_codes WHERE account_id = ?1").bind(account.id),
    env.DB.prepare("DELETE FROM uploads WHERE account_id = ?1").bind(account.id),
    env.DB.prepare("DELETE FROM accounts WHERE id = ?1").bind(account.id),
  ]);
  await audit(env, { actor, account: account.id, action: "account-deleted" });
}

/**
 * The scheduled job (hourly): plans past their end are lowered, canvases past their 30 days are deleted, stale sign-ins, codes,
 * sessions, uploads and counters are cleared, views older than 30 days and reports and audit rows older than a year are deleted, and
 * once a day the new-comment digest goes out.
 */
export async function scheduled(env, { digestHour = Number(env.DIGEST_HOUR ?? 0) } = {}) {
  const t = now(env);
  const out = { expired: 0, deleted: 0, digests: 0 };
  const { results: ends } = await env.DB.prepare("SELECT * FROM accounts WHERE plan = 'cloud' AND plan_until IS NOT NULL AND plan_until <= ?1 LIMIT 50").bind(t).all();
  for (const a of ends) {
    await setPlan(env, a, { plan: "free", actor: "system", reason: "plan ended" });
    out.expired++;
  }
  const { results: due } = await env.DB.prepare("SELECT * FROM canvases WHERE status = 'down' AND delete_at IS NOT NULL AND delete_at <= ?1 LIMIT 50").bind(t).all();
  for (const c of due) {
    await deleteCanvas(env, c, { actor: "system", why: "deleted-after-30-days" });
    out.deleted++;
  }
  // Uploads left half-way (Easel closed mid-upload) for a day: their objects and reservation go
  const { results: stale } = await env.DB.prepare("SELECT * FROM uploads WHERE created_at < ?1 LIMIT 50").bind(t - 24 * 60 * 60 * 1000).all();
  for (const u of stale) {
    await deletePrefix(env, `c/${u.canvas_id}/${u.version}/`);
    await env.DB.prepare("DELETE FROM uploads WHERE id = ?1").bind(u.id).run();
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM logins WHERE created_at < ?1").bind(t - 60 * 60 * 1000),
    env.DB.prepare("DELETE FROM app_codes WHERE created_at < ?1").bind(t - 60 * 60 * 1000),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?1").bind(t),
    env.DB.prepare("DELETE FROM rate WHERE until < ?1").bind(t), // a counter whose window has ended
    env.DB.prepare("DELETE FROM views WHERE day < ?1").bind(Math.floor(t / 86400000) - 30),
    env.DB.prepare("DELETE FROM reports WHERE created_at < ?1").bind(t - RECORD_MS),
  ]);
  // Audit rows older than a year. The trigger checks the database's own clock; a day of margin keeps the two clocks from disagreeing
  try {
    await env.DB.prepare("DELETE FROM audit WHERE at < ?1").bind(t - RECORD_MS - DAY).run();
  } catch (e) {
    console.log("audit purge:", e?.message ?? e);
  }
  if (new Date(t).getUTCHours() === digestHour) out.digests = await digest(env, t);
  return out;
}

/** "3 new comments": counts only (the server cannot read them), once a day, to accounts that keep the mail on */
export async function digest(env, t = now(env)) {
  const { results } = await env.DB.prepare(
    "SELECT a.id, a.email, COUNT(m.id) AS n FROM accounts a JOIN canvases c ON c.account_id = a.id JOIN comments m ON m.canvas_id = c.id WHERE a.digest = 1 AND m.created_at > a.digest_at AND a.digest_at < ?1 GROUP BY a.id LIMIT 200",
  )
    .bind(t - 20 * 60 * 60 * 1000)
    .all();
  for (const r of results) {
    await mail(env, r.email, { kind: "digest", count: r.n });
    await env.DB.prepare("UPDATE accounts SET digest_at = ?1 WHERE id = ?2").bind(t, r.id).run();
  }
  return results.length;
}
