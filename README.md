# 다음장 · Next Page Diary — T07

Plan–Do–See 일상 기록에 회원 인증, 서버 세션, 사용자별 권한 검증을 추가한 ALEPH 과제 7 버전입니다.

- T06 보존 브랜치: [release/t06](https://github.com/smoothie-99/next-page-diary/tree/release/t06)
- T06 기준 커밋: [dd6dcfa8](https://github.com/smoothie-99/next-page-diary/commit/dd6dcfa8dbbc0508821e0d95186d726db422b375) (작업 시작 시 main; 실제 제출 SHA는 제출자 확인 필요)
- T06 배포: https://next-page-diary-delta.vercel.app/
- T07 브랜치: feat/t07-auth (T06 main으로 머지하지 않고 별도 Vercel 프로젝트로 배포)
- 프로젝트 계획: [docs/t07-plan.md](docs/t07-plan.md)
- 인증 설명서: [docs/t07-auth-guide.md](docs/t07-auth-guide.md)
- 검증 요청·응답: [docs/t07-local-evidence.json](docs/t07-local-evidence.json) (로컬 테스트 계정, 실사용 아님)
- DB 스키마: [db/schema.sql](db/schema.sql), [contracts/pds-schema-v3.json](contracts/pds-schema-v3.json)

## 로컬 실행

Node.js 22.13 이상 (검증: 24.24.0), Git Bash 기준:

```sh
git fetch origin
git switch feat/t07-auth
npm ci
npm run dev
npm test
npm run build
npm run check:secrets
npx playwright install chromium
npm run e2e
```

개발 서버는 로컬 PGlite `.data/t07`을 사용합니다. 기존 T06 데이터 디렉터리와 분리됩니다. Production에서는 PostgreSQL만 사용하며 브라우저 저장소나 로컬 DB로 폴백하지 않습니다.

## 배포 — 기존 T06 결과를 유지

1. T07 전용 Supabase 프로젝트를 만들고 Transaction pooler URI를 준비합니다. Data API는 사용하지 않습니다.
2. Vercel에서 같은 GitHub 저장소를 새 프로젝트로 Import합니다. **Production Branch = feat/t07-auth**로 설정합니다. 기존 T06 프로젝트의 main 브랜치와 DB는 그대로 둡니다. 기본 프로젝트 생성 화면에서 브랜치 선택이 안 되면 Project Settings → Git/Environments의 Production Branch 설정에서 변경 후 해당 브랜치를 배포합니다.
3. 환경 변수 **T07_DATABASE_URL**에 신규 DB의 서버 전용 연결 문자열을 넣습니다. 기존 T06의 DATABASE_URL을 이 브랜치는 읽지 않습니다. VITE_ 접두사를 붙이지 않습니다. Preview에도 필요하면 별도 테스트 DB를 설정합니다.
4. Vite preset, root ./, install npm ci, build npm run build:deploy, output dist (vercel.json). DB 스키마 및 실제 PDS 쓰기·조회·롤백 검사가 성공하면 배포됩니다. TLS 서버 인증서/호스트 확인은 T06과 동일합니다.
5. 신규 배포 주소의 시크릿 창 첫 화면이 로그인인지, GET /api/diary가 401인지 확인합니다. 새 계정 가입 → 로그인 → 자신의 기록을 생성합니다. 비밀값을 화면 캡처하거나 공유하지 않습니다.

## 기존 데이터의 안전한 이관

1. T06에 잘못 저장된 타이머 시간이 있다면 본인이 먼저 실제 값으로 수정합니다. T06에 들어 있는 본인 기록만 확인한 다음 JSON 내보내기를 선택합니다.
2. T07 배포에서 실제로 사용할 새 계정을 가입합니다. 아직 계획을 입력하지 않습니다.
3. 로컬 T07 브랜치의 `.env.local`에 **T07_DATABASE_URL**을 신규 DB 연결 URI로 설정합니다. 이 파일은 Git에서 제외됩니다. T06 JSON은 레포 바깥에 저장합니다.
4. 관리자 전용 스크립트를 실행합니다 (경로와 아이디를 자신의 값으로 변경):

```sh
npm run db:import-t06 -- "../pds-export.json" my_username
```

가져오기는 공개 API가 아닙니다. 트랜잭션으로 기존 ID, 날짜, 계획 버전, 실행 로그, 완료 및 회고 연결을 보존해 해당 계정에 귀속합니다. 빈 계정만 가능하고 재이관은 거절합니다. 오류가 나면 부분 작업은 롤백됩니다. 이관 뒤 로그인하여 원본과 건수/값을 직접 대조하세요. 과제 6의 실제 자료를 Git에 커밋하지 마세요. T06 공개본은 그대로 남으므로 민감한 정보를 추가하지 않습니다.

## 배포 검증 명령

본인 프로젝트의 새 T07 주소를 넣어 실행합니다. 임시 계정 두 개를 생성하고 요청 검증 후 삭제합니다. 출력 파일은 레포 바깥에 둡니다(실패 시 임시 계정 삭제 여부를 확인하세요).

```sh
node tests/verify-live.mjs https://YOUR-T07.vercel.app ../t07-live-evidence.json
```

## 사용

로그인 이후 Home–Plan–Do–See, 기존 타이머/회고/수정 이력 및 JSON/TXT 내보내기 유지. 계정 메뉴에서 로그아웃, 비밀번호 변경(모든 세션 폐기), 계정 삭제(모든 자료 삭제)를 선택합니다. 5일 관찰 메뉴는 날짜·완료 건수·규칙 변경을 서버에 기록하며 ALEPH 플랫폼 과정 기록은 별도로 제출해야 합니다.
