# 인증 구현 설명서 (T07, 로컬 확인본 / Production·실사용은 추가 확인 필요)

## ① 무엇으로 붙였나

직접 구현한 서버 인증/인가 + Node.js 표준 라이브러리 node:crypto의 scrypt, randomBytes, timingSafeEqual. 로컬 실행 Node v24.24.0 (배포 Node 버전은 빌드 로그 확인). PostgreSQL, postgres 드라이버 4.3.0, React/Vite 기존 스택. 별도 외부 인증 라이브러리 없음. 웹앱 로그인은 7일 만료 서버 세션이며 32바이트 난수 원문은 HttpOnly 쿠키로만 전달, DB에는 SHA-256 다이제스트와 user_id, 만료만 저장. 운영 https에서 __Host-nextpage, Secure, SameSite=Strict, Path=/; 로컬 HTTP에서만 별도 개발 쿠키 사용. 토큰 발급 서명키 불필요. 로그아웃은 서버 세션 삭제, 비밀번호 변경은 모든 계정 세션 삭제.

## ② 왜 그걸 골랐나

- scrypt: 메모리 비용이 있는 비밀번호 전용 KDF로 선택. N=131072, r=8, p=1, 16바이트 무작위 salt, 64바이트 결과. 같은 입력도 salt가 달라 저장값이 다르다. 비밀번호 원문 또는 암호문 복호화 기능 없음. 비교는 timingSafeEqual 사용. 계정 없음에도 동일한 KDF 및 오류 문구 사용.
- JWT 대안: 자체 만료 전 강제 폐기에는 별도 상태 관리가 필요하므로 이번 과제의 같은 토큰 재요청 차단에 단순한 DB 세션을 선택.
- Supabase Auth 대안: 관리형 인증의 장점이 있으나 기존 PostgreSQL API에 서버 세션 폐기와 소유권 판정을 명시적으로 구현하여 검증 흐름을 학습하기로 함. 직접 만든 암호 알고리즘은 사용하지 않음.
- 참고: https://nodejs.org/api/crypto.html , https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html , https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html

## ③ 어디를 어떻게 고쳤나

| 흐름 | 변경 파일과 함수 |
|---|---|
| 가입 | src/Auth.tsx AuthGate → POST /api/diary op=signup → api/diary.js → server/http.js handler → server/auth.js authAction, hashPassword → users UNIQUE |
| 로그인 | AuthGate → op=login → authAction, matches → sessions INSERT 및 Set-Cookie |
| 로그아웃 | AccountPanel → op=logout → authenticate → sessions DELETE 및 Max-Age=0 |
| 자료 조회 | src/main.tsx App.request → GET /api/diary → authenticate (쿠키 해시, 만료, 계정 잠금, 세션 재검사), server/diary.js snapshot owner 범위 필터 |
| 쓰기 | authenticate → write → apply, find (소유자 범위 snapshot에서 대상 검증 후 쓰기), write_requests(owner_id,request_key) |
| 단건 조회 | GET /api/diary?record=ID → owner snapshot에서 계획 확인 후 404 또는 반환 |
| 비밀번호 변경/계정 삭제 | server/auth.js authAction(password/deleteAccount) → 현재 비밀번호 검증, 트랜잭션으로 전체 세션 또는 사용자 자료 삭제 |
| 데이터 이관 | db/import-t06.js + import-data.js 관리자 CLI, 원본 v2 JSON의 관계/ID를 보존하며 빈 대상 계정에 한 번만 이관 |
| 관찰/내보내기 | server/observation.js 서버 시각·규칙·일차 기록, server/http.js JSON/TXT, src/Auth.tsx ObservationPanel |

DB는 nextpage_t07 스키마를 사용. plans.owner_id, 모든 자식의 FK 체인, 서버에서 계산한 owner 기준으로 조회/수정/삭제. 요청 쿼리, 헤더, 본문에 전달된 user_id/owner_id는 인증 근거로 사용하지 않는다. 계정별 쓰기와 폐기는 사용자 row lock으로 직렬화한다. RLS 활성화, anon/authenticated 권한 제거; 서버 DB 소유자 역할은 RLS를 우회할 수 있어 실제 권한 경계는 서버 쿼리 및 scoped snapshot 검증이다.

## ④ 안 열리는 것을 확인한 기록

