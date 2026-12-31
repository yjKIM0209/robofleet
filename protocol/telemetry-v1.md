# 텔레메트리 바이너리 v1

WebSocket 바이너리 프레임으로 보내는 로봇 위치 스냅샷입니다. 설계서 7-2 · ADR 0003.

- **기준 구현**: Java `backend/sim-core` — `com.robofleet.sim.protocol.TelemetryEncoder`. 서버 방송과 녹화(데모 모드)가 같은 인코더를 씁니다.
- **디코더**: TS `apps/web/src/protocol/telemetry.ts` — `decodeTelemetry` (Worker에서 실행). 목 데이터 · 테스트용 `encodeTelemetry`도 같은 파일에 있습니다.
- **골든 샘플**: [`golden/`](golden/)의 `telemetry-*.bin`(바이너리) + `telemetry-*.json`(기대값).
  Java는 인코딩 결과가 `.bin`과 바이트 단위로 같은지, TS는 `.bin`을 디코딩한 값이 `.json`과 같은지 · TS 인코더가 같은 바이트를 만드는지 확인합니다.
- **다시 만들기**: 샘플(Java 테스트 코드 `TelemetryGoldenSamples`)이나 인코더를 바꿨다면 `cd backend && ./gradlew :sim-core:exportTelemetryGolden`.

## 프레임 구조 (리틀 엔디언)

헤더 20바이트 + 로봇당 16바이트. 매 틱 **전체 스냅샷**(주차 중인 로봇 포함)을 보냅니다.

| 오프셋 | 크기 | 타입 | 필드 | 설명 |
| :-: | :-: | :-: | :--- | :--- |
| 0 | 2 | u16 | `magic` | `0x5246` (바이트로는 `46 52`) |
| 2 | 1 | u8 | `version` | `1` |
| 3 | 1 | u8 | `type` | `1` = 텔레메트리 스냅샷 |
| 4 | 4 | u32 | `tick` | 시뮬레이터 틱 번호 (하위 32비트) |
| 8 | 8 | f64 | `serverTimeMs` | 서버 시각 (epoch ms) |
| 16 | 2 | u16 | `count` | 로봇 수 (최대 65,535) |
| 18 | 2 | u16 | `reserved` | `0` |
| 로봇 +0 | 2 | u16 | `robotIndex` | 로봇 번호 (`GET /robots` 순서) |
| 로봇 +2 | 4 | f32 | `x` | 위치(m) |
| 로봇 +6 | 4 | f32 | `y` | 위치(m), 화면 아래쪽으로 커짐 |
| 로봇 +10 | 2 | i16 | `heading` | 회전각 rad × 10,000 (−31,416 ~ 31,416) |
| 로봇 +12 | 1 | u8 | `battery` | 0 ~ 100 (%) |
| 로봇 +13 | 1 | u8 | `status` | 상태 코드 0 ~ 7 (설계서 6-2) |
| 로봇 +14 | 1 | u8 | `flags` | bit0 짐 있음 · bit1 활성 알람 · bit2 명령 처리 중 (나머지 0) |
| 로봇 +15 | 1 | u8 | `reserved` | `0` |

- 크기: 로봇 1,000대 = 20 + 16 × 1,000 = **16,020바이트**, 10Hz면 약 **160KB/s**.
- 상태 코드: 0 `IDLE` · 1 `MOVING` · 2 `LOADING` · 3 `CHARGING` · 4 `PAUSED` · 5 `WAITING` · 6 `ERROR` · 7 `OFFLINE`.
  짐 여부는 상태가 아니라 `flags` bit0입니다.
- `flags` bit1(활성 알람)은 해소되지 않은 알람의 관련 로봇 전부에 켜집니다 (데드락 · 충돌 위험이면 2대 이상). 확인(ACKED)해도 해소될 때까지 켜져 있습니다.
  심각도는 담지 않으므로 화면은 알람 목록(REST · `ALARM_*` 이벤트)으로 고리 색을 정합니다.

## 인코딩 규칙

| 필드 | 규칙 |
| :--- | :--- |
| `heading` | 회전각을 −π ~ π로 정규화(Java `Math.IEEEremainder(rad, 2π)`)한 뒤 rad × 10,000을 반올림(0.5는 올림) |
| `battery` | 0 ~ 100으로 자름 |
| `status` · `flags` | 범위 밖이거나 정의되지 않은 비트면 인코딩하지 않고 오류 (조용히 잘못된 값을 보내지 않음) |
| `tick` | 하위 32비트 (10Hz로 약 13년 뒤 0으로 돌아감) |
| `x` · `y` | f32 그대로 |

## 디코딩 규칙

- `magic` · `version` · `type`이 다르거나, 길이가 `20 + 16 × count`와 다르면 **오류**를 냅니다(`TelemetryDecodeError`).
  화면은 그 프레임을 그리지 않고 "버전이 맞지 않습니다" 상태로 둡니다.
- 결과는 필드별 typed array(SoA) — `x` · `y` · `heading`(rad)은 `Float32Array`, `battery` · `status` · `flags`는 `Uint8Array`,
  `robotIndex`는 `Uint16Array`. Worker에서 메인 스레드로 transfer 목록에 넣어 복사 없이 넘깁니다 (설계서 8-1).

## 골든 샘플

| 파일 | 내용 |
| :--- | :--- |
| `telemetry-basic` | 로봇 3대: 짐 실은 이동 · 선반 아래 대기 · 장애(활성 알람) |
| `telemetry-empty` | 로봇 0대 (헤더 20바이트만) |
| `telemetry-limits` | 경곗값: u32 최대 틱, u16 최대 번호, heading ±π와 정규화(3π/2 → −π/2, 2π+0.1 → 0.1), 배터리 0, 모든 flags |

`.json`의 `headingRaw`는 프레임에 저장된 정수 그대로입니다(디코더는 ÷ 10,000으로 rad를 만듭니다).

## 변경 규칙

- 필드 순서 · 크기를 바꾸면 `version`을 올리고 이 문서에 v2를 따로 씁니다. 화면은 모르는 버전을 그리지 않습니다.
- Java 인코더 · TS 디코더 · 이 문서 · 골든 샘플을 **같은 PR**에서 고칩니다.
