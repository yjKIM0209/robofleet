# 개발 가이드

RoboFleet 2D를 만들 때 지키는 규칙과 그 이유를 모은 곳입니다. 사람과 AI(Claude Code)가 같은 문서를 봅니다.

- **무엇을 만드는지**는 설계서(`docs/design/03-…md`)와 화면설계서(`docs/design/04-…md`)에 있습니다.
- **어떻게 만드는지**는 이 폴더에 있습니다. 설계서의 결정을 코드 규칙으로 옮긴 것입니다.
- **왜 바꿨는지**는 `docs/adr/`에 남깁니다.

## 작업별로 읽을 가이드

작업을 시작하기 전에 해당 줄의 가이드를 먼저 읽습니다. 두 줄에 걸치면 둘 다 읽습니다.

| 하려는 작업 | 읽을 가이드 |
| :--- | :--- |
| 무엇이든 (처음 한 번, 그리고 막혔을 때) | [00-workflow.md](00-workflow.md) — 작업 순서, 디버깅 원칙, 자가 검증, 커밋 |
| React 컴포넌트 · 훅 · 화면 · 상태 | [web-react.md](web-react.md) |
| PixiJS 렌더링 · Worker · 텔레메트리 · 보간 (`render/` · `worker/` · `protocol/`) | [web-realtime.md](web-realtime.md) |
| REST 호출 · TanStack Query · 로그인 · 오류 표시 · 엑셀 내려받기 | [web-api.md](web-api.md) |
| Spring Boot API · DB · 보안 · WebSocket 서버 | [backend-java.md](backend-java.md) |
| 시뮬레이터(`sim-core`) · 통행 규칙 · 배차 · 녹화 | [backend-sim.md](backend-sim.md) |
| 텔레메트리 바이너리 · 골든 샘플 | `protocol/README.md` + [web-realtime.md](web-realtime.md) · [backend-java.md](backend-java.md) |

가이드 종류: **공통** = `00-workflow` · `web-react` · `web-api` · `backend-java` (다른 프로젝트에도 그대로 쓸 수 있게 씀),
**도메인** = `web-realtime` · `backend-sim` (RoboFleet 전용).

## 재사용 경계 — 공통 코드와 도메인 코드를 나눠 둡니다

RoboFleet이 끝난 뒤 공통 부분을 다음 프로젝트용 템플릿 저장소로 뽑아낼 예정입니다. 지금은 **범용으로 만들지 않고, 나눠 두기만** 합니다
(RoboFleet에 필요 없는 옵션 · 추상화를 미리 만들지 않음).

| 구분 | 공통 (템플릿 후보) | 도메인 (RoboFleet 전용) |
| :--- | :--- | :--- |
| 백엔드 | `com.robofleet.api.common` — 인증 · 권한 · 오류 응답 · Idempotency · 엑셀 · 보관 정리 · 공개 데모 보호 · health | `realtime` · `command` · `alarm` · `mission` · `map` · `sim`, `sim-core` 전체 |
| 프론트 | `src/api/client.ts` · `src/api/schema.ts` · `src/lib/` · `src/theme/` · `src/app/`(레이아웃 · 메뉴 틀) · `features/auth` | `render/` · `worker/` · `protocol/` · `mock/`, 그 밖의 `features/*` · `pages/*` |
| 저장소 | 설치 스크립트 · CI · `.editorconfig` 등 설정 · 공통 가이드 · 배포 스크립트 | 설계서 · 화면설계서 · 도메인 가이드 · 골든 샘플 |

- **공통 코드는 도메인 코드를 import하지 않습니다.** 방향은 도메인 → 공통 한쪽뿐입니다. 공통 코드에 로봇 · 알람 같은 이름이 나오면 경계가 깨진 것입니다.
- 공통 코드가 도메인 값(권한 이름, 보관 기간, 메뉴 항목 등)을 알아야 하면 설정(`application.yml`) · 인자 · 등록 방식으로 받습니다.
- 공통 코드를 고칠 때는 "다른 프로젝트에서도 이대로 쓸 수 있나"를 한 번 확인합니다. 아니면 도메인 쪽에 둡니다.

## 문서 구성 원칙

