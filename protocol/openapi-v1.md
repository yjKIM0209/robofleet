# REST API v1 (초안)

[`openapi-v1.yaml`](openapi-v1.yaml)을 사람이 읽기 쉽게 요약한 문서입니다. 근거는 설계서 7-1 · 7-4 · 9-5, 화면설계서 6장 "데이터" 열,
설계서와 다르게 정한 점은 [ADR 0015](../docs/adr/0015-rest-contract-draft.md)입니다.

- **원본**: 지금은 `openapi-v1.yaml`(이 초안). 백엔드 컨트롤러는 이 파일과 같은 모양 · 설명을 따르고, 나중에는 springdoc 출력이 원본이 되어 이 파일을 대신합니다.
- **프론트 타입**: `pnpm api:gen` → `apps/web/src/api/generated/schema.d.ts` (손으로 고치지 않음). 화면 코드에서는 `Schemas['Alarm']`처럼 씁니다 (`src/api/schema.ts`).
  `pnpm verify`의 `api:check`가 생성물이 초안과 다르면 실패합니다.
- **목 데이터**: 서버 없이 화면을 만들 때는 `apps/web/src/mock/`이 같은 타입으로 응답 모양을 만들어 줍니다.

## 공통 규칙

| 항목 | 규칙 |
| :--- | :--- |
| 기본 경로 | `/api/v1` |
| 시각 | ISO 8601 UTC 문자열 (`2027-01-15T00:00:00.000Z`). 화면 표시는 브라우저 시간대 |
| 오류 | RFC 9457 Problem Details (`application/problem+json`): `type` · `title` · `status` · `detail` · `errors[]`(필드별) |
| 목록 | `page`(0부터) · `size`(기본 20, 최대 500) · `sort`(`필드,asc\|desc`), 응답 `{ content, page, size, totalElements, totalPages }` |
| 기간 | `from` · `to`. 없으면 최근 24시간. 보관 기간: 알람 · 명령 30일, 미션 7일 |
| 로봇 식별 | 코드 `AMR-0001` ~ (숫자 DB id는 내보내지 않음) |
| 권한 | 토큰 없음 = VIEWER. OPERATOR · ADMIN 전용은 `x-role`에 표시 |
| 명령 | `Idempotency-Key`(UUID) 필수. 같은 키로 다시 보내면 처음 명령을 돌려줌 |
| 횟수 제한 | `429` + `Retry-After` (로그인 5회 실패 · 공개 데모 관리 동작 분당 5회 · 내보내기 · 대기 미션 500건) |
| 실시간 값 | 위치 · 상태 · 배터리 · 짐 여부는 REST에 없고 텔레메트리(`telemetry-v1.md`)로만 |

## 엔드포인트

| 메서드 · 경로 | 내용 | 권한 | 화면 |
| :--- | :--- | :-: | :--- |
| `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` | 로그인(JWT 15분) · 로그아웃 · 현재 사용자(미로그인 = VIEWER) | 누구나 | A01 |
| `POST /ws-ticket` | WebSocket 1회용 티켓 (30초) | 누구나 | M04 |
| `GET /health` | 상태 · 프로토콜 버전 · 접속 수 / 상한 · 공개 데모 여부 | 인증 없음 | M04 · D01 |
| `GET /maps/current` | 맵 JSON v1 (`map-v1.md`), `ETag` | VIEWER | M01 |
| `GET /robots` | 전체 목록(순서 = `robotIndex`) + 모델 제원 | VIEWER | M01 |
| `GET /robots/{robotCode}` | 상세: 모델 제원 · 고장 부위 · 현재 미션 · 처리 중 명령 · 최근 알람 3건 | VIEWER | M02 |
| `POST /robots/{robotCode}/commands` | PAUSE · RESUME · RETURN_HOME · RESET → `202` + `Command` | OPERATOR | M02 |
| `POST /fleet/commands` | EMERGENCY_STOP_ALL · RESUME_ALL → `202` + `Command` | ADMIN | P01 |
| `GET /commands` · `GET /commands/{commandId}` · `GET /commands/export` | 명령 이력 · 상세 · 엑셀 | VIEWER | M02 · H02 |
| `GET /missions` · `POST /missions` | 미션 목록 · 생성(`201`) | VIEWER · OPERATOR | H03 |
| `GET /missions/stats?window=60m` | 구간 완료 수 (KPI 시간당 처리량) | VIEWER | M01 |
| `GET /missions/export` · `GET /missions/import/template` · `POST /missions/import?dryRun=` | 엑셀 내려받기 · 업로드 양식 · 업로드(P2) | VIEWER · OPERATOR | H03 |
| `GET /alarms` · `GET /alarms/{alarmId}` · `GET /alarms/export` | 알람 목록 · 상세 · 엑셀. 콘솔은 `status=ACTIVE&status=ACKED` | VIEWER | M01 · M03 · H01 |
| `POST /alarms/{alarmId}/ack` | 확인 (이미 확인 · 해소면 `409`) | OPERATOR | M03 |
| `GET /sim/config` · `PUT /sim/config` | 로봇 수 · 운행 상한 · 속도 배율 · 자동 데드락 해소 · 부하 측정 모드 | ADMIN | P01 |
| `POST /sim/scenarios/{name}` | `deadlock` · `battery-drain` · `robot-fault` 주입 → `202` | ADMIN | P01 · M03 |

