// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// Mail behind one small interface (decision j): mail(env, to, message). MAIL_PROVIDER picks the sender:
//   "console" (default, and what tests and local dev use): nothing leaves the Worker; one line goes to the log (no addresses in full)
//   "resend": Resend's HTTP API with RESEND_API_KEY and MAIL_FROM (servicekit mail: without a key, it does not send and only logs)
// Unit tests may pass env.__mailSink (an array) to see what would be sent. The layout follows servicekit's mail frame: name chip,
// title, short paragraphs, one button, rule, footer. Messages never carry canvas contents or comment text (the server has none).
import { esc } from "./util.mjs";

const dateKo = (t) => new Date(t).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
const REASON_KO = { phishing: "피싱·사칭", illegal: "불법", copyright: "저작권", other: "기타" };

/** Subject, title, paragraphs and the button, per kind */
export function compose(env, m) {
  const site = String(env.PUBLIC_URL ?? "https://cloud.easel.d-t-it.com");
  const contact = env.CONTACT ?? "hello@d-t-it.com";
  const dash = { label: "대시보드 열기", url: `${site}/dashboard` };
  switch (m.kind) {
    case "plan-up":
      return { subject: "Easel Cloud가 열렸어요", title: "Easel Cloud가 열렸어요", body: [m.until ? `${dateKo(m.until)}까지 항상 열린 링크를 쓸 수 있어요.` : "항상 열린 링크를 쓸 수 있어요.", ...(m.restored ? [`멈춰 있던 캔버스 ${m.restored}개도 다시 열렸어요.`] : []), "Easel의 공유 › 클라우드에서 올리면 돼요."], button: dash };
    case "plan-down":
      return {
        subject: "Easel Cloud 요금제가 바뀌었어요",
        title: m.expired ? "Cloud 기간이 끝났어요" : "요금제가 무료로 바뀌었어요",
        body: [m.paused ? `올린 캔버스 ${m.paused}개가 멈췄어요. ${dateKo(m.keepUntil)}까지 보관되고, 그 안에 다시 열리면 그대로 돌아와요.` : "올린 캔버스는 없어요.", "실시간 공유는 지금처럼 쓸 수 있어요."],
        button: dash,
      };
    case "takedown":
      return {
        subject: "운영자가 캔버스를 내렸어요",
        title: "운영자가 이 캔버스를 내렸어요",
        body: [`「${m.name}」 · 사유: ${REASON_KO[m.reason] ?? "기타"} · ${dateKo(m.at)}`, `${dateKo(m.deleteAt)}에 지워져요. 이의가 있으면 ${contact}으로 알려 주세요.`],
        button: dash,
      };
    case "restore":
      return { subject: "캔버스가 다시 열렸어요", title: "캔버스가 다시 열렸어요", body: [`「${m.name}」의 링크가 다시 열려요. 받은 사람은 같은 링크로 볼 수 있어요.`], button: dash };
    case "digest":
      return { subject: `새 댓글 ${m.count}개`, title: `새 댓글 ${m.count}개`, body: ["Easel에서 그 캔버스를 열면 댓글이 들어와요. 내용은 Easel에서만 볼 수 있어요.", "이 메일은 대시보드 › 계정에서 끌 수 있어요."], button: dash };
    default:
      throw new Error(`unknown mail ${m.kind}`);
  }
}

export function render(env, c) {
  const contact = env.CONTACT ?? "hello@d-t-it.com";
  const p = (t) => `<p style="margin:0 0 12px;font:15px/24px -apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;color:#3a3a37">${esc(t)}</p>`;
  const htmlBody = `<!doctype html><html lang="ko"><meta charset="utf-8"><body style="margin:0;background:#f4f3f0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f3f0"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px"><tr><td style="padding:32px">
<div style="display:inline-block;padding:4px 10px;border-radius:6px;background:#111;color:#fff;font:600 13px/20px -apple-system,BlinkMacSystemFont,sans-serif">Easel Cloud</div>
<h1 style="margin:24px 0 16px;font:700 22px/30px -apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;color:#111">${esc(c.title)}</h1>
${c.body.map(p).join("\n")}
${c.button ? `<p style="margin:24px 0"><a href="${esc(c.button.url)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#111;color:#fff;text-decoration:none;font:600 14px/20px -apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo',sans-serif">${esc(c.button.label)}</a></p>` : ""}
<hr style="border:0;border-top:1px solid #e6e5e1;margin:24px 0">
<p style="margin:0;font:13px/20px -apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo',sans-serif;color:#6b6b66">Easel Cloud · 문의 ${esc(contact)}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [c.title, "", ...c.body, ...(c.button ? ["", `${c.button.label}: ${c.button.url}`] : []), "", `Easel Cloud · 문의 ${contact}`].join("\n");
  return { html: htmlBody, text };
}

const mask = (to) => String(to).replace(/^(.).*(@.*)$/, "$1***$2");

export async function mail(env, to, m) {
  if (!to) return { sent: false };
  const c = compose(env, m);
  const { html, text } = render(env, c);
  const msg = { to, subject: c.subject, html, text, kind: m.kind };
  if (Array.isArray(env.__mailSink)) return env.__mailSink.push(msg), { sent: false, sink: true };
  const provider = env.MAIL_PROVIDER ?? "console";
  if (provider === "resend") {
    if (!env.RESEND_API_KEY || !env.MAIL_FROM) {
      console.log(`[mail] not sent (no RESEND_API_KEY / MAIL_FROM): ${m.kind} to ${mask(to)}`);
      return { sent: false };
    }
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: c.subject, html, text, ...(env.CONTACT ? { reply_to: env.CONTACT } : {}) }),
      });
      if (!r.ok) console.log(`[mail] resend ${r.status} for ${m.kind}`);
      return { sent: r.ok };
    } catch (e) {
      console.log(`[mail] resend failed for ${m.kind}: ${e.message}`);
      return { sent: false };
    }
  }
  console.log(`[mail] ${m.kind} to ${mask(to)}: ${c.subject}`);
  return { sent: false };
}