**실행 환경: 로컬 HTTP handler + PGlite PostgreSQL 테스트 DB. 배포 서버 검증은 아님.** 테스트 계정 test_a/test_b는 무작위 동일 비밀번호로 만들고 제거했다. [t07-local-evidence.json](t07-local-evidence.json)에 실제 요청 방법, 경로, 마스킹 본문/쿠키, HTTP 상태, 응답 JSON, 계정 간 변경 전후 비교, 로컬 테스트 해시값이 있다. 목록의 전체 개인 내용 대신 실제 응답에서 ID 배열을 추출한 기록이며 거절 응답은 원문 JSON이다. 실제 비밀번호는 모두 [MASKED].

| 확인 | 성공 요청 | 거절 요청 |
|---|---|---|
| 인증 | POST signup 201, login 200 | 중복 가입 409; 잘못된 비밀번호/없는 계정 동일 401 |
| 세션 | GET /api/diary (A 쿠키) 200 | 동일 경로·메서드·쿠키로 로그아웃 후 401; 변경/만료 후 401 |
| 소유권 | 양방향 본인 GET ?record=ID, POST plan 수정 200 | 타인 GET ?record=ID, POST plan 수정, deletePlan, 타인 자식 생성 모두 404 |
| 변조/목록 | query/header/body에 다른 계정을 넣어도 인증된 본인 자료만 반환 | 반대편 계정 전후 snapshot 동일; 타인 ID 직접 요청 404 |
| 익명 | 로그인 후 목록/내보내기 200 | GET /api/diary 비로그인 401 |

비밀번호가 HTTP 요청에 포함되는 것은 HTTPS 로그인에 필요한 정상 동작이다. 요청 증거는 마스킹하고 응답·콘솔·서버 로그에 원문을 남기지 않는다. 로컬 DB 해시가 서로 다름을 실제 확인하였다. 운영 브라우저의 Network 요청을 공유할 때는 Request Payload와 Cookie/Set-Cookie를 반드시 가린다.

배포 후 실제 서버에서도 별도 임시 두 계정으로 같은 검증 재수행 필요. 본인 기록의 이관, 시크릿 창의 로그인 화면, 파일 내보내기 및 만료/replay 확인, 공개 소스와 배포 파일의 비밀값 검사를 추가한다. 본인 비밀번호는 제출하지 않는다.

## ⑤ AI와 나

- AI에게 맡긴 일: 인증 방식 비교, 코드와 DB 스키마 수정, 테스트 및 로컬 증거 정리, 설명서 초안.
- 내가 직접 판단한 일: 기존 레포에서 T06 보존 브랜치와 T07 기능 브랜치로 버전 관리하겠다고 결정함. 실제 인증 방식/관찰 규칙 최종 검토와 실사용 기록은 본인 확인 후 확정한다.
- AI 제안을 따르지 않은 일: 별도 레포지토리 생성 대신 기존 레포의 브랜치 분리를 선택했다. 기존 커밋 연속성을 유지하고 중복 관리 부담을 줄이기 위해서다.

## ⑥ 아직 못 막은 것

- 분산·지속 무차별 대입 및 계정 생성 제한/자동화 차단이 없어 공격자가 로그인 요청을 반복할 수 있고 scrypt 비용으로 서버 자원이 고갈될 수 있다. 운영 환경에서 사용자/IP 기반 rate limit, 가입 제한, 모니터링 필요.
- MFA/비밀번호 재설정/이메일 소유 증명 기능 없음. 도난된 비밀번호로 로그인할 위험 및 복구 불가.
- 서버 세션 쿠키가 유출되면 폐기·만료까지 재사용될 수 있다. 세션은 절대 만료 7일, 유휴 만료 및 장치별 관리 미구현.
- 감사 로그 및 백업/복구 정책 미구현. 계정 삭제는 활성 DB 자료를 지우지만 이전 공급자 백업의 보관기간까지 보장하지 않는다.
- T06 제출 결과는 공개 유지가 요구되므로 원본 기록은 T06에서 여전히 공개되어 있다. T07 신규 입력만 비공개로 보호한다.
- 실제 운영 DB 접속 및 배포, 사용자 5일 관찰이 아직 확인되지 않았다.

## 제출용 짧은 확인 방법 (신규 배포 URL 확정 후 갱신)

1. 어디로 가나요: T07 신규 배포 URL (미확정).
2. 세 단계 안에 무엇을 하나요: 시크릿 창 접속 → 로그인 화면 확인 → GET /api/diary를 주소창에 요청(로그인하지 않은 상태).
3. 무엇이 보이면 통과인가요: 로그인 화면이 표시되고 API는 401 로그인 필요 JSON을 반환, 타인 자료 요청 거절은 마스킹 증거 파일 참조.
4. 안 될 때는 무엇이 보이나요: 로그인하지 않았는데 기록이 나오거나 API 200, 또는 연결 장애 503.