## 주요 스키마

| 스키마 | 필드 (요약) |
| :--- | :--- |
| `RobotSummary` | `index` · `code` · `model` · `homeNodeId` |
| `RobotModel` | `name`(AMR-S200) · `widthM` 0.6 · `lengthM` 0.9 · `maxPayloadKg` 200 · `maxSpeedMps` 1.5 |
| `Alarm` | `id` · `type` · `severity` · `status` · `robotCode` · `relatedRobots` · `detail`(`component` · `rule` · `battery` …) · `raisedAt` · `ackedBy` · `ackedAt` · `clearedAt` |
| `Command` | `id`(UUID) · `target`(ROBOT · FLEET) · `robotCode` · `type` · `status` · `requestedBy` · `requestedAt` · `sentAt` · `ackedAt` · `completedAt` · `latencyMs` · `failureReason` · `idempotencyKey` |
| `Mission` | `id` · `robotCode` · `source`(AUTO · MANUAL · UPLOAD) · `fromStation` · `toStation` · `priority`(NORMAL · HIGH · URGENT) · `status`(PENDING · IN_PROGRESS · COMPLETED · FAILED) · `progress` · `createdAt` · `completedAt` · `durationMs` |
| `SimConfig` / `SimState` | 설정 5개 / 설정 + `stopped` · `scenario` · `publicDemo` · `revertAt` (WS `HELLO.sim` · `SIM_STATE`) |
| `WsEvent` · `WsClientMessage` | WebSocket 메시지 ([`ws-v1.md`](ws-v1.md)). REST 경로에는 없지만 프론트 타입을 같은 생성물에서 얻으려고 넣음 |

## 설계서 7-1과 다른 점 (ADR 0015)

| 항목 | 설계서 | 초안 |
| :--- | :--- | :--- |
| 로봇 경로 · 필터 | `{robotId}` · `robotId=` | `{robotCode}` · `robotCode=` |
| 이벤트 payload | 이벤트별 필드 | REST 응답과 같은 스키마 (`Alarm` · `Command` · `Mission` · `SimState`) |
| `HELLO` | 버전 · 틱 · seq · 로봇 수 · 공개 데모 | 버전 · 틱 · seq · `sim: SimState` |
| 상태 검증 실패한 명령 | (정하지 않음) | `202` + `REJECTED` + `failureReason`, 이력에 남김 |
| `GET /auth/me` 미로그인 | (정하지 않음) | `200` `{ authenticated: false, role: VIEWER }` |
| 명령 단계 시각 | DB에 `requested_at` · `completed_at`만 | 응답에 `sentAt` · `ackedAt` 추가 → `V2` 마이그레이션 (적용함) |
| 로봇 상세 | 모델 · 고장 부위 · 미션 · 명령 · 알람 | 여기에 `status` · `task` · `parked` · `loaded` · `goalNodeId` · `route` 추가 — 미션 저장 전에도 "하는 일"과 경로선을 보여 주려고 |

## 변경 규칙

- 이 YAML을 고치면 `pnpm api:gen`으로 프론트 생성물을 같은 PR에서 갱신합니다.
- 필드 추가는 하위 호환, 이름 변경 · 삭제는 화면 · 서버를 같은 PR에서 고칩니다. 이벤트를 바꾸면 `ws-v1.md`도 고칩니다.
