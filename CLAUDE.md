# RoboFleet 2D — 저장소 공통 규칙

창고 로봇 1,000대(동시 운행 상한 100대, 나머지는 선반 아래 주차) 실시간 관제 대시보드. 설계서는 `docs/design/03-robofleet-2d-detailed-design.md`
(장 번호 "설계서 7-2"처럼 참조), 화면 · 영역 명세와 우선순위(P0~P2)는 `docs/design/04-robofleet-2d-screen-spec.md`이며,
설계와 달라지는 결정은 `docs/adr/`에 남깁니다. 맵 운영 규칙(일방통행 · 빈 로봇만 선반 밑 통과 · 운행 상한)은 설계서 6-5~6-7을 따르고,
시뮬레이터를 바꾸면 규칙 속성 테스트(위반 0건)가 통과해야 합니다.

공개 배포는 **정적 데모 상시 + 라이브 서버 선택**입니다 (ADR 0014, 설계서 13장). 공개 URL(Cloudflare Pages)은 서버 없이
데모 모드(녹화 재생)로 동작해야 하고, 라이브 서버(Oracle 무료 VM)는 꺼져 있어도 되는 선택 요소입니다.
라이브 서버는 무료 서버 부하 예산(동시 20명 · 숨긴 탭 1Hz · 30분 무조작 종료 · 공개 서버 부하 측정 끔)을 지킵니다.

## 개발 가이드 — 작업 전에 먼저 읽기

자세한 규칙 · 이유 · 예시 · 체크리스트는 `docs/guide/`에 있습니다. 목차와 "작업별로 읽을 가이드"는 `docs/guide/README.md`.
모든 작업의 순서 · 디버깅 원칙(짐작으로 고치지 않기) · 커밋 전 자가 검증은 `docs/guide/00-workflow.md`를 따릅니다.
이 저장소는 공개입니다 — 비밀값, 개인 정보, 이 프로젝트와 무관한 조직 · 프로젝트 이름은 커밋 · 문서에 넣지 않습니다.

## 구조 (모노레포, 배포는 분리)

- `apps/web/` — React 19 + Vite 7 + PixiJS 8 + TypeScript 5.9 (VS Code). 규칙: `apps/web/CLAUDE.md`
- `backend/` — Java 21 + Spring Boot 4.1, Gradle 멀티모듈 `sim-core`(순수 Java) · `api`(Spring) (IntelliJ). 규칙: `backend/CLAUDE.md`
- `protocol/` — 통신 계약: 텔레메트리 바이너리 명세 · 골든 샘플, WebSocket 메시지, REST 초안(`openapi-v1.yaml`). Java와 TS가 함께 따릅니다.
- `docs/` — 개발 가이드(`docs/guide/`), ADR, 벤치마크 결과, ERD, 세팅 가이드(`docs/setup.md`)
- `.github/workflows/ci.yml` — 경로별 CI. 필수 체크는 `ci-ok` 하나입니다.

## 자주 쓰는 명령 (저장소 루트 기준)

