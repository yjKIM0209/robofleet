# protocol

Java(백엔드)와 TypeScript(프론트)가 함께 따르는 통신 계약입니다.

| 파일 | 내용 | 기준 구현 · 테스트 |
| :--- | :--- | :--- |
| [`map-v1.md`](map-v1.md) | 맵 JSON v1 (노드 · 엣지 · 스테이션 · 충전소 · 구역) | Java `WarehouseMapGenerator` · TS `src/protocol/map.ts` |
| [`maps/warehouse-v1.json`](maps/warehouse-v1.json) | 기본 창고 맵 골든 파일 (60 × 40) | Java: 생성 결과와 바이트 비교, TS: 규칙 검사 |
| [`telemetry-v1.md`](telemetry-v1.md) | 텔레메트리 바이너리 v1 (헤더 20바이트 + 로봇당 16바이트, 리틀 엔디언) | Java `TelemetryEncoder` · TS `src/protocol/telemetry.ts` |
| [`golden/`](golden/) | 텔레메트리 골든 샘플(`telemetry-*.bin`)과 기대값(`.json`) 3쌍 | Java: 인코딩 결과와 바이트 비교, TS: 디코딩 · 인코딩 비교 |
| [`ws-v1.md`](ws-v1.md) | WebSocket 메시지 (이벤트 봉투 · 이벤트 종류 · 제어 메시지 · 종료 코드) | 서버 `realtime/` · 프론트 `worker/` (1주차~) |
| [`openapi-v1.yaml`](openapi-v1.yaml) · [`openapi-v1.md`](openapi-v1.md) | REST API v1 초안 (OpenAPI 3.1) + WebSocket 메시지 스키마 · 요약 문서 | TS: `pnpm api:gen` → `src/api/generated/` (`api:check`로 차이 검사), Java: 2주차 컨트롤러 |

- 이 폴더가 바뀌면 CI의 web · backend 작업이 둘 다 실행됩니다.
- 계약을 바꾸면 Java · TS 구현, 이 폴더의 명세, 골든 파일을 **같은 PR**에서 고칩니다.
