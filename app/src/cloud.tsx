// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Easel Cloud in the Share popover, between live share and export (boards: cloud-popover, cloud-states). What the owner's Easel reports
// (GET /api/cloud, refreshed on { type: "cloud" }): signed out, signing in, sign-in failed, offline, a Free account (locked, Request
// Cloud), Cloud with nothing uploaded (estimate and usage first), at a limit, uploading, failed or offline, uploaded (link, when,
// views, new comments, re-upload on save, Upload now, New links, Take down), and down (by the owner, the operator or the plan).
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { api } from "./api";
import { Icon } from "./icons";
import { lang, strings } from "./strings";
import { useToast } from "./ui";

type Account = {
  email: string;
  plan: "free" | "cloud";
  planUntil: number | null;
  requestedAt: number | null;
  usage: { canvases: number; bytes: number };
  limits: { canvases: number; canvasBytes: number; accountBytes: number };
};
type Canvas = {
  id: string;
  name: string;
  status: "open" | "down";
  downBy: "owner" | "admin" | "plan" | null;
  downKind: string | null;
  downAt: number | null;
  deleteAt: number | null;
  bytes: number;
  boards: number;
  updatedAt: number | null;
  uploaded: boolean;
  views7: number;
  comments: number;
};
type Upload = { phase: "idle" | "uploading" | "failed"; sent: number; total: number; error: string | null; why: string | null; detail?: { bytes?: number; limit?: number; biggest?: { name: string; bytes: number } } | null; at: number | null };
export type CloudState = {
  /** The cloud's address (its /terms and /privacy pages) */
  api?: string;
  status: "signed-out" | "signing-in" | "signin-failed" | "ready" | "offline";
  signInUrl: string | null;
  email: string | null;
  account: Account | null;
  canvas: Canvas | null;
  links: { view: string; comment: string } | null;
  auto: boolean;
  upload: Upload;
  contact: string | null;
};
type Estimate = { boards: number; bytes: number; biggest: { name: string; bytes: number } };

const OFF: CloudState = { status: "signed-out", signInUrl: null, email: null, account: null, canvas: null, links: null, auto: true, upload: { phase: "idle", sent: 0, total: 0, error: null, why: null, at: null }, contact: null };
let state: CloudState | null = null;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
const set = (s: CloudState) => {
  state = s;
  subs.forEach((f) => f());
};
export const refreshCloud = () =>
  api.get<CloudState>("/api/cloud").then(set, () => {
    /* an older server: no cloud */
  });
/** App events: the cloud state changed (sign-in finished, upload progress, a pull) */
export function cloudEvent(e: { type: string }) {
  if (e.type === "cloud" || e.type === "hello") void refreshCloud();
}
const useCloud = () => useSyncExternalStore(subscribe, () => state, () => state);

/** Sizes as the boards write them: 156 KB, 18.4 MB, 2 GB */
const formatBytes = (n: number) => (n >= 1073741824 ? `${+(n / 1073741824).toFixed(1)} GB` : n >= 1048576 ? `${+(n / 1048576).toFixed(1)} MB` : n <= 0 ? "0 KB" : `${Math.max(1, Math.round(n / 1024))} KB`);
const day = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleDateString(lang === "ko" ? "ko-KR" : "en-US", { month: lang === "ko" ? "long" : "short", day: "numeric" }) : "—");
const ago = (ms: number | null | undefined) => strings.activity.agoLong(Date.now() - (ms ?? Date.now()));

