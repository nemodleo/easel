// AI-generated with Claude Code, 2026-12-08, reviewed by Hyun Park
// The privacy policy (/privacy) and the terms (/terms) of Easel Cloud, Korean and English. Every statement here must be true of the code
// in cloud/src and cloud/migrations: when the code changes what it keeps or for how long, change this file in the same commit and raise
// LEGAL_EFFECTIVE (and TERMS_VERSION when the terms change). Korean is the governing text; Korean legal text is in plain "-다" form.
// Sections are data ({ h, body: [paragraph | { list } | { table }] }); legalPage() escapes every string.
import { LIMITS, LEGAL_EFFECTIVE, esc } from "./util.mjs";

export const OPERATOR = {
  name: "d-t-it",
  registration: "807-42-01337",
  address: "104, 21 Nambusunhwan-ro 247da-gil, Gwanak-gu, Seoul, Republic of Korea",
  officer: { ko: "박현", en: "Hyun Park" },
};

const MB = (n) => `${Math.round(n / 1048576)}MB`;
const GB = (n) => `${Math.round(n / 1073741824)}GB`;
const dateKo = (d) => {
  const [y, m, dd] = d.split("-").map(Number);
  return `${y}년 ${m}월 ${dd}일`;
};
const dateEn = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" });

const REMEDIES_KO = ["개인정보 분쟁조정위원회: 1833-6972, www.kopico.go.kr", "개인정보침해 신고센터(한국인터넷진흥원): 국번 없이 118, privacy.kisa.or.kr", "대검찰청: 국번 없이 1301", "경찰청: 국번 없이 182"];
const REMEDIES_EN = ["Personal Information Dispute Mediation Committee: 1833-6972, www.kopico.go.kr", "Privacy Infringement Report Center (KISA): 118, privacy.kisa.or.kr", "Supreme Prosecutors' Office: 1301", "Korean National Police Agency: 182"];

// ------------------------------------------------------------------ privacy policy

