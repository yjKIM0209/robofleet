# backend 규칙 (Java 21 + Spring Boot 4.1)

자세한 규칙 · 이유 · 예시는 `docs/guide/`에 있습니다. **작업 전에 해당 가이드를 먼저 읽습니다.**

| 작업 | 가이드 |
| :--- | :--- |
| API · DB · 보안 · WebSocket 서버 · 엑셀 · 정기 작업 (`api/`) | `docs/guide/backend-java.md` |
| 시뮬레이터 · 통행 규칙 · 배차 · 녹화 (`sim-core/`) | `docs/guide/backend-sim.md` |
| 공통 작업 순서 · 디버깅 · 커밋 전 자가 검증 | `docs/guide/00-workflow.md` |

## 꼭 지킬 것

- `sim-core`는 순수 Java(Spring 의존 금지), 의존 방향은 `api → sim-core` 한쪽뿐.
- 시뮬레이션 상태는 틱 스레드(100ms)만 바꾼다. 외부 명령은 동시성 큐로. 틱 스레드는 DB를 기다리지 않는다.
- `sim-core`는 결정적: 시계 · 난수(`SplittableRandom`) 주입, `HashMap` 순회 순서 의존 금지, 병렬 처리 금지.
- **JSON은 Jackson 3** (`tools.jackson.*`, `JsonMapper`, `JsonMapperBuilderCustomizer`, `@JacksonComponent`). Boot 3 · Jackson 2 예제를 그대로 쓰지 않는다.
- 엔티티를 응답으로 내보내지 않는다(record DTO). 오류는 RFC 9457 `ProblemDetail`, 명령 API는 `Idempotency-Key` 필수.
- `api/common`(인증 · 오류 · 엑셀 · 데모 보호 등)은 도메인 패키지를 import하지 않는다 — 다음 프로젝트 템플릿 후보 (`docs/guide/README.md` 재사용 경계).
- 스키마는 Flyway 마이그레이션(`api/src/main/resources/db/migration`)으로만. 적용된 파일은 고치지 않고 새 버전을 추가. DB가 필요한 테스트는 `@Import(TestcontainersConfiguration.class)` (Docker 필요, H2 금지).
- 스키마 변경 시 `docs/erd/schema.md`도 함께 고친다. 버전은 `gradle/libs.versions.toml`에서만 (Boot 관리 의존성은 버전 없이).
- 무료 서버 부하 예산(동시 세션 20 · 숨긴 탭 1Hz · 30분 무조작 종료 · 공개 서버 부하 측정 거부)을 지킨다 (설계서 13-3).
- 끝나기 전에 `./gradlew spotlessApply` 후 `./gradlew spotlessCheck build`.
