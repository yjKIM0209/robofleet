# ADR (Architecture Decision Records)

설계서 2장의 결정을 한 건씩 남깁니다. 형식: `NNNN-짧은-제목.md` (상태 · 맥락 · 결정 · 결과).

| ADR | 제목 | 상태 |
| :-: | :--- | :--- |
| [0001](0001-backend-java-spring.md) | 백엔드 Java 21 + Spring Boot 4.1 | 채택 |
| [0002](0002-rest-plus-websocket.md) | REST + 순수 WebSocket 혼합 | 채택 |
| [0003](0003-binary-telemetry-json-events.md) | 텔레메트리 바이너리, 이벤트 JSON | 채택 |
| [0004](0004-pixijs-webgl.md) | 렌더링 PixiJS 8 (WebGL) | 채택 |
| [0005](0005-server-side-deadlock-collision.md) | 데드락 · 충돌 판정은 서버 | 채택 |
| [0006](0006-monorepo.md) | 저장소 하나(모노레포), 배포는 분리 | 채택 |
| [0007](0007-version-policy.md) | 검증된 안정 버전 고정 (2단계 규칙) | 채택 |
| [0008](0008-ide-setup.md) | IDE: VS Code + IntelliJ 무료 + Claude Code | 채택 |
| [0009](0009-no-redis.md) | Redis 미도입 | 채택 |
| [0010](0010-demo-mode-recording.md) | 데모 모드 = 녹화 재생 | 채택 |
| [0011](0011-ci-single-gate.md) | CI 한 파일 + 필수 체크 `ci-ok` 하나 | 채택 |
| [0012](0012-map-operation-rules.md) | 맵 운영: 동시 운행 상한 + 선반 아래 주차 + 일방통행 (설계서 6-5 · 6-6) | 채택 |
| [0013](0013-history-table-excel.md) | 이력 표 TanStack Table + 엑셀은 서버 Apache POI | 채택 |
| [0014](0014-static-first-hosting.md) | 공개 배포 = 정적 데모 상시 + 라이브 서버 선택 (무료 지속 운영) | 채택 |
| [0015](0015-rest-contract-draft.md) | REST 계약 초안: 로봇은 코드로, 이벤트 payload는 REST 응답과 같은 모양 | 채택 |
| [0016](0016-sim-port-bfs-routing.md) | 시뮬레이터 이식: 경로 탐색은 BFS, 시작 배치도 운행 상한 안에서 | 채택 |
| [0017](0017-realtime-send-and-live-fallback.md) | 실시간 방송: 세션별 전송 스레드 + 최신 우선 대기열, 웹은 라이브 우선 · 미리보기 자동 전환 | 채택 |