function privacyKo(c) {
  return {
    title: "개인정보처리방침",
    lead: "Easel Cloud는 올린 캔버스와 손님 댓글을 암호문으로만 보관해 운영자도 그 내용을 읽을 수 없다. 계정에는 Google 계정의 이메일 주소와 고유 번호만 받는다.",
    sections: [
      {
        h: "1. 처리 목적",
        body: [
          "운영자는 아래 목적에만 개인정보를 처리하고, 광고나 마케팅에는 쓰지 않는다.",
          { list: ["계정 확인과 로그인 유지", "올린 캔버스의 보관, 링크 제공, 손님 댓글 전달", "요금제와 한도 관리, 그에 관한 알림 메일", "신고 처리, 남용 막기(요청 횟수 제한), 운영 기록 보관"] },
        ],
      },
      {
        h: "2. 처리 항목과 보유 기간",
        body: [
          {
            table: {
              head: ["누구", "항목", "받는 때", "보유 기간"],
              rows: [
                ["계정 소유자", "이메일 주소, Google 계정 고유 번호", "처음 Google로 로그인할 때", "계정을 지울 때까지"],
                ["계정 소유자", "요금제와 끝나는 날, Cloud 요청 시각, 가입·마지막 활동 시각, 새 댓글 메일 설정, 동의한 약관 판과 그 시각", "서비스를 쓰는 동안", "계정을 지울 때까지"],
                ["계정 소유자", "캔버스 이름(암호화하지 않음), 크기·파일 수·보드 수, 올린 시각, 상태", "캔버스를 올릴 때", "캔버스를 지울 때까지. 내린 캔버스는 30일 뒤 지운다"],
                ["계정 소유자", "캔버스 파일(암호문)", "캔버스를 올릴 때", "위와 같다. 올리다 멈춘 파일은 하루 뒤 지운다"],
                ["계정 소유자", "로그인 세션(쿠키 값의 해시), Easel 앱 토큰(해시)", "대시보드나 Easel에서 로그인할 때", "세션은 30일 또는 로그아웃까지, 토큰은 Easel에서 로그아웃하거나 계정을 지울 때까지"],
                ["계정 소유자·관리자", "운영 기록: 계정 번호, 캔버스 번호, 한 일, 시각. 관리자가 한 일에는 관리자의 이메일 주소와 적은 사유", "로그인, 캔버스 만들기·내리기·지우기, 요금제 변경 등이 있을 때", "1년"],
                ["손님(링크를 받은 사람)", "댓글(암호문, 손님이 적은 이름과 내용이 들어 있다)", "댓글을 남길 때", "주인의 Easel이 가져갈 때까지. 링크를 새로 만들거나 캔버스나 계정을 지우면 함께 지운다"],
                ["손님", "캔버스별 하루 조회 수(누가 봤는지는 남지 않는다)", "링크를 열 때", "30일"],
                ["신고한 사람", "신고 종류, 설명, 붙인 링크(선택), 캔버스 번호", "신고할 때", "1년"],
                ["모든 방문자", "요청 횟수를 세기 위한 값(접속 IP 주소를 비밀 값과 섞어 되돌릴 수 없게 만든 해시)", "로그인, 링크 열기, 댓글, 신고 등을 요청할 때", "세는 시간(최대 1시간)이 끝난 뒤 매시 정리 때 지운다"],
              ],
            },
          },
          "접속 IP 주소 자체는 저장하지 않는다. 신고한 사람의 이름이나 연락처는 받지 않는다.",
          "캔버스 파일과 댓글은 Easel과 손님의 브라우저에서 암호화된다. 푸는 키는 링크의 # 뒤에만 있어 서버로 오지 않는다. 다만 신고에 링크를 붙이면 운영자는 그 링크로 해당 캔버스를 열어 볼 수 있고, 열 때마다 사유와 함께 운영 기록에 남는다.",
          "계정을 지워도 운영 기록에는 이메일 주소 없이 계정 번호만 남고, 1년 뒤 지운다.",
        ],
      },
      {
        h: "3. 쿠키와 기기에 남는 것",
        body: [
          { list: ["__Host-easel_s: 대시보드 로그인 유지, 30일", "__Host-easel_l: Google 로그인 중 같은 브라우저인지 확인, 10분", "__Host-easel_lang: 페이지 아래에서 고른 언어(ko, en 같은 언어 코드만), 1년"] },
          "광고·추적 쿠키와 방문 통계 도구는 쓰지 않는다. Easel 앱의 로그인 토큰과 캔버스 링크 키는 이용자의 컴퓨터(~/.easel/cloud.json)에만 저장된다.",
        ],
      },
      {
        h: "4. 파기",
        body: [
          "보유 기간이 끝나거나 목적을 이루면 지체 없이 지운다. 전자 파일은 되살릴 수 없게 지우고, 종이 기록은 없다.",
          "데이터베이스를 맡은 Cloudflare의 복구 기능 때문에 지운 데이터가 복구용 사본에 최대 30일 남았다가 사라질 수 있다.",
        ],
      },
      { h: "5. 제3자 제공", body: ["운영자는 개인정보를 제3자에게 제공하지 않는다. 다만 법령에 특별한 규정이 있는 경우는 예외다."] },
      {
        h: "6. 처리 위탁과 국외 이전",
        body: [
          "서비스를 운영하기 위해 아래와 같이 처리를 맡기며, 이 과정에서 개인정보가 국외로 옮겨진다.",
          {
            table: {
              head: ["받는 자(연락처)", "옮기는 항목", "국가·시기·방법", "맡기는 일과 보유 기간", "거부 방법과 효과"],
              rows: [
                ["Cloudflare, Inc. (privacyquestions@cloudflare.com)", "2의 모든 항목, 요청에 딸린 접속 정보(IP 주소 등)", "미국 등 Cloudflare 데이터센터 · 서비스를 쓸 때마다 · 네트워크로 전송", "서버 실행, 데이터베이스(D1), 파일 저장(R2), 전송 · 2의 보유 기간", "거부하면 Easel Cloud를 쓸 수 없다(Easel의 실시간 공유는 그대로 쓸 수 있다)"],
                ["Google LLC (policies.google.com/privacy)", "로그인 요청. 운영자가 Google에 넘기는 개인정보는 없고, Google이 이메일 주소·인증 여부·계정 고유 번호를 운영자에게 알려 준다", "미국 · 로그인할 때 · 네트워크로 전송", "본인 확인(로그인) · Google의 기준", "거부하면 로그인할 수 없다"],
                ["Plus Five Five, Inc.(Resend) (support@resend.com)", "이메일 주소, 메일 내용(요금제 변경, 캔버스를 내리거나 다시 연 알림의 캔버스 이름과 날짜, 새 댓글 수)", "미국 · 메일을 보낼 때 · 네트워크로 전송", "메일 발송 · Resend의 기준", "새 댓글 메일은 대시보드 › 계정에서 끌 수 있다. 요금제와 내림 알림은 끌 수 없다"],
              ],
            },
          },
        ],
      },
      {
        h: "7. 정보주체의 권리와 행사 방법",
        body: [
          `이용자는 자기 개인정보의 열람·정정·삭제·처리정지를 ${c}으로 요구할 수 있고, 운영자는 10일 안에 답한다.`,
          "대시보드에서 바로 할 수 있는 것: 계정 삭제(캔버스·댓글·로그인 정보를 바로 지운다), 캔버스 지금 지우기, 새 댓글 메일 끄기.",
          "손님 댓글은 암호문이라 운영자는 누가 쓴 것인지 알 수 없다. 댓글을 지우려면 캔버스 주인에게 알리거나, 링크와 함께 위 주소로 요청한다.",
        ],
      },
      {
        h: "8. 안전성 확보 조치",
        body: [
          {
            list: [
              "모든 연결은 HTTPS로 암호화한다.",
              "캔버스 내용과 댓글은 서버에 오기 전에 암호화되고(AES-GCM), 키는 서버에 없다.",
              "세션 쿠키, 앱 토큰, 한 번 쓰는 코드는 해시로만 저장한다.",
              "관리자 화면은 허용 목록에 있는 계정만 8시간 동안 열 수 있고, 관리자는 이메일·캔버스 이름·크기·날짜·조회 수·신고만 본다. 관리자의 모든 조치는 사유와 함께 운영 기록에 남는다.",
            ],
          },
        ],
      },
      { h: "9. 만 14세 미만", body: ["만 14세 미만은 가입할 수 없다."] },
      { h: "10. 개인정보 보호책임자", body: [`${OPERATOR.officer.ko} · ${c}`] },
      { h: "11. 권익침해 구제 방법", body: ["개인정보 침해로 도움이 필요하면 아래 기관에 신고하거나 상담할 수 있다.", { list: REMEDIES_KO }] },
      { h: "12. 변경", body: ["이 방침을 바꾸면 시행 7일 전에 이 페이지에 알리고, 이용자에게 불리한 변경은 시행 30일 전에 계정 이메일로도 알린다."] },
      { h: "13. 운영자", body: [`${OPERATOR.name} · 사업자등록번호 ${OPERATOR.registration} · ${OPERATOR.address} · ${c}`] },
      { h: "시행일", body: [`이 방침은 ${dateKo(LEGAL_EFFECTIVE)}부터 시행한다.`] },
    ],
  };
}

