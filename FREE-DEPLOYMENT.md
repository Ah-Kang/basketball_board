# 무료 배포

## Cloudflare 운영 (2026-12-03)

현재 웹 주소: https://basketball-cafe-board.asdfuffu.workers.dev

운영 기준 코드는 GitHub `main`에서 관리한다. UI/UX 변경은 `codex/uiux-refresh` 등 별도 작업 브랜치에서 검증한 뒤 통합한다. Cloudflare는 CLI로 직접 배포하므로 GitHub push만으로 운영 화면이 바뀌지는 않는다. `render.yaml`의 자동 배포는 `off`로 설정했으며, 기존 Render 서비스 삭제나 대시보드 설정 적용 여부는 별도로 확인한다.

검증 기록 (한국 시간 2026-12-03 14:22): BDR 14:15/14:20, NSB 교류전 14:16/14:21, NSB 게스트 14:17/14:22의 연속 예약 실행이 성공했다. 마지막 주기에서 18/17/18개 유효 일정을 저장했고 Supabase의 Cloudflare 저장 행 및 앱 응답을 대조했다. 지난 카페 일정은 0개였다. Mac LaunchAgent는 disable 및 bootout 완료했다. 실제 앱에서 회원가입/로그인 유지/경기 등록/신청/승인/취소/로그아웃을 검증한 뒤 테스트 계정과 경기/신청을 제거했다. 자동 테스트 39개가 통과했다.

