# Easel Cloud 배포

Easel Cloud(늘 켜진 공유)는 Worker 하나, D1 하나, R2 버킷 하나로 돈다. 이 저장소는 아무것도 배포하지 않는다. 아래는 운영자가 손으로 할 일이다. 순서대로 하면 된다.

| 조각 | 무엇 | 소스 | 기본 주소 |
| --- | --- | --- | --- |
| Worker | 로그인·소유자 API·손님 API·대시보드·관리자·신고·매시 정리 | `cloud/src/worker.mjs` | `https://cloud.easel.d-t-it.com` |
| D1 `easel-cloud` | 계정·세션·토큰·캔버스 메타데이터·대기 댓글(암호문)·신고·감사 기록·속도 제한 | `cloud/migrations/` | — |
| R2 `easel-cloud-blobs` | 올린 파일(전부 암호문, 키는 서버가 정함) | — | 공개 접근 없음 |
| 링크 페이지 | 손님이 여는 페이지(실시간 공유와 같은 페이지, `#c.…` 링크) | `dist/live/shell/` | `https://easel.d-t-it.com/live/` |

## 0. 먼저 로컬에서 돌려 보기

```bash
npm ci
npm run build
npm run cloud:dev            # wrangler dev --local: 로컬 D1·R2, 가짜 Google 발급자, 메일은 콘솔로
EASEL_CLOUD=http://localhost:8787 npx easel-canvas
```

`cloud/dev.mjs`는 가짜 발급자 주소(`GOOGLE_ISSUER`·`GOOGLE_AUTH_URL`·`GOOGLE_TOKEN_URL`·`GOOGLE_JWKS_URL`)를 `--var`로만 넘긴다. 이 넷은 `wrangler.toml`이나 운영 비밀에 절대 넣지 않는다. 넣으면 Google 대신 그 발급자를 믿게 된다.

## 1. Cloudflare 자원 만들기

```bash
cd cloud
npx wrangler d1 create easel-cloud                 # 나온 database_id를 wrangler.toml에 적는다
npx wrangler r2 bucket create easel-cloud-blobs
npx wrangler d1 migrations apply DB --remote
```

- `wrangler.toml`의 `REPLACE_WITH_D1_DATABASE_ID`를 바꾼다.
- R2 버킷에는 공개 접근(r2.dev, 사용자 지정 도메인)을 켜지 않는다. 파일은 Worker를 거쳐서만 나간다.
- `routes`의 `custom_domain = true`가 `cloud.easel.d-t-it.com`의 DNS 레코드와 인증서를 만든다. 두 단계 하위 이름이라 무료 Universal SSL로는 안 되고, 사용자 지정 도메인이 따로 인증서를 낸다(무료).

## 2. Google 로그인 클라이언트

Google Cloud Console → API 및 서비스 → 사용자 인증 정보 → OAuth 클라이언트 ID(웹 애플리케이션).

- 승인된 리디렉션 URI: `https://cloud.easel.d-t-it.com/auth/callback` 하나만.
- 범위: `openid email profile`. 민감 범위는 없다.
- OAuth 동의 화면을 "프로덕션"으로 올리기 전에는 테스트 사용자만 로그인된다.
- 클라이언트 ID는 비밀이 아니라 `wrangler.toml`의 `GOOGLE_CLIENT_ID`에 적는다. 비밀번호는 아래 비밀로 넣는다.

앱 로그인은 따로 등록할 것이 없다. Easel이 `127.0.0.1:<포트>/cb`에서 기다리고, Worker가 Google 로그인을 마친 뒤 그 주소로 한 번 쓰는 코드를 보낸다(PKCE). Google에는 Worker의 콜백 하나만 등록된다.

## 3. 비밀

```bash
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put ADMIN_EMAILS        # 쉼표로 구분한 Google 주소. 요청마다 다시 읽는다
npx wrangler secret put RATE_SALT           # 아무 긴 무작위 문자열 (openssl rand -base64 32)
# 메일을 실제로 보낼 때만
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put MAIL_FROM           # 예: Easel Cloud <cloud@d-t-it.com>
```

메일을 보내려면 `wrangler.toml`의 `MAIL_PROVIDER`를 `"resend"`로 바꾸고, `MAIL_FROM`의 도메인에 Resend의 SPF·DKIM 레코드를 넣는다. `"console"`이면 메일은 Worker 로그에만 남는다.

