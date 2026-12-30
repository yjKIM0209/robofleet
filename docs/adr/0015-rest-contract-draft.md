# 0015. REST 계약 초안: 로봇은 코드로, 이벤트 payload는 REST 응답과 같은 모양

- 상태: 채택 (2026-12-30)
- 관련: 설계서 7-1 · 7-2 · 7-4, `protocol/openapi-v1.yaml` · `protocol/openapi-v1.md` · `protocol/ws-v1.md`, ADR 0002

## 맥락

0-5에서 설계서 7-1의 API 표를 OpenAPI 초안으로 옮기며 화면설계서의 "데이터" 열과 DB 스키마(V1)를 맞춰 보니,
설계서 표만으로는 정해지지 않았거나 그대로 두면 화면 · 서버가 번거로워지는 곳이 있었습니다.

## 결정

1. **로봇은 코드(`AMR-0123`)로 가리킵니다.** 경로 `/robots/{robotCode}`, 필터 `robotCode=`. 숫자 DB id는 밖으로 내보내지 않습니다.
   주소(`/?robot=AMR-0123`) · WebSocket 이벤트 · 엑셀이 모두 코드를 쓰므로 화면에서 id ↔ 코드 변환이 없어집니다.
2. **WebSocket 이벤트 payload = REST 응답 스키마.** `ALARM_RAISED` · `ALARM_UPDATED`는 `Alarm`, `COMMAND_UPDATED`는 `Command`,
   `MISSION_UPDATED`는 `Mission` 전체를 보냅니다. 화면은 받은 객체를 TanStack Query 캐시에 그대로 넣습니다 (설계서 8-4).
3. **`HELLO`에 시뮬레이터 상태(`SimState`)를 싣습니다.** KPI의 "운행 현재 / 상한"을 VIEWER도 보여야 하는데 `GET /sim/config`는 ADMIN 전용이므로,
   접속 직후 `HELLO.sim`, 이후 `SIM_STATE`로 받습니다.
4. **명령 거부도 `202`로 기록합니다.** 권한 · 입력 오류는 `401` · `403` · `400`이지만, 상태 검증 실패(통신 끊김 · 처리 중인 명령 있음)는
   `202` + `status: REJECTED` + `failureReason`으로 답하고 이력(H02)에 남깁니다. 화면은 응답 처리 경로가 하나입니다.
5. **`GET /auth/me`는 로그인하지 않았으면 `401`이 아니라 `{ authenticated: false, role: VIEWER }`.** 401은 "로그인 창을 열고 다시 시도"로만 씁니다.
6. **명령 단계 시각(`sentAt` · `ackedAt`)을 응답에 둡니다.** H02 상세(REQUESTED → SENT → ACKED → DONE 시각)에 필요하므로
   2주차 명령 API와 함께 `V2` 마이그레이션으로 `robot_commands`에 컬럼을 추가합니다.
7. **2주차까지는 이 초안이 프론트 타입의 원본**입니다 (`pnpm api:gen` → `apps/web/src/api/generated/`). 컨트롤러가 생기면 springdoc 출력이 원본이 되고,
   스키마 이름은 초안과 같은 Java DTO(record) 이름으로 맞춥니다. REST에 안 나오는 WebSocket 메시지 DTO는 `OpenApiCustomizer`로 등록해 같은 생성물에 넣습니다.

## 결과

- 좋은 점: 화면이 1주차부터 백엔드 없이 생성 타입 + 목 데이터로 개발할 수 있고, 이벤트 · REST가 같은 타입이라 병합 코드가 단순합니다.
- 감수할 점: 이벤트 크기가 조금 커집니다(알람 하나 수백 바이트 — 텔레메트리 16KB/프레임에 비해 무시할 수준).
  2주차에 springdoc 출력으로 바꿀 때 생성 타입에 작은 차이(필수 표시 · 설명)가 생길 수 있어, 그 PR에서 함께 정리합니다.
- 검토한 대안: 숫자 id 경로(설계서 표 그대로) — 화면에서 코드 → id 조회가 필요해 뺐습니다. 이벤트에 바뀐 필드만 싣기 — 캐시 병합 코드가 종류별로 늘어 뺐습니다.