- **CLAUDE.md는 짧게, 자세한 내용은 여기에.** 저장소 루트와 `apps/web/` · `backend/`의 `CLAUDE.md`는 매번 읽히므로
  꼭 지켜야 할 규칙과 "어떤 가이드를 읽을지"만 둡니다 (각 200줄 이하). 설명 · 예시 · 체크리스트는 이 폴더에 둡니다.
- **주제 하나에 파일 하나.** 파일 하나가 300줄을 넘으면 주제를 나눕니다.
- **모든 가이드는 같은 순서로 씁니다**: 언제 읽나 → 핵심 규칙(이유 한 줄씩) → 예시 → 체크리스트.
- **규칙에는 이유를 붙입니다.** 이유가 없는 규칙은 상황이 바뀌었을 때 지켜야 할지 판단할 수 없습니다.
- **예시는 이 저장소의 실제 경로 · 이름으로 씁니다.** 다른 프로젝트의 코드나 문서를 옮겨 오지 않습니다.

## 가이드 갱신 규칙

- 코드에서 같은 실수를 두 번 하면 해당 가이드의 체크리스트에 한 줄을 추가합니다.
- 규칙을 바꾸면 같은 PR에서 이 가이드와 관련 `CLAUDE.md`를 함께 고치고, 아래 변경 이력에 한 줄 남깁니다.
- 설계를 바꾸는 규칙(예: 상태 저장 위치, 프로토콜)은 ADR을 먼저 씁니다.
- 가이드와 설계서가 다르면 설계서가 우선입니다. 다름을 발견하면 둘 중 틀린 쪽을 고칩니다.

## 변경 이력

| 날짜 | 내용 |
| :--- | :--- |
| 2026-12-30 | 최초 작성 — 작업 흐름, React, 실시간 렌더링, API, 백엔드, 시뮬레이터 가이드, 재사용 경계(공통 · 도메인) |
| 2026-12-30 | 0-5 반영 — `@/` · `@protocol/` 별칭, REST 초안 → 생성 타입(`Schemas`), 목 데이터(`src/mock/`), `lib/` · `mock/` 폴더 |
| 2026-12-30 | 작업 흐름 5장에 `scripts/ship` (검사 → PR → CI → 병합 한 줄) 추가 |
| 2026-12-30 | 맵 · 로봇 렌더링 반영 — 실시간 가이드에 현재 데이터 흐름(목 피드 → FleetBuffer)과 render 파일 표, 색 기준(`theme/tokens.css` · `render/palette.ts`), 공개 미리보기의 목 데이터 규칙 |
| 2026-12-30 | 줌 · 이동 · 상태줄 반영 — 카메라 · 4Hz 요약 스토어 · 맵 도구 창구, React가 렌더 값을 읽는 창구 규칙, `?debug=1` |
| 2026-12-30 | Worker 디코딩 반영 — 데이터 원천 · 디코딩을 `worker/`로, 숨긴 탭 처리(1Hz · 최신 1개 · reset) |
| 2026-12-30 | 시뮬레이터 이식 반영 — `sim-core` 엔진 파일 표와 지금 상태, 경로 탐색 BFS(ADR 0016), 테스트에 기본 맵 사용 |
| 2026-12-30 | 라이브 연결 반영 — 백엔드 WebSocket 전송 규칙(세션별 전송 스레드 · 대기열, ADR 0017)과 설정 키, 실시간 가이드에 라이브 원천 · 미리보기 자동 전환 |
| 2026-12-31 | 부하 측정 모드(`StressSimulator`) · 운영 시나리오 측정(`OpsBench`, `docs/bench`) 반영 — 시뮬레이터 파일 표, 화면의 "부하 측정 중" 띠 |
| 2026-12-31 | 알람 반영 — 시뮬레이터 `AlarmMonitor`(데드락 자연 발생 빈도), 백엔드 알람 저장 스레드 · 조건부 UPDATE · 맵/로봇 시드 · `EventPublisher` 규칙 |
| 2026-12-31 | 알람 콘솔 반영 — REST 클라이언트(`api/client.ts`) 지금 상태, 알람 이벤트 → 쿼리 캐시 규칙(순번 · 다시 연결 · 조회 중 이벤트), React ↔ 렌더 창구 넷(`fleetLink` · `alarmOverlay` 추가), CORS 허용 주소 한 목록 |
