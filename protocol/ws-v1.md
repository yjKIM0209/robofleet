# WebSocket v1

실시간 채널의 메시지 규칙입니다. 설계서 7-2 · 7-3 · 13-3, ADR 0002.

## 연결

- 주소: `{VITE_WS_URL}?ticket=<1회용 티켓>` (예: `wss://<라이브 서버>/ws/fleet?ticket=…`). 티켓은 `POST /api/v1/ws-ticket`으로 받고 30초 동안 한 번만 쓸 수 있습니다.
  URL에 JWT를 넣지 않습니다.
  - **지금 구현**: 티켓 검사는 로그인 · 보안 작업에서 붙입니다. 그 전까지는 티켓 없이 `{VITE_WS_URL}`(로컬 `ws://localhost:18080/ws/fleet`)로 접속하고,
    서버는 허용한 웹 주소(`robofleet.ws.allowed-origins`, 기본 `http://localhost:[*]`)의 브라우저만 받습니다 (ADR 0017).
  - **지금 보내는 이벤트**: `HELLO`, `ALARM_RAISED`, `ALARM_UPDATED`(확인 · 심각도 변경 · 해소). 명령 · 미션 · 시뮬레이터 상태 이벤트는 해당 기능에서 추가합니다.
- 프레임 구분: **바이너리 프레임 = 텔레메트리 스냅샷**([`telemetry-v1.md`](telemetry-v1.md)), **텍스트 프레임 = JSON 메시지**.
- 연결 유지: 서버가 15초마다 ping. 끊기면 클라이언트가 1초 → 2초 → 4초 → 8초 → 16초 간격으로 다시 연결하고, 5회 실패하면 데모 모드로 전환합니다 (ADR 0014).
  한 번도 연결되지 않았으면(서버 없음) 다시 연결하지 않고 바로 전환합니다. 데모 모드가 생기기 전에는 미리보기 데이터로 전환합니다 (ADR 0017).
- 순서: 접속하면 `HELLO`가 항상 첫 메시지이고, 이후 100ms마다 바이너리 스냅샷이 옵니다. 접속자가 0명이면 서버는 틱을 멈춥니다.

## 서버 → 클라이언트 이벤트 (JSON)

모든 이벤트는 같은 봉투를 씁니다. `seq`는 1씩 늘어나며, 건너뛰면 클라이언트가 REST로 다시 맞춥니다 (설계서 7-3).
웹은 HELLO의 `payload.seq`를 기준으로 삼아 다음 이벤트가 `seq + 1`인지 보고, 다시 연결될 때마다(새 HELLO) REST로 다시 맞춥니다.

```json
{ "type": "ALARM_RAISED", "seq": 1842, "ts": 1796712345678, "payload": { } }
```

`payload`는 REST 응답과 같은 스키마입니다 (ADR 0015). 화면은 받은 객체를 쿼리 캐시에 그대로 넣습니다.
스키마 정의와 TS 타입은 [`openapi-v1.yaml`](openapi-v1.yaml)의 `WsEvent` · `WsClientMessage`(프론트 `Schemas['WsEvent']`)입니다.

| `type` | 언제 | `payload` |
| :--- | :--- | :--- |
| `HELLO` | 연결 직후 한 번 | `HelloPayload`: `protocolVersion`(1), `tickHz`(10), `seq`(현재 순번), `sim`(`SimState` — 보유 대수 · 운행 상한 · 속도 · 정지 · 시나리오 · 공개 데모 · 복구 시각) |
| `ALARM_RAISED` | 알람 발생 | `Alarm` (`status: ACTIVE`) |
| `ALARM_UPDATED` | 확인 · 해소 | `Alarm` (`status: ACKED` · `CLEARED`) |
| `COMMAND_UPDATED` | 명령 상태 변화 (접수 순간 포함) | `Command` (`REQUESTED` · `SENT` · `ACKED` · `DONE` · `FAILED` · `TIMEOUT` · `REJECTED`) |
| `MISSION_UPDATED` | 미션 상태 변화 (수동 · 업로드 미션만) | `Mission` |
| `FLEET_RESET` | 로봇 수가 바뀜 | `{ robotCount }` → 클라이언트는 `GET /robots`를 다시 조회 |
| `SIM_STATE` | 시뮬레이터 상태 변화 | `SimState` |

## 클라이언트 → 서버 제어 메시지 (JSON)

| 메시지 | 의미 |
| :--- | :--- |
| `{"type":"VIEW","visible":false}` | 탭이 숨겨짐 → 이 세션만 1Hz로 보냄 |
| `{"type":"VIEW","visible":true}` | 다시 보임 → 10Hz로 돌아가고 다음 전체 프레임부터 |
| `{"type":"ACTIVE"}` | 사용자 조작 알림 (1분에 최대 1번). 30분 동안 없으면 서버가 종료 코드 4002로 끊음 |

## 종료 코드

| 코드 | 의미 | 화면 동작 (화면설계서 M04) |
| :-: | :--- | :--- |
| `4001` | 동시 접속 상한(20명) 초과 | "라이브 접속자가 많습니다 · 데모 모드로 보기" |
| `4002` | 30분 무조작 | "연결을 쉬는 중입니다 · 계속 보기" |
| `4500` | 서버가 느린 연결로 판단 (메시지 하나 전송이 1초 넘게 걸림) | 재접속 |
| 그 밖 | 네트워크 끊김 등 | 재접속 (최대 5회) → 데모 모드 |

## 변경 규칙

- 이벤트 · 필드를 추가하는 것은 하위 호환입니다. 클라이언트는 모르는 `type`을 무시합니다.
- 필드를 빼거나 의미를 바꾸면 `HELLO.protocolVersion`을 올리고 이 문서에 v2를 씁니다.