function privacyEn(c) {
  return {
    title: "Privacy Policy",
    lead: "Easel Cloud stores uploaded canvases and guest comments as ciphertext only, so the operator cannot read them. For an account it receives only the email address and the unique ID of your Google account.",
    note: "This is a translation. The Korean policy governs where they differ.",
    sections: [
      {
        h: "1. Purposes",
        body: [
          "Personal information is processed for these purposes only, never for advertising or marketing:",
          { list: ["identifying your account and keeping you signed in", "storing uploaded canvases, serving their links and passing guest comments on", "managing plans and limits, and the emails about them", "handling reports, preventing abuse (rate limits) and keeping an operations log"] },
        ],
      },
      {
        h: "2. What is processed and for how long",
        body: [
          {
            table: {
              head: ["Whose", "What", "When", "Kept"],
              rows: [
                ["Account owner", "Email address, Google account ID", "First Google sign-in", "Until the account is deleted"],
                ["Account owner", "Plan and its end date, when Cloud was requested, sign-up and last-active times, the new-comment email setting, the terms version accepted and when", "While you use the service", "Until the account is deleted"],
                ["Account owner", "Canvas name (not encrypted), size, file and board counts, upload time, status", "When you upload", "Until the canvas is deleted; a canvas that is down is deleted after 30 days"],
                ["Account owner", "Canvas files (ciphertext)", "When you upload", "As above; files of an upload that stopped half-way are deleted after a day"],
                ["Account owner", "Sign-in sessions (hash of the cookie), Easel app tokens (hash)", "Signing in on the dashboard or in Easel", "Sessions 30 days or until sign-out; tokens until you sign out in Easel or delete the account"],
                ["Account owner, admins", "Operations log: account ID, canvas ID, the action, the time; for an admin's action, the admin's email address and the reason given", "Sign-ins, creating, taking down or deleting canvases, plan changes and the like", "1 year"],
                ["Guests (people with a link)", "Comments (ciphertext, holding the name and text the guest wrote)", "When a comment is left", "Until the owner's Easel pulls them; deleted with new links, the canvas or the account"],
                ["Guests", "Views per canvas per day (not who viewed)", "When a link is opened", "30 days"],
                ["Reporters", "Report kind, details, the link pasted (optional), canvas ID", "When a report is filed", "1 year"],
                ["All visitors", "A value for counting requests (a one-way hash of the IP address mixed with a secret)", "Sign-in, opening a link, comments, reports and similar requests", "Deleted at the hourly clean-up after its counting window (at most 1 hour) ends"],
              ],
            },
          },
          "IP addresses themselves are not stored. Reporters are not asked for a name or contact.",
          "Canvas files and comments are encrypted in Easel and in the guest's browser. The key is only in the part of the link after #, which never reaches the server. If a report includes the link, the operator can open that canvas with it; every opening is logged with a reason.",
          "When an account is deleted, the operations log keeps its account ID without the email address, and deletes it after 1 year.",
        ],
      },
      {
        h: "3. Cookies and what stays on your device",
        body: [
          { list: ["__Host-easel_s: keeps you signed in to the dashboard, 30 days", "__Host-easel_l: checks it is the same browser during Google sign-in, 10 minutes", "__Host-easel_lang: the language picked at the bottom of the page (a language code such as en or ko only), 1 year"] },
          "No advertising or tracking cookies and no analytics. Easel's sign-in token and the canvas link keys are stored only on your computer (~/.easel/cloud.json).",
        ],
      },
      {
        h: "4. Destruction",
        body: ["When a retention period ends or the purpose is met, the data is deleted without delay, in a way that cannot be recovered. There are no paper records.", "Because of Cloudflare's database recovery feature, deleted data can remain in recovery copies for up to 30 days before it is gone."],
      },
      { h: "5. Disclosure to third parties", body: ["Personal information is not provided to third parties, except where a law specifically requires it."] },
      {
        h: "6. Processors and transfers abroad",
        body: [
          "These companies process data for the service, which moves personal information abroad:",
          {
            table: {
              head: ["Recipient (contact)", "What", "Country, when, how", "Task and retention", "How to refuse, and what stops"],
              rows: [
                ["Cloudflare, Inc. (privacyquestions@cloudflare.com)", "Everything in section 2, and connection data that comes with requests (IP address etc.)", "United States and other Cloudflare data centres · whenever the service is used · over the network", "Running the server, the database (D1), file storage (R2), delivery · retention as in section 2", "Refusing means not using Easel Cloud (Easel's live share still works)"],
                ["Google LLC (policies.google.com/privacy)", "The sign-in request. The operator sends Google no personal information; Google tells the operator your email address, whether it is verified, and your account ID", "United States · at sign-in · over the network", "Identifying you (sign-in) · Google's own terms", "Refusing means you cannot sign in"],
                ["Plus Five Five, Inc. (Resend) (support@resend.com)", "Email address and the message (plan changes; canvas name and dates in take-down and restore notices; new-comment counts)", "United States · when an email is sent · over the network", "Sending email · Resend's own terms", "The new-comment email can be turned off in Dashboard › Account; plan and take-down notices cannot"],
              ],
            },
          },
        ],
      },
      {
        h: "7. Your rights",
        body: [
          `You can ask to see, correct, delete or stop the processing of your personal information at ${c}; you get an answer within 10 days.`,
          "On the dashboard you can do these yourself: delete your account (canvases, comments and sign-ins are deleted at once), delete a canvas now, turn off the new-comment email.",
          "Guest comments are ciphertext, so the operator cannot tell who wrote one. To have a comment removed, tell the canvas owner, or write to the address above with the link.",
        ],
      },
      {
        h: "8. Security",
        body: [
          {
            list: [
              "Every connection uses HTTPS.",
              "Canvas contents and comments are encrypted before they reach the server (AES-GCM); the server has no key.",
              "Session cookies, app tokens and one-time codes are stored only as hashes.",
              "Admin pages open only for allow-listed accounts, for 8 hours at a time, and admins see only emails, canvas names, sizes, dates, views and reports. Every admin action is logged with its reason.",
            ],
          },
        ],
      },
      { h: "9. Children", body: ["Anyone under 14 may not sign up."] },
      { h: "10. Privacy officer", body: [`${OPERATOR.officer.en} · ${c}`] },
      { h: "11. Remedies", body: ["If you need help with a privacy infringement, you can contact:", { list: REMEDIES_EN }] },
      { h: "12. Changes", body: ["Changes to this policy are posted on this page 7 days before they take effect; changes against your interest are also emailed to account owners 30 days before."] },
      { h: "13. Operator", body: [`${OPERATOR.name} · Business registration no. ${OPERATOR.registration} · ${OPERATOR.address} · ${c}`] },
      { h: "Effective date", body: [`This policy takes effect on ${dateEn(LEGAL_EFFECTIVE)}.`] },
    ],
  };
}