## 4. 배포

```bash
npx wrangler deploy
```

배포 뒤 확인:

- `https://cloud.easel.d-t-it.com/api/config`가 JSON을 준다.
- `/dashboard`가 Google 로그인으로 보낸다. 로그인하면 새 계정은 Free다.
- `ADMIN_EMAILS`에 있는 주소로 `/admin`에 들어가 그 계정을 Cloud로 올린다(이유 필수, 기록에 남음).
- 응답 헤더에 `Content-Security-Policy`, `Strict-Transport-Security`, `Referrer-Policy: same-origin`이 있다.
- Workers → easel-cloud → 트리거에 매시 7분 크론이 보인다.

## 5. 링크 페이지 다시 빌드

손님 페이지는 실시간 공유의 링크 페이지다. Cloud 주소가 기본값과 다르면 다시 빌드한다.

```bash
EASEL_LIVE_CLOUD=https://cloud.example.com npm run build
npm run site
```

빌드는 `config.js`에 Cloud 주소를 넣고, 링크 페이지의 CSP `connect-src`에 그 주소를 더한다. Worker의 `GUEST_URL`·`GUEST_ORIGIN`은 이 링크 페이지 주소와 맞아야 한다(손님 API의 CORS가 이 출처만 허락한다). 배포 순서는 [live-share-deploy.md](live-share-deploy.md)를 따른다.

Easel 쪽은 기본으로 `https://cloud.easel.d-t-it.com`에 붙는다. 다른 곳이면 `--cloud <url>` 또는 `EASEL_CLOUD`.

## 한도

| 무엇 | 값 | 어디 |
| --- | --- | --- |
| Cloud 캔버스 수 | 20 | `cloud/src/util.mjs` `LIMITS` |
| 캔버스 하나 | 100 MB, 파일 4,000개 | 〃 |
| 계정 전체 | 2 GB (올리는 중인 것 포함) | 〃 |
| 손님 댓글 하나 | 암호문 8 KB, 캔버스당 대기 500개 | 〃 |
| 내린 캔버스 보관 | 30일 뒤 크론이 지움. "지금 지우기"는 바로 | `KEEP_MS` |
| 브라우저 세션 | 30일, 관리자는 8시간 | `SESSION_MS`, `ADMIN_MS` |
| 속도 제한 | 로그인 30회/10분, 토큰 교환 30회/10분, 업로드 6,000건/시간, 손님 메타 240회/분, 댓글 20개/10분(주소·캔버스마다), 신고 10건/시간 | D1 `rate` 표 |

Cloudflare 쪽 한도(무료 플랜 기준, 바뀔 수 있으니 배포 전에 확인):

- Workers 요청 본문 100 MB. 그래서 캔버스는 파일 단위로 올리고, 파일 하나도 선언한 크기를 넘으면 스트리밍 도중에 끊는다.
- Workers 무료 플랜은 하루 10만 요청, 요청당 CPU 10 ms. 암호화는 브라우저와 Easel에서 하므로 Worker는 바이트만 옮긴다.
- D1 무료: 데이터베이스 5 GB, 하루 읽기 500만 행·쓰기 10만 행.
- R2 무료: 저장 10 GB, 월 Class A 100만·Class B 1,000만 작업. 나가는 트래픽은 무료.
- 크론 트리거는 계정당 수 제한이 있다(무료 5개).

## 지우기와 기록

- 소유자의 "지금 지우기", 계정 지우기, 크론의 30일 정리는 R2 파일·D1 행(캔버스·대기 댓글·토큰·세션)을 실제로 지운다.
- 감사 기록은 추가만 된다(D1 트리거가 고치기·지우기를 막는다). 계정을 지워도 계정 id만 남고 이메일은 남지 않는다.
- 관리자는 메타데이터와 이름만 본다. 내용은 링크의 `#` 키 없이는 열 수 없다. 신고에 딸린 링크를 여는 것도 이유를 적어야 하고 기록에 남는다.

## v1에 없는 것

결제, 팀, 법률 페이지(개인정보처리방침·약관은 자리만 있다). Cloud는 관리자가 손으로 켠다. 사용자는 앱이나 대시보드에서 "Cloud 요청"을 누르고, 그 요청이 관리자 계정 목록에 뜬다.