| 목적 | 명령 |
| :--- | :--- |
| 의존성 설치 | `pnpm install` |
| 프론트 개발 서버 | `pnpm dev` (http://localhost:15173) |
| 프론트 전체 검사 | `pnpm verify` (API 타입 차이 · 타입 · 린트 · 포맷 · 테스트 · 빌드) |
| 변경 올리기 (검사 → PR → CI → 병합) | `powershell -ExecutionPolicy Bypass -File scripts\ship.ps1 -Branch <종류>/<이슈>-<요약> -Message "<커밋 제목>" -Body "... Closes #<이슈>"` (맥 `bash scripts/ship.sh --branch … --message … --body …`) |
| REST 초안 → 프론트 타입 | `pnpm api:gen` (`protocol/openapi-v1.yaml` → `apps/web/src/api/generated/`) |
| 로컬 DB | `pnpm db:up` / `pnpm db:down` (포트는 `.env`의 `PG_PORT`) |
| 백엔드 실행 | `cd backend && ./gradlew :api:bootRun` (Windows: `gradlew.bat`, 먼저 `pnpm db:up`) |
| 백엔드 실행 (DB 컨테이너 자동) | `cd backend && ./gradlew :api:bootTestRun` (Docker 필요) |
| 라이브 화면 보기 | 백엔드 실행 후 `pnpm dev` → 헤더 배지 "라이브" (`.env`의 `VITE_WS_URL`, 서버가 없으면 미리보기) |
| 백엔드 검사 | `cd backend && ./gradlew spotlessCheck build` |
| 백엔드 포맷 | `cd backend && ./gradlew spotlessApply` |
| 맵 JSON 다시 만들기 | `cd backend && ./gradlew :sim-core:exportMap` (`protocol/maps/warehouse-v1.json`) |
| 텔레메트리 골든 샘플 다시 만들기 | `cd backend && ./gradlew :sim-core:exportTelemetryGolden` (`protocol/golden/`) |
| 운영 시나리오 측정 | `cd backend && ./gradlew :sim-core:opsBench` (`docs/bench/ops-*.csv`, 시뮬레이터 규칙을 바꾸면 다시 돌려 같은 PR에) |
| 부하 측정 모드로 서버 실행 | `cd backend && ./gradlew :api:bootTestRun --args='--robofleet.sim.stress-mode=true'` (PowerShell은 `$env:ROBOFLEET_SIM_STRESSMODE="true"` 후 실행) |

## 공통 규칙

- 버전은 고정합니다. 프론트는 `package.json`(정확한 버전) + `pnpm-lock.yaml`, 백엔드는 `backend/gradle/libs.versions.toml`.
  새 라이브러리나 마이너 · 메이저 상향은 ADR을 먼저 씁니다 (ADR 007 버전 정책).
- 프로토콜(REST · WebSocket · 바이너리)을 바꾸면 Java 인코더, TS 디코더, `protocol/` 명세, 골든 샘플을 **같은 PR**에서 고칩니다.
- 줄바꿈은 LF, 인코딩은 UTF-8 (`.editorconfig`, `.gitattributes`). 윈도우와 맥 양쪽에서 작업합니다.
- `.env`는 커밋하지 않습니다. 새 값이 생기면 `.env.example`에 설명과 함께 추가합니다.
- 브랜치는 `feat/<이슈번호>-<요약>`, 커밋 메시지는 Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:` …), PR은 squash merge.
- 커밋 메시지 · PR · 이슈 제목 · 화면 문구에는 일정 표현(몇 주차 · 단계 번호 · "개발 중" 기간)을 쓰지 않습니다. 일정은 `docs/roadmap.md`와 마일스톤에만 둡니다.
- 작업을 마치기 전에 바꾼 쪽의 검사 명령(`pnpm verify` 또는 `./gradlew spotlessCheck build`)을 실행합니다.
- 작업을 넘길 때는 `scripts/ship` 한 줄(브랜치 · 커밋 제목 · `Closes #이슈`)을 함께 줍니다.

## 문서 갱신 규칙

- 도구 · 버전 · 포트 · 설치 순서가 바뀌면 **같은 PR에서** `docs/setup.md`(본문 + 12장 변경 이력), `.env.example`,
  `scripts/setup-*`를 함께 고칩니다. 버전 변경은 `docs/adr/0007-version-policy.md`도 고칩니다.
- 마일스톤 범위나 일정이 바뀌면 `docs/roadmap.md`를 고칩니다.
- 코딩 규칙이 바뀌면 같은 PR에서 `docs/guide/`의 해당 가이드와 관련 `CLAUDE.md`를 함께 고칩니다 (`docs/guide/README.md` 갱신 규칙).
- 설계와 다르게 구현하기로 하면 ADR을 새로 씁니다. 구현 중에는 `docs/design/` 설계서 사본을 고치지 않습니다.
- 설계서 원본(03 상세설계서 · 04 화면설계서)은 윈도우 PC `C:\Users\win11\Documents\0개별문서\개발프로젝트\00.설계서\01_RoboFleet`에 둡니다.
  원본을 개정할 때는 이전 판을 같은 폴더의 `_이전버전_YYYYMMDD/`로 옮기고 새 판(md · pdf · html)을 저장한 뒤,
  `docs/design/` 사본도 같은 판으로 바꿉니다.