// ------------------------------------------------------------------ terms

function termsKo(c) {
  return {
    title: "이용약관",
    lead: `이 약관은 ${OPERATOR.name}(이하 "운영자")가 제공하는 Easel Cloud(cloud.easel.d-t-it.com, 이하 "서비스")를 쓰는 조건을 정한다.`,
    sections: [
      { h: "제1조 서비스", body: ["서비스는 Easel(디자인 캔버스 도구)에서 올린 캔버스의 암호화된 사본을 보관하고, Easel을 꺼도 열리는 보기 링크와 댓글 링크를 제공한다. 대시보드에서 올린 캔버스와 계정을 관리하고, 링크를 받은 사람은 문제가 있는 캔버스를 신고할 수 있다."] },
      {
        h: "제2조 계정",
        body: [{ list: ["계정은 Google 계정으로 로그인해 만든다. 처음 로그인할 때 이 약관에 동의한 것으로 보고, 동의한 약관 판과 시각을 계정에 기록한다.", "한 사람은 한 계정만 쓴다. 계정을 남에게 넘기거나 함께 쓰지 않는다.", "만 14세 미만은 가입할 수 없다.", "계정과 Easel 로그인 정보는 이용자가 관리한다."] }],
      },
      {
        h: "제3조 요금제",
        body: [
          {
            list: [
              "새 계정은 무료 요금제이고, 무료 요금제로는 캔버스를 올릴 수 없다. 늘 열린 링크는 Cloud 요금제에서 쓸 수 있다.",
              "Cloud 요금제는 이용자가 요청하면 운영자가 확인한 뒤 부여한다. 지금은 요금을 받지 않는다.",
              "Cloud 요금제에 끝나는 날이 있으면 그날 무료 요금제로 돌아간다. 운영자는 요금제를 낮출 수 있고, 요금제가 끝나거나 낮아지면 계정 이메일로 알린다.",
              "요금제가 끝나거나 낮아지면 올린 캔버스의 링크가 멈추고, 캔버스는 30일 동안 보관된 뒤 지워진다. 그 안에 Cloud 요금제로 돌아오면 같은 링크로 다시 열린다.",
              "유료 요금제를 도입하면 가격과 별도 약관을 먼저 알리고, 이용자가 그에 동의하기 전에는 요금을 받지 않는다.",
            ],
          },
        ],
      },
      { h: "제4조 한도", body: [`Cloud 요금제는 캔버스 ${LIMITS.canvases}개, 캔버스 하나에 ${MB(LIMITS.canvasBytes)}(파일 ${LIMITS.files.toLocaleString("en-US")}개), 계정 전체 ${GB(LIMITS.accountBytes)}까지 쓸 수 있다. 이용자가 직접 내린 캔버스도 보관되는 동안 용량에 들어간다. 캔버스 하나에 가져가지 않은 손님 댓글은 ${LIMITS.commentsWaiting}개까지 쌓인다.`] },
      { h: "제5조 콘텐츠의 권리", body: ["올린 캔버스와 그 내용에 대한 권리는 이용자에게 있다. 운영자는 보관하고 링크로 전달하는 데 필요한 만큼만 다루며, 내용은 암호문이라 읽을 수 없다. 캔버스 이름은 암호화하지 않으므로 대시보드와 관리자 화면에 보인다."] },
      {
        h: "제6조 금지 행위",
        body: ["이용자는 서비스로 다음을 하지 않는다.", { list: ["법령에 어긋나는 콘텐츠를 올리거나 퍼뜨리는 것", "피싱, 사기, 다른 사람이나 기관을 사칭하는 것", "악성코드나 남의 기기를 해치는 파일을 퍼뜨리는 것", "저작권 등 남의 권리를 침해하는 콘텐츠를 올리는 것", "다른 사람의 개인정보를 동의 없이 올리는 것", "한도를 피하거나 과도한 요청 등으로 서비스 운영을 방해하는 것"] }],
      },
      {
        h: "제7조 신고와 내림",
        body: [
          {
            list: [
              "링크를 받은 사람은 누구나 캔버스를 신고할 수 있다.",
              "운영자는 캔버스 내용을 읽을 수 없으므로 신고 내용, 신고한 사람이 붙인 링크, 메타데이터(이름·크기·날짜·조회 수)를 보고 판단한다.",
              "운영자는 제6조를 어긴다고 판단한 캔버스를 바로 내릴 수 있다. 내리면 링크가 멈추고 계정 이메일로 알리며, 캔버스는 30일 동안 보관된 뒤 지워진다.",
              `이의가 있으면 그 30일 안에 ${c}으로 알린다. 운영자가 다시 열면 같은 링크로 열린다.`,
            ],
          },
        ],
      },
      {
        h: "제8조 이용자가 내리고 지우는 것",
        body: [
          {
            list: [
              "이용자는 언제든 캔버스를 내리거나(30일 보관, 그 안에 되살릴 수 있다) 바로 지울 수 있다.",
              "이용자는 대시보드에서 언제든 계정을 지울 수 있다. 계정을 지우면 올린 캔버스, 댓글, 로그인 정보가 바로 지워지고 되돌릴 수 없다. 운영 기록에는 이메일 없이 계정 번호만 1년 남는다.",
              "Easel Cloud는 사본을 보관하는 서비스다. 원본 디자인 파일은 이용자의 컴퓨터에 남고, 원본은 이용자가 간수한다.",
            ],
          },
        ],
      },
      { h: "제9조 서비스의 변경과 중단", body: ["운영자는 서비스의 일부를 바꾸거나 중단할 수 있다. 서비스 전체를 끝낼 때는 30일 전에 계정 이메일로 알린다. 설비 점검, 장애, 외부 서비스(Cloudflare·Google·Resend)의 문제로 잠시 멈출 수 있다."] },
      {
        h: "제10조 책임",
        body: [
          {
            list: [
              "서비스는 지금 무료로 제공되며, 운영자는 법령이 허용하는 범위에서 서비스가 끊기지 않거나 특정 목적에 맞는다고 보증하지 않는다.",
              "운영자는 천재지변, 외부 서비스의 장애, 이용자의 잘못으로 생긴 손해에 책임지지 않는다.",
              "다만 운영자의 고의나 중대한 과실로 생긴 손해, 그리고 법령상 운영자의 책임을 줄이거나 없앨 수 없는 손해는 그렇지 않다.",
              "이용자가 올린 콘텐츠로 생긴 다른 사람과의 분쟁은 이용자가 책임진다.",
            ],
          },
        ],
      },
      { h: "제11조 약관의 변경", body: ["운영자는 약관을 바꾸면 시행 7일 전에 이 페이지에 알리고, 이용자에게 불리한 변경은 시행 30일 전에 계정 이메일로도 알린다. 바뀐 약관에 동의하지 않는 이용자는 계정을 지울 수 있다. 바뀐 약관은 다음 로그인 때 동의를 받고 그 판과 시각을 기록한다."] },
      { h: "제12조 준거법과 관할", body: ["이 약관은 대한민국 법을 따른다. 분쟁은 민사소송법에 따른 관할 법원에서 다룬다."] },
      { h: "제13조 운영자와 연락처", body: [`${OPERATOR.name} · 사업자등록번호 ${OPERATOR.registration} · ${OPERATOR.address} · ${c}`] },
      { h: "부칙", body: [`이 약관은 ${dateKo(LEGAL_EFFECTIVE)}부터 시행한다.`] },
    ],
  };
}

