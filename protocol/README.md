# protocol

Java(백엔드)와 TypeScript(프론트)가 함께 따르는 통신 계약입니다.

| 파일 | 내용 | 기준 구현 · 테스트 |
| :--- | :--- | :--- |
| [`map-v1.md`](map-v1.md) | 맵 JSON v1 (노드 · 엣지 · 스테이션 · 충전소 · 구역) | Java `WarehouseMapGenerator` · TS `src/protocol/map.ts` |
| [`maps/warehouse-v1.json`](maps/warehouse-v1.json) | 기본 창고 맵 골든 파일 (60 × 40) | Java: 생성 결과와 바이트 비교, TS: 규칙 검사 |
| `telemetry-v1.md` | 텔레메트리 바이너리 레이아웃 (헤더 20바이트 + 로봇당 16바이트, 리틀 엔디언) | 0-3에서 작성 |
| `golden/` | 텔레메트리 골든 샘플(`.bin`)과 기대값(`.json`) | 0-3에서 작성 |

- 이 폴더가 바뀌면 CI의 web · backend 작업이 둘 다 실행됩니다.
- 계약을 바꾸면 Java · TS 구현, 이 폴더의 명세, 골든 파일을 **같은 PR**에서 고칩니다.