- 웹 정적 파일과 API는 Cloudflare Workers에서 제공한다. Render를 경유하지 않는다.
- `cloudflare/collector.js`는 공개 목록을 HTTP로 요청한다. Chromium, 카페 로그인, 저장 쿠키를 사용하지 않는다. BDR Dilr는 매시 0/5/10/...분, NSB 교류전 428은 1/6/11/...분, NSB 게스트 34는 2/7/12/...분에 실행한다. 각 게시판은 5분 간격이며 처음 20개 제목을 읽는다. 모든 과거 글을 수집하는 것은 아니다.
- 제목과 링크에서 날짜/시간/지역을 분류해 기존 Supabase `events`에 저장한다. 본문/연락처/중복 raw는 저장하지 않는다. 권한 제한이나 차단은 우회하지 않고 실패 상태를 남긴다. 실패하거나 첫 페이지에서 사라졌다는 이유만으로 기존 미래 일정을 삭제하지 않는다.
- 한국 날짜 기준 지난 카페 일정은 BDR 수집 주기에서 정리한다. 자체 등록 경기와 신청 기록은 삭제 대상이 아니다.
- 기존 계정, 경기, 신청, 프로필, 분석 데이터는 Supabase에 유지한다. 로그인 세션과 분석 동의 상태, 수집 실행 기록만 Cloudflare D1 `basketball-board-state`에 저장한다. 로그인 쿠키는 HttpOnly/Secure이며 D1에는 원본 토큰 대신 해시를 저장한다. 만료된 상태는 주기적으로 정리한다.
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAILS`는 Worker Secrets로만 등록한다. `.env`, `.dev.vars`, `.wrangler` 및 인증 정보를 Git에 넣지 않는다.
- 확인된 관리자 계정으로 로그인한 뒤 `/api/collector`에서 게시판별 `attempted_at`, `succeeded_at`, `ok`, 저장 개수를 볼 수 있다. `ok=0`이면 마지막 성공 시각이 있더라도 최근 수집은 실패한 것이다. 날짜를 알 수 없는 제목은 제외된다.
- `/admin.html` 상단에서 BDR, NSB 교류전, NSB 게스트의 마지막 시도/성공 시각과 제목/저장 일정 수를 확인한다. 화면이 보이는 동안 30초마다 갱신하며, 최근 수집 실패는 빨간색, 12분 이상 정상 갱신이 없으면 갱신 지연으로 표시한다. 기록 없음과 조회 장애도 정상 상태와 구분한다. 일정 0개 자체는 실패가 아니다. 화면을 닫았을 때 보내는 푸시/문자/이메일 알림은 아직 없다.
- 예약 설정 전파에는 최대 15분이 걸릴 수 있다. 설정 등록 성공만으로 수집 검증이 끝난 것은 아니다. D1 실행 기록과 Supabase `collected_by_user_id=cloudflare`, `collected_at`을 함께 확인한다.

### 배포 및 확인

```sh
npm ci
npm run test:cloudflare
npm run cloudflare:migrate
npm run cloudflare:deploy
# 필요한 세 값이 설정된 .env를 사용하며 값은 출력하지 않는다.
node --env-file=.env scripts/cloudflare-secrets.js
npx wrangler d1 execute basketball-board-state --remote --command='SELECT * FROM collector_reports ORDER BY board;'
```

`wrangler.jsonc`에는 이 계정의 Worker/D1 식별자가 들어 있다. 다른 계정으로 복제할 때 새 D1을 만들고 식별자를 바꾼다. 초기 기존 Supabase 테이블 설정은 아래 SQL 안내를 따른다. 이 배포는 CLI 수동 배포이며 GitHub push만으로 Cloudflare에 자동 반영되지는 않는다.

### 무료 한도 및 운영

- Workers Free는 하루 100,000회 요청, 호출당 CPU 10ms 제한이 있다. 네트워크 응답을 기다리는 시간은 CPU 시간과 다르다. 정적 파일 요청은 무료/무제한이다. 게시판 3개의 예약 호출은 정상 운영 시 하루 864회다.
- D1 Free는 하루 5백만 행 읽기/10만 행 쓰기, 전체 5GB 제한이다. 이 앱의 로그인 및 분석 세션 갱신도 이 사용량에 포함된다. 사용자가 늘면 사용량을 재검토한다.
- Supabase 무료 용량/사용량 한도는 별도로 적용된다. 무료 계정의 서비스 중지나 외부 카페 정책 변경까지 방지할 수는 없다. 무제한 또는 무중단 운영을 보장하지 않는다.
- Cloudflare 자동 수집의 반복 성공을 확인한 뒤 Mac LaunchAgent를 disable/bootout한다. Mac 종료와 무관하게 Cloudflare 예약은 실행된다. Render Free는 복구용으로 남기되 자동 수집은 계속 비활성화한다.
- 공식 안내: https://developers.cloudflare.com/workers/platform/pricing/ 및 https://developers.cloudflare.com/d1/platform/pricing/

## 자체 경기 등록과 신청

- `supabase/native-games.sql`을 SQL Editor에서 실행한 뒤 서버 코드를 배포한다. `native_games`와 `game_applications`는 카페 수집용 `events`와 분리한다. 수집기가 자체 등록 글을 덮어쓰거나 카페 지난 일정 정리로 신청 기록을 삭제하지 않는다.
- 목록·소개는 공개이며, 생성/수정/신청/취소는 로그인 필수다. API가 로그인된 사용자 ID를 주입하고 소유권·신청 상태를 DB 함수에서 재검증한다. 브라우저의 Supabase 직접 접근은 RLS 및 권한 제한으로 차단한다.
- 연락처 제공 동의는 등록 시 필수다. 휴대폰 또는 HTTPS 카카오 오픈채팅 링크 중 하나 이상을 입력한다. 연락처는 로그인 사용자에게만, 신청 이름·메시지는 해당 신청자와 경기 등록자에게만 반환한다. 전화번호로 개인 카카오 프로필을 찾는 기능은 없다.
- 참가 신청은 승인 대기로 저장한다. 등록자가 승인/거절하고 신청자는 취소할 수 있다. 본인 경기 신청과 중복 신청은 금지하며, 모집 마감/시작 이후에는 신규 신청이 불가능하다. 경기 취소는 대기·승인 신청도 함께 취소한다. 신청자가 있을 때 시간·장소·금액·종류 변경은 막는다.
- `내 프로필 > 내 경기와 신청`에서 상태를 확인한다. 알림 발송, 결제, 정원 자동 배정, 자체 채팅은 아직 없다. 문자 버튼은 기기의 문자 작성 앱을, 카카오 버튼은 등록자가 입력한 오픈채팅 링크를 연다. 버튼 클릭만으로 문자/카톡이 전송되거나 앱 신청이 완료되지는 않는다. 실제 iOS/Android 앱 전환은 기기에서 확인한다.
- 지난 자체 경기는 공개 목록에서 제외하고 신청/등록 관리 내역에는 남긴다. 이 기록의 보관 기간은 별도로 결정해야 한다. 현재는 카페 데이터의 자동 삭제와 동일하게 삭제하지 않는다.
- 검증: `node --test scripts/native-games.test.js`. PostgreSQL 격리 테스트는 `PGLITE_MODULE`에 별도 설치한 PGlite 모듈 경로를 지정하여 `scripts/native-games-sql.test.js`를 실행한다. 테스트용 계정이나 우회 인증 경로는 운영 서버에 추가하지 않았다.

## 공개 제목 수집으로 전환

아래 내용이 이전 쿠키 기반 안내보다 우선한다. 코드 변경만으로 실행 중인 Mac 수집기나 Render 배포가 바뀌지는 않는다.

- BDR(Daum Dilr), NSB(Naver 428/34)의 공개 목록에서 제목과 원문 URL만 수집한다. 카페 로그인 상태나 저장 쿠키를 불러오지 않고 본문 페이지에도 방문하지 않는다. 목록 접근이 차단되면 우회하지 않고 기존 데이터를 유지한다.
- 제목으로 날짜/시간/지역/장소를 분류한다. 날짜를 알 수 없는 글은 제외하고, 시간이 없는 글은 확인 필요로 표시한다. 제목만으로 마감/삭제 여부나 장소를 완전히 검증할 수는 없다.
- 공개 일정은 앱 로그인 없이 볼 수 있고, 경기 블록은 카페 원문으로 연결된다. 원문 열람 권한과 로그인은 해당 카페에서 처리한다. 기존 비공개 본문 데이터는 공개 API에 포함하지 않는다.
- 앱 계정은 선택 사항이다. 내 프로필/개인 기록은 여전히 본인 로그인만 허용한다. 관리자 분석은 서버의 `ADMIN_EMAILS`에 지정한 기존 계정만 허용한다. 관리자 이메일은 자동 승인 회원가입에서 제외한다. 소유권 확인 없이 관리자 계정을 생성하지 않는다.
- 분석은 명시적으로 동의한 이용자만 대상으로 한다. 무작위 방문 세션, 클릭한 경기, 활성 이용 시간, 로그인 여부만 기록하며 이름/이메일/IP/브라우저 지문은 분석 DB에 기록하지 않는다. 인프라 접속 로그는 별도다. 방문 세션 수는 고유 사용자 수가 아니다. 비활성 탭과 60초 이상 입력 없는 시간은 제외한다.

### 적용 순서

1. Supabase SQL Editor에서 `supabase/analytics.sql`을 실행한다. 분석 테이블/RLS/서버 전용 집계 함수와 30일 지난 기록을 매시간 정리하는 Cron을 한 트랜잭션으로 만든다. pg_cron 권한 또는 설치 오류가 나면 적용이 취소되므로 먼저 해결한다.
2. Render 환경변수 `ADMIN_EMAILS`에 확인된 관리자 이메일을 입력한다. 키와 이메일을 공개 Git에 커밋하지 않는다. 기존 Supabase 연결 값은 유지한다.
3. 새 코드를 기존 Mac 수집기 설치 폴더에 반영하고 `npm run scrape:public -- --headless --non-interactive`로 검증한다. Node 실행 시 `.env`를 로드해야 서버 DB에도 저장된다. 로그인 세션/쿠키는 더 이상 필요하지 않다. `scripts/install-mac-collector.js`는 지정한 폴더의 코드를 300초마다 실행한다. Mac이 잠들거나 꺼지면 수집도 중단된다.
4. 두 카페의 공개 데이터가 DB에 들어간 것을 확인한 뒤 Render에 배포한다. 기존 authenticated 행만 있을 때는 공개 화면이 비어 보이는 것이 정상이며, 본문을 그대로 공개로 전환하지 않는다.
5. 게스트 일정 조회, 카드 원문 이동, 동의/거절/철회, 관리자 로그인 후 `/admin.html`, 비관리자의 403 응답을 확인한다. SQL 미적용/DB 장애 시 분석 API는 503을 반환하며 수집 성공으로 표시하지 않는다.

Render Free의 웹 자동 수집은 계속 꺼둔다. GitHub Actions 수동 실행은 이제 Supabase 연결 값만 필요하고 카페 쿠키는 쓰지 않는다. 이전 문서의 시간별 Actions 예약은 현재 활성화되어 있지 않다.

### Cloudflare 판단

이 항목은 초기 검토 기록이다. 현재는 HTTP 공개 목록 수집이 확인되어 위의 Cloudflare 운영 구성을 사용한다. 아래 Render/Mac 및 쿠키 기반 설명은 이전 구성의 복구 참고용이며 현재 운영 안내보다 우선하지 않는다.

---

## 이전 배포 기록 (쿠키 기반, 현재 전환 대상)

Render Free에서 웹/API, Supabase Free에서 데이터와 로그인, 공개 GitHub 저장소의 표준 Ubuntu Actions 실행기에서 수집을 실행한다. 유료 서버나 디스크는 생성하지 않는다.

## 활성화 순서

1. Supabase에 `supabase/schema.sql` 및 기존 DB의 경우 `supabase/private-access.sql`을 적용한다. DB 직접 조회는 서버 전용으로 유지한다. 앱의 `SELF_SIGNUP_ENABLED=true` 설정으로 누구나 가입 후 자동 승인·로그인할 수 있다. 서버가 새 계정만 생성하며 기존 계정을 덮어쓰지 않는다. Supabase의 직접 회원가입 설정은 비활성화 상태여도 된다.
2. Render의 기존 서비스는 Free를 유지한다. `render.yaml`에 따라 `AUTH_REQUIRED=true`, `SELF_SIGNUP_ENABLED=true`, `AUTO_SCRAPE_ENABLED=false`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`를 설정한다. 초대 전용으로 되돌리려면 `SELF_SIGNUP_ENABLED=false`와 `ALLOWED_EMAILS`를 설정한다. 계정의 초과 과금 및 사용량 설정을 확인하기 전 무료 운영이 보장됐다고 판단하지 않는다.
3. 소유자가 승인한 뒤 GitHub Actions Secrets에 `CAFE_COOKIES_JSON`(로컬 로그인 쿠키 JSON), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`를 등록한다. 쿠키와 키를 소스/로그/아티팩트에 넣지 않는다.
4. 변경사항을 검토하여 push한 뒤 Actions의 Collect basketball events를 수동 실행한다. 미로그인 API 차단, 허용된 사용자 로그인, Supabase 저장 및 웹 표시를 확인한다.
5. 수집은 매시 17분 예약 실행한다. GitHub 사정에 따라 지연/누락될 수 있으며, 공개 저장소가 60일간 비활성이면 예약이 중지될 수 있다.

## 무료 운영의 한계

프로필 배포 시 `supabase/members.sql`도 적용한다. `profiles.user_id`는 Supabase Auth UUID이며 커뮤니티의 작성자·멤버 관계를 연결할 기준이다. 프로필과 `member_activities`는 현재 서버의 본인 전용 API로만 조회한다. 이메일은 프로필이나 경기 기록에 복제하지 않는다. 경기 기록은 외부 카페 신청을 전송하지 않는 개인 메모이며, 마지막 상태와 원본 일정의 요약을 보존한다. 내 활동 화면에는 최근 200개를 표시한다. 추후 커뮤니티 공개 프로필, 실제 신청/승인, 상태 변경 이력은 별도 기능으로 추가한다.

- Render는 미사용 15분 후 중지되어 다음 접속이 느릴 수 있다. 무료 실행 시간과 트래픽은 워크스페이스 전체가 공유한다.
- Supabase Free의 용량/사용량 제한 및 비활성 프로젝트 일시정지 조건을 따른다.
- 카페 로그인이 만료되거나 클라우드 접속을 차단하면 재로그인 후 GitHub Secret을 갱신해야 한다. 실행 중 갱신된 쿠키는 다음 실행에 보존하지 않는다.
- 수집 작업은 공개 저장소 원본에서만 동작하며 캐시/아티팩트를 업로드하지 않는다. 공개 로그에는 성공 건수나 일반 오류만 남긴다.
- 기존 수집기의 날짜/지역 추출 정확도와 본문 접근 가능 여부는 별도로 검증해야 한다. 수집 건수만으로 본문 접근 성공을 보장하지 않는다.
- 과거 Git 기록에 있던 인증 파일은 현재 파일 삭제만으로 제거되지 않는다. 배포 전 기존 세션을 폐기하고 새 로그인 세션을 사용한다.

현재 설정 파일 준비와 실제 클라우드 활성화는 별개다. 원격 DB 정책, Secrets 등록, 배포 및 클라우드 수집 검증을 마쳐야 운영 완료다.