function termsEn(c) {
  return {
    title: "Terms of Service",
    lead: `These terms set the conditions for using Easel Cloud (cloud.easel.d-t-it.com, "the service") provided by ${OPERATOR.name} ("the operator").`,
    note: "This is a translation. The Korean terms govern where they differ.",
    sections: [
      { h: "1. The service", body: ["The service keeps an encrypted copy of a canvas uploaded from Easel (a design canvas tool) and serves view and comment links that open even when Easel is closed. The dashboard manages uploaded canvases and the account; anyone with a link can report a canvas."] },
      {
        h: "2. Accounts",
        body: [{ list: ["An account is created by signing in with a Google account. Signing in for the first time means you accept these terms; the version accepted and the time are recorded on the account.", "One account per person. Do not hand an account over or share it.", "Anyone under 14 may not sign up.", "You look after your account and Easel's sign-in."] }],
      },
      {
        h: "3. Plans",
        body: [
          {
            list: [
              "New accounts are on the Free plan, which cannot upload canvases. Always-on links come with the Cloud plan.",
              "The operator grants the Cloud plan after a check when you request it. There is no charge now.",
              "A Cloud plan with an end date returns to Free on that date. The operator may lower a plan. When a plan ends or is lowered, the account is told by email.",
              "When a plan ends or is lowered, the links of uploaded canvases stop and the canvases are kept for 30 days, then deleted. If the account is back on Cloud within that time, they open again with the same links.",
              "If paid plans are introduced, their prices and terms will be published first, and nobody is charged before agreeing to them.",
            ],
          },
        ],
      },
      { h: "4. Limits", body: [`The Cloud plan allows ${LIMITS.canvases} canvases, ${MB(LIMITS.canvasBytes)} (${LIMITS.files.toLocaleString("en-US")} files) per canvas and ${GB(LIMITS.accountBytes)} per account. Canvases you took down yourself count toward storage while they are kept. Up to ${LIMITS.commentsWaiting} guest comments not yet pulled wait per canvas.`] },
      { h: "5. Your content", body: ["You keep your rights to the canvases you upload and their contents. The operator handles them only as far as storing them and serving them through links needs, and cannot read them because they are ciphertext. Canvas names are not encrypted and are shown on the dashboard and to admins."] },
      {
        h: "6. Prohibited use",
        body: ["Do not use the service to:", { list: ["upload or spread illegal content", "phish, defraud or impersonate another person or organisation", "spread malware or files that harm other people's devices", "upload content that infringes copyright or other rights", "post other people's personal information without consent", "get around the limits or disrupt the service, for example with excessive requests"] }],
      },
      {
        h: "7. Reports and take-downs",
        body: [
          {
            list: [
              "Anyone with a link can report a canvas.",
              "The operator cannot read canvas contents, so it decides from the report, the link the reporter attached, and metadata (name, size, dates, views).",
              "The operator may take down at once a canvas it finds in breach of section 6. Its links stop, the owner is told by email, and the canvas is kept for 30 days, then deleted.",
              `To object, write to ${c} within those 30 days. If the operator restores it, it opens again with the same links.`,
            ],
          },
        ],
      },
      {
        h: "8. Taking down and deleting your own data",
        body: [
          {
            list: [
              "You can take a canvas down at any time (kept 30 days, restorable meanwhile) or delete it at once.",
              "You can delete your account from the dashboard at any time. Your canvases, comments and sign-ins are deleted at once and cannot be restored. The operations log keeps only the account ID, without the email, for 1 year.",
              "Easel Cloud keeps a copy. The original design files stay on your computer, and keeping them is up to you.",
            ],
          },
        ],
      },
      { h: "9. Changes to and end of the service", body: ["The operator may change or stop parts of the service. Before ending the whole service, it tells account owners by email 30 days ahead. The service may pause for maintenance, faults or problems at the services it relies on (Cloudflare, Google, Resend)."] },
      {
        h: "10. Liability",
        body: [
          {
            list: [
              "The service is free of charge now. To the extent the law allows, the operator does not warrant that it is uninterrupted or fit for a particular purpose.",
              "The operator is not liable for damage caused by force majeure, faults of the services it relies on, or the user's own fault.",
              "This does not apply to damage caused by the operator's intent or gross negligence, or to liability the law does not allow to be limited or excluded.",
              "Disputes with others arising from content you upload are your responsibility.",
            ],
          },
        ],
      },
      { h: "11. Changes to these terms", body: ["Changes are posted on this page 7 days before they take effect; changes against your interest are also emailed to account owners 30 days before. If you do not accept a change you can delete your account. Changed terms are accepted at your next sign-in, and that version and time are recorded."] },
      { h: "12. Governing law and jurisdiction", body: ["These terms are governed by the laws of the Republic of Korea. Disputes go to the court with jurisdiction under the Civil Procedure Act of Korea."] },
      { h: "13. Operator and contact", body: [`${OPERATOR.name} · Business registration no. ${OPERATOR.registration} · ${OPERATOR.address} · ${c}`] },
      { h: "Effective date", body: [`These terms take effect on ${dateEn(LEGAL_EFFECTIVE)}.`] },
    ],
  };
}