export function CloudSection({ owner }: { owner: string }) {
  const cloud = useCloud() ?? OFF;
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [role, setRole] = useState<"view" | "comment">("comment");
  const [autoFirst, setAutoFirst] = useState(true);
  const [est, setEst] = useState<Estimate | null>(null);
  const [askDelete, setAskDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = strings.cloud;

  // Fresh numbers each time the popover opens (views, new comments, a plan changed elsewhere)
  useEffect(() => {
    void api.post<CloudState>("/api/cloud/refresh", {}).then(set, () => void refreshCloud());
  }, []);
  const acc = cloud.account;
  const c = cloud.canvas;
  const needsEstimate = cloud.status === "ready" && acc?.plan === "cloud" && !c?.uploaded;
  useEffect(() => {
    if (needsEstimate && !est) void api.post<Estimate>("/api/cloud/estimate", {}).then(setEst, () => {});
  }, [needsEstimate, est]);

  const act = async (name: string, path: string, body: unknown = {}) => {
    if (busy) return;
    setBusy(name);
    setError(null);
    try {
      const s = await api.post<CloudState>(`/api/cloud/${path}`, body);
      if (s && "status" in s) set(s);
    } catch (e) {
      setError((e as Error).message);
      void refreshCloud();
    } finally {
      setBusy(null);
    }
  };
  const openDashboard = async () => {
    // Opened now (inside the click), pointed at the address once Easel has it: the link keys ride in the fragment, never the server
    const w = window.open("about:blank", "_blank");
    try {
      const { url } = await api.post<{ url: string }>("/api/cloud/dashboard", {});
      if (w) {
        w.opener = null;
        w.location.href = url;
      } else window.open(url, "_blank", "noopener");
    } catch (e) {
      w?.close();
      setError((e as Error).message);
    }
  };
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast({ tone: "ok", text: t.copied });
    } catch {
      toast({ tone: "error", text: t.copyFailed });
    }
  };

  const head = (right?: ReactNode) => (
    <div className="cloud-head">
      <h4>
        <Icon name="cloud" />
        {t.title}
      </h4>
      {right}
    </div>
  );
  const who = (acc: Account) => (
    <div className="cloud-who">
      <span className="cloud-email">{acc.email}</span>
      <span className={`cloud-plan ${acc.plan === "cloud" ? "on" : ""}`}>{acc.plan === "cloud" ? t.planCloud : t.planFree}</span>
      <span className="cloud-sp" />
      {acc.plan === "cloud" ? (
        <button className="cloud-link" onClick={() => void openDashboard()}>
          {t.dashboard}
        </button>
      ) : (
        <button className="cloud-link" onClick={() => void act("signout", "signout")}>
          {t.signOut}
        </button>
      )}
    </div>
  );
  const err = error && (
    <p className="cloud-err" role="alert">
      <Icon name="warn" size={16} />
      <span>{error}</span>
    </p>
  );
  const primary = (label: string, onClick: () => void, o: { disabled?: boolean; name?: string } = {}) => (
    <button className="btn cloud-primary" disabled={o.disabled} aria-busy={!!o.name && busy === o.name} onClick={onClick}>
      {label}
    </button>
  );
  const autoSwitch = (on: boolean, onToggle: () => void) => (
    <label className="oc-sw cloud-auto">
      <button type="button" role="switch" aria-checked={on} className={`switch ${on ? "on" : ""}`} onClick={onToggle} />
      <span>{t.auto}</span>
    </label>
  );
  const wrap = (cls: string, kids: ReactNode) => (
    <section className={`cloud-sec ${cls}`} aria-label={t.title}>
      {kids}
    </section>
  );

  // ---- before an account
  if (cloud.status === "signed-out" || cloud.status === "signing-in" || cloud.status === "signin-failed" || (cloud.status === "offline" && !acc)) {
    // Before Google: signing in accepts Easel Cloud's terms (the account records the version) and acknowledges its privacy policy
    const consent = cloud.api ? (
      <p className="cloud-note cloud-consent">
        {t
          .consent("\u0001", "\u0002")
          .split(/([\u0001\u0002])/)
          .map((part, i) =>
            part === "\u0001" ? (
              <a key={i} className="cloud-link" href={`${cloud.api}/terms`} target="_blank" rel="noreferrer">
                {t.termsLink}
              </a>
            ) : part === "\u0002" ? (
              <a key={i} className="cloud-link" href={`${cloud.api}/privacy`} target="_blank" rel="noreferrer">
                {t.privacyLink}
              </a>
            ) : (
              part
            ),
          )}
      </p>
    ) : null;
    if (cloud.status === "signing-in")
      return wrap(
        "",
        <>
          {head()}
          <p className="cloud-note">{t.signingInNote}</p>
          {primary(t.signingIn, () => {}, { disabled: true })}
          <p className="cloud-note">
            {cloud.signInUrl && (
              <a className="cloud-link" href={cloud.signInUrl} target="_blank" rel="noreferrer">
                {t.openAgain}
              </a>
            )}{" "}
            <button className="cloud-link" onClick={() => void act("cancel", "signin/cancel")}>
              {t.cancel}
            </button>
          </p>
        </>,
      );
    if (cloud.status === "signin-failed")
      return wrap(
        "",
        <>
          {head()}
          <p className="cloud-note cloud-strong">{t.signInFailed}</p>
          {primary(t.retry, () => void act("signin", "signin"), { name: "signin" })}
          {consent}
        </>,
      );
    if (cloud.status === "offline")
      return wrap(
        "",
        <>
          {head(<span className="cloud-right">{t.offline}</span>)}
          <p className="cloud-note cloud-strong">{t.offlineNote}</p>
          {primary(t.retry, () => void act("refresh", "refresh"), { name: "refresh" })}
        </>,
      );
    return wrap(
      "",
      <>
        {head()}
        <p className="cloud-note">{t.intro}</p>
        {primary(t.upload, () => void act("signin", "signin"), { name: "signin" })}
        <p className="cloud-note">{t.signInNote}</p>
        {consent}
        {err}
      </>,
    );
  }
  if (!acc) return null;

  // ---- a Free account: locked, with the reason; Request Cloud
  if (acc.plan !== "cloud" && !(c && c.status === "down" && c.downBy !== "plan")) {
    const paused = c?.status === "down" && c.downBy === "plan";
    return wrap(
      "",
      <>
        {head(paused ? <span className="cloud-right">{t.down}</span> : undefined)}
        {who(acc)}
        {paused && (
          <p className="cloud-banner">
            <span className="cloud-dot" aria-hidden="true" />
            <span>
              {t.downPlan(day(c.deleteAt))}{" "}
              <button className="cloud-link" onClick={() => void openDashboard()}>
                {t.dashboard}
              </button>
            </span>
          </p>
        )}
        <p className="cloud-locked">
          <Icon name="lock" size={16} />
          <span>{t.locked}</span>
        </p>
        {acc.requestedAt ? <p className="cloud-requested">{t.requested(day(acc.requestedAt))}</p> : primary(t.request, () => void act("request", "request"), { name: "request" })}
        <p className="cloud-note">{t.liveFree}</p>
        {err}
      </>,
    );
  }

  const u = cloud.upload;
  const failed = u.phase === "failed";
  const offline = failed && u.why === "offline";
  const tooBig =
    (failed && u.why === "canvas" && u.detail?.bytes ? { bytes: u.detail.bytes, biggest: u.detail.biggest } : null) ??
    (!c?.uploaded && est && est.bytes > acc.limits.canvasBytes ? { bytes: est.bytes, biggest: est.biggest } : null);
  const countFull = !c && acc.usage.canvases >= acc.limits.canvases;
  const storageFull = failed && u.why === "account";
  const failLine = failed && !offline && !tooBig && !storageFull && u.why !== "count" && <p className="cloud-err" role="alert"><Icon name="warn" size={16} /><span>{t.failed(u.error ?? "")}</span></p>;

  // ---- uploading
  if (u.phase === "uploading") {
    const pct = u.total ? Math.min(100, Math.round((u.sent / u.total) * 100)) : 0;
    return wrap(
      "",
      <>
        {head(<span className="cloud-right">{u.total ? `${pct}%` : ""}</span>)}
        <p className="cloud-note cloud-strong">{u.total ? t.uploadingBytes(formatBytes(u.sent), formatBytes(u.total)) : t.preparing}</p>
        <div className="cloud-bar" role="progressbar" aria-label={t.uploading} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <span style={{ width: `${pct}%` }} />
        </div>
        <p className="cloud-note">{t.uploadingNote}</p>
      </>,
    );
  }

  // ---- offline after a failed upload
  if (offline)
    return wrap(
      "",
      <>
        {head(<span className="cloud-right">{t.offline}</span>)}
        <p className="cloud-note cloud-strong">{t.offlineFailed}</p>
        {c?.uploaded && (
          <p className="cloud-note">
            {t.offlineKeeps(ago(c.updatedAt))} {cloud.auto ? t.offlineAuto : ""}
          </p>
        )}
        {primary(t.retry, () => void act("upload", "upload", { owner }), { name: "upload" })}
      </>,
    );

  // ---- down: by the owner (reopen or delete), the operator (reason, date, contact), or the plan
  if (c && c.status === "down") {
    return wrap(
      "down",
      <>
        {head(<span className="cloud-right">{t.down}</span>)}
        {who(acc)}
        {c.downBy === "admin" ? (
          <>
            <p className="cloud-note cloud-strong">{t.downAdmin}</p>
            <p className="cloud-note">
              {t.downAdminWhy(t.reasons[c.downKind ?? "other"] ?? t.reasons.other, day(c.downAt), day(c.deleteAt))} {cloud.contact ? t.downAdminAppeal(cloud.contact) : ""}
            </p>
          </>
        ) : c.downBy === "plan" ? (
          <p className="cloud-note cloud-strong">{t.downPlan(day(c.deleteAt))}</p>
        ) : (
          <>
            <p className="cloud-note cloud-strong">{t.downOwner(day(c.deleteAt))}</p>
            <div className="cloud-acts">
              <button className="btn" aria-busy={busy === "restore"} onClick={() => void act("restore", "restore")}>
                {t.restore}
              </button>
              <span className="cloud-sp" />
              <button className="btn cloud-danger" onClick={() => setAskDelete(true)}>
                {t.deleteNow}
              </button>
            </div>
          </>
        )}
        {askDelete && <DeleteAsk busy={busy === "delete"} onCancel={() => setAskDelete(false)} onOk={async () => (await act("delete", "delete"), setAskDelete(false))} />}
        {err}
      </>,
    );
  }

  // ---- Cloud, nothing uploaded for this folder yet (or a first upload that failed)
  if (!c?.uploaded) {
    return wrap(
      "",
      <>
        {head(countFull ? <span className="cloud-right">{t.usage(acc.usage.canvases, acc.limits.canvases)}</span> : undefined)}
        {who(acc)}
        {countFull ? (
          <p className="cloud-note cloud-strong">{t.countFull(acc.limits.canvases)}</p>
        ) : tooBig ? (
          <p className="cloud-note cloud-strong">
            {t.tooBig(formatBytes(tooBig.bytes), formatBytes(acc.limits.canvasBytes))}
            {tooBig.biggest?.name ? t.biggest(tooBig.biggest.name, formatBytes(tooBig.biggest.bytes)) : ""}
          </p>
        ) : storageFull ? (
          <p className="cloud-note cloud-strong">{t.storageFull(formatBytes(acc.limits.accountBytes))}</p>
        ) : (
          <>
            <p className="cloud-note cloud-strong">
              {t.notYet} {est ? t.estimate(est.boards, formatBytes(est.bytes)) : t.measuring}
            </p>
            <p className="cloud-note cloud-usage">
              <span>{t.usage(acc.usage.canvases, acc.limits.canvases)}</span>
              <span>{t.used(formatBytes(acc.usage.bytes), formatBytes(acc.limits.accountBytes))}</span>
            </p>
            {autoSwitch(autoFirst, () => setAutoFirst((v) => !v))}
          </>
        )}
        {failLine}
        <div className="cloud-acts">
          {primary(t.upload, () => void act("upload", "upload", { owner, auto: autoFirst }), { disabled: countFull || !!tooBig, name: "upload" })}
          {(countFull || storageFull) && (
            <button className="cloud-link" onClick={() => void openDashboard()}>
              {t.openDashboard}
            </button>
          )}
        </div>
        {err}
      </>,
    );
  }

  // ---- uploaded: the link, when, views, new comments, re-upload on save, Upload now, New links, Take down
  const url = cloud.links?.[role] ?? "";
  const roleName = role === "view" ? t.roleView : t.roleComment;
  return wrap(
    "on",
    <>
      {head(<span className="cloud-right">{t.uploaded}</span>)}
      {who(acc)}
      <div className="live-role cloud-role">
        <span>{t.linkOpensAs}</span>
        <div className="oc-seg" role="radiogroup" aria-label={t.linkOpensAs}>
          {(["view", "comment"] as const).map((r) => (
            <button key={r} role="radio" aria-checked={role === r} className={role === r ? "on" : ""} onClick={() => setRole(r)}>
              {r === "view" ? t.roleView : t.roleComment}
            </button>
          ))}
        </div>
      </div>
      <div className="live-link">
        <input readOnly value={url} title={t.keyNote} aria-label={t.linkAria(roleName)} onFocus={(e) => e.currentTarget.select()} />
        <button className="btn live-copy" disabled={!url} onClick={() => void copy(url)}>
          <Icon name="link" size={16} />
          {t.copy}
        </button>
      </div>
      <p className="cloud-meta">
        <span>{t.uploadedAgo(ago(c.updatedAt))}</span>
        <span>{formatBytes(c.bytes)}</span>
        <span title={t.viewsTitle}>{t.views(c.views7)}</span>
        {c.comments > 0 && (
          <strong title={t.newCommentsTitle}>{t.newComments(c.comments)}</strong>
        )}
      </p>
      {autoSwitch(cloud.auto, () => void act("auto", "auto", { on: !cloud.auto }))}
      {failLine}
      {storageFull && <p className="cloud-err" role="alert"><Icon name="warn" size={16} /><span>{t.storageFull(formatBytes(acc.limits.accountBytes))}</span></p>}
      {tooBig && (
        <p className="cloud-err" role="alert">
          <Icon name="warn" size={16} />
          <span>
            {t.tooBig(formatBytes(tooBig.bytes), formatBytes(acc.limits.canvasBytes))}
            {tooBig.biggest?.name ? t.biggest(tooBig.biggest.name, formatBytes(tooBig.biggest.bytes)) : ""}
          </span>
        </p>
      )}
      <div className="cloud-acts">
        <button className="btn" aria-busy={busy === "upload"} onClick={() => void act("upload", "upload", { owner })}>
          {t.uploadNow}
        </button>
        <button className="btn" title={t.rotateTitle} aria-busy={busy === "rotate"} onClick={() => void act("rotate", "rotate", { owner })}>
          {t.rotate}
        </button>
        <span className="cloud-sp" />
        <button className="btn cloud-danger" title={t.takeDownTitle} aria-busy={busy === "takedown"} onClick={() => void act("takedown", "takedown")}>
          {t.takeDown}
        </button>
      </div>
      <p className="cloud-note">{t.openNote}</p>
      {err}
    </>,
  );
}

function DeleteAsk({ busy, onCancel, onOk }: { busy: boolean; onCancel: () => void; onOk: () => void }) {
  return (
    <div className="cloud-ask" role="alertdialog" aria-label={strings.cloud.deleteNow}>
      <p>{strings.cloud.deleteAsk}</p>
      <div className="cloud-acts">
        <span className="cloud-sp" />
        <button className="btn" onClick={onCancel}>
          {strings.cloud.cancel}
        </button>
        <button className="btn cloud-danger-fill" aria-busy={busy} onClick={onOk}>
          {strings.cloud.deleteOk}
        </button>
      </div>
    </div>
  );
}