/** The document for a page ("privacy" | "terms") in a language ("ko" | "en"), with the contact address filled in */
export function legalDoc(kind, lang, contact) {
  const f = kind === "privacy" ? (lang === "ko" ? privacyKo : privacyEn) : lang === "ko" ? termsKo : termsEn;
  return f(contact);
}

function block(b) {
  if (typeof b === "string") return `<p>${esc(b)}</p>`;
  if (b.list) return `<ul>${b.list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  if (b.table)
    return `<div class="tbl"><table><thead><tr>${b.table.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${b.table.rows
      .map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join("")}</tr>`)
      .join("")}</tbody></table></div>`;
  return "";
}

/** A section heading split into its number and its words: "1. Purposes" → ["1.", "Purposes"]; "제1조 서비스" and "부칙" stay whole */
const split = (h) => /^(\d+)\.\s+(.*)$/.exec(h)?.slice(1).map((x, i) => (i === 0 ? `${x}.` : x)) ?? ["", h];

/** The page body (inside <main>): a contents column, then the title, effective date, the translation note, the lead and the sections */
export function legalBody(kind, lang, contact, { effectiveLabel, contentsLabel }) {
  const d = legalDoc(kind, lang, contact);
  const toc = d.sections.map((s, i) => `<li><a href="#s${i + 1}">${esc(s.h)}</a></li>`).join("");
  const sections = d.sections
    .map((s, i) => {
      const [no, words] = split(s.h);
      return `<section id="s${i + 1}"><h2>${no ? `<span class="no">${esc(no)}</span> ` : ""}${esc(words)}</h2>${s.body.map(block).join("")}</section>`;
    })
    .join("");
  return `<div class="g12 doc"><nav class="c1-3 toc" aria-label="${esc(contentsLabel)}"><p class="t13s">${esc(d.title)}</p><ol>${toc}</ol></nav><article class="c5-11 legal"><h1 class="t40">${esc(d.title)}</h1><p class="t13 mut meta"><span>${esc(effectiveLabel)}</span>${d.note ? `<span>${esc(d.note)}</span>` : ""}</p><p class="lead">${esc(d.lead)}</p>${sections}</article></div>`;
}
