# 백엔드 가이드 (backend/api — Spring Boot)

**언제 읽나**: REST · WebSocket 서버, DB, 보안, 엑셀, 정기 작업을 만들거나 고칠 때. 시뮬레이터 자체는 [backend-sim.md](backend-sim.md).
근거: 설계서 7장 · 9장 · 10장 · 13-3, ADR 0007.

## 1. Spring Boot 4 · Jackson 3 — 예제를 그대로 쓰지 않습니다

인터넷 · AI 예제 대부분은 Boot 3 · Jackson 2 기준이라 그대로 쓰면 컴파일이 안 되거나 다르게 동작합니다.

| 항목 | 이 프로젝트 (Boot 4.1 · Jackson 3) | 예전 예제 (쓰지 않음) |
| :--- | :--- | :--- |
| 패키지 | `tools.jackson.databind.*` · `tools.jackson.core.*` | `com.fasterxml.jackson.databind.*` |
| 어노테이션 | `com.fasterxml.jackson.annotation.*` (그대로) | — |
| 매퍼 | `JsonMapper` (불변, 빌더로 생성) | `ObjectMapper` 직접 설정 |
| 전역 설정 | `JsonMapperBuilderCustomizer` 빈 | `Jackson2ObjectMapperBuilderCustomizer` |
| 직렬화기 등록 | `@JacksonComponent` | `@JsonComponent` |
| 예외 | `JacksonException` (unchecked) | `JsonProcessingException` (checked) |

- `spring-boot-jackson2` 호환 모듈은 넣지 않습니다. Jackson 2에 묶인 라이브러리(예: jjwt-jackson)도 피합니다.
- JWT는 Spring Security OAuth2 Resource Server 기본(Nimbus) 인코더 · 디코더를 씁니다.
- Boot 4 스타터 이름이 바뀌었습니다: 웹은 `spring-boot-starter-webmvc`, 테스트는 기술별 `*-test` 스타터(`spring-boot-starter-webmvc-test` 등), Flyway는 `spring-boot-starter-flyway`.
- 새 라이브러리 · 버전 변경은 ADR을 먼저 쓰고 `backend/gradle/libs.versions.toml`에서만 버전을 관리합니다. Boot가 관리하는 것은 버전을 쓰지 않습니다.

## 2. 패키지와 계층 (설계서 9-1)

```text
com.robofleet.api
├─ realtime/   FleetWebSocketHandler, SessionRegistry, TelemetryBroadcaster, FleetClient(세션별 전송), WebSocketConfig
│              (인코더는 녹화기도 같이 쓰도록 sim-core의 com.robofleet.sim.protocol.TelemetryEncoder)
├─ robot/      FleetDirectory — 맵 · 로봇 시드(AMR-0001~), 로봇 번호 ↔ robots.id · 코드 · RobotController(목록 · 상세)
├─ alarm/      AlarmService(저장 스레드 · 확인 · 조회) · AlarmController · AlarmRepository(조건부 UPDATE)
├─ sim/        SimulationRunner(스케줄러와 sim-core를 잇는 유일한 곳, 틱 스레드 작업 큐) · SimController(장애 시나리오 주입)
├─ command/    CommandService(접수 · 저장 스레드 · 조회) · CommandRelay(틱 스레드 상태 전이) · CommandController
├─ mission/  map/  auth/  export/
└─ common/     인증 · 권한 · 오류 응답 · Idempotency · 엑셀 · 보관 정리 · 공개 데모 보호 · health (템플릿 후보)
```

- **`common`은 도메인 패키지를 import하지 않습니다** (도메인 → `common` 한쪽). 도메인 값은 설정 · 인자로 받습니다 (`docs/guide/README.md` 재사용 경계).
- **기능(도메인) 단위 패키지**, 그 안에서 `controller → service → repository`. 다른 기능의 repository를 직접 부르지 않고 service를 부릅니다.
- **엔티티를 응답으로 내보내지 않습니다.** 요청 · 응답은 Java `record` DTO로 변환합니다. 이유: 엔티티를 바꿀 때 API가 같이 깨지지 않게.
- 컨트롤러는 얇게: 검증(`@Valid`) · 변환 · 호출만. 규칙은 service에.
- 시뮬레이션 상태는 `sim/`의 틱 스레드만 바꿉니다. 컨트롤러는 명령을 동시성 큐에 넣고 바로 돌아옵니다 (`202`).

## 3. REST 규칙 (설계서 7-1)

- 기본 경로 `/api/v1`, JSON, 목록은 `page` · `size` · `sort`, 이력 기본 기간은 최근 24시간.
- **오류는 RFC 9457 Problem Details**(`ProblemDetail`)로 통일합니다. `@RestControllerAdvice` 한 곳에서 예외 → 응답으로 바꿉니다.
  - 검증 실패 400(`errors`에 필드별 메시지), 인증 401, 권한 403, 없음 404, 충돌 409, 제한 초과 429.
  - 예상 못 한 예외는 500 + `detail`에 내부 메시지를 넣지 않습니다(로그에만, 추적 ID로 연결).
- 명령 API는 `Idempotency-Key` 필수. 같은 키로 다시 오면 처음 결과를 그대로 돌려줍니다.
- 컨트롤러에 OpenAPI 설명(springdoc)을 붙입니다. 프론트 타입이 여기서 생성됩니다 — API를 바꾸면 프론트 생성물도 같은 PR에서 갱신.
  - 지금 기준은 `protocol/openapi-v1.yaml` 초안입니다(ADR 0015). 컨트롤러는 초안의 경로 · 상태 코드를 따르고, DTO(record) 이름을 초안 스키마 이름과 같게 둡니다
    (`Alarm` · `Command` · `Mission` · `AlarmPage` …). 페이지 응답은 제네릭 대신 이름이 있는 record로 만들어 스키마 이름이 바뀌지 않게 합니다.
  - REST에 안 나오는 WebSocket 메시지 DTO(`WsEvent` 등)는 `OpenApiCustomizer`로 components에 등록해 프론트가 같은 생성물에서 타입을 받게 합니다.

## 4. 데이터베이스 (설계서 10장)

- 스키마 변경은 Flyway 마이그레이션(`V1__init.sql` …)으로만 합니다. 적용된 마이그레이션 파일은 고치지 않고 새 버전을 추가합니다.
  스키마를 바꾸면 `docs/erd/schema.md`(ERD · 설계서와 다른 점)도 같은 PR에서 고칩니다. 라이브 서버 데이터는 데모 데이터라 시작할 때 시드로 다시 만듭니다.
- `spring.jpa.open-in-view=false`. 지연 로딩은 트랜잭션 안에서만, 목록은 fetch join · DTO 조회로 N+1을 막습니다.
- 트랜잭션은 service 메서드 단위. 조회는 `@Transactional(readOnly = true)`.
- **시뮬레이터를 바꾸거나 읽는 요청은 큐로 넘깁니다.** 장애 시나리오 · 로봇 상세(`SimulationRunner.inject` · `inspect`)는 대기열에 넣고,
  틱 스레드가 다음 틱 앞에서(접속자가 없어 틱을 건너뛸 때도) 처리한 뒤 결과를 `CompletableFuture`로 돌려줍니다. 컨트롤러는 최대 2초 기다립니다.
- **원격 명령**(설계서 6-4): HTTP 스레드가 Idempotency-Key · 처리 중 여부를 보고 `REQUESTED`(또는 바로 `REJECTED`)로 저장 · 알린 뒤
  `CommandRelay`에 넘깁니다. 틱 스레드가 100ms마다 `SENT` → (응답 100 ~ 300ms) `ACKED` → 실행 → `DONE`/`FAILED`로 진행하고(통신 오류 2%,
  5초 무응답 `TIMEOUT`), 상태 변화는 `command-writer` 스레드가 조건부 UPDATE("앞 단계일 때만")로 반영한 뒤 `COMMAND_UPDATED`를 발행합니다.
  같은 로봇의 처리 중 명령은 메모리 표(`ConcurrentHashMap.putIfAbsent`)로 막아 동시에 두 개가 들어와도 하나만 받습니다.
- **틱 스레드는 DB를 기다리지 않습니다.** 알람 · 미션 · 명령 이벤트는 비동기 큐로 넘겨 별도 스레드가 묶어서 저장합니다.
  알람은 `SimEventListener`(틱 스레드는 넣기만) → `alarm-writer` 스레드가 최대 200건씩 한 트랜잭션으로 저장하고, 커밋한 뒤 WebSocket으로 알립니다.
- **같은 행을 두 스레드가 바꾸면 조건부 UPDATE 한 번으로** 합니다 (`WHERE status = 'ACTIVE'` 등). 읽고-고치고-저장하면 서로의 값을 덮어씁니다.
- **시드**: 서버가 시작할 때 `FleetDirectory`가 현재 맵 행과 `AMR-0001`부터 로봇 수만큼의 `robots` 행을 넣습니다(없는 것만, 지우지 않음).
  서버가 다시 시작하면 시뮬레이터도 새로 시작하므로, 이전 실행에서 열려 있던 알람은 해소(`CLEARED`)로 바꿉니다.
- **목록 기본 기간**은 최근 24시간이지만, 열린 알람만(`status`가 ACTIVE · ACKED뿐) 찾을 때는 시작 시각을 두지 않습니다 — 알람 콘솔이 하루 넘게 켜진 알람을 놓치지 않게.
- 보관 기간: 알람 · 명령 30일, 미션 7일. 정리 작업은 매일 04:00, 10,000행씩 (설계서 10장, D-12).
- 자동 생성 미션은 완료 때 1행만 저장합니다(진행 이벤트 생략). `robot_state_1s`는 1차에서 만들지 않습니다 (13-3 부하 예산).

## 5. WebSocket 서버 (설계서 7-2 · 9-4 · 13-3)

- 스냅샷은 틱마다 **한 번만 인코딩**하고, 세션마다 `ByteBuffer.duplicate()`로 같은 바이트를 넘깁니다 (전송이 버퍼 위치를 옮기므로 하나를 같이 쓰지 않음).
- **세션마다 전송 전용 스레드 + 대기열 32개**(`FleetClient`). 틱 스레드는 넣기만 하고, 차면 가장 오래된 메시지를 버립니다.
  한 메시지를 1초 넘게 보내는 세션은 1초 점검에서 끊습니다(4500). 느린 세션 하나가 틱 · 다른 세션을 막지 않게 (ADR 0017 — 설계서의 데코레이터 대신).
  **세션에 직접 `sendMessage`하지 말고** 항상 `FleetClient.offer`로 넣습니다 (서블릿 WebSocket은 동시에 두 메시지를 보낼 수 없음).
- **JSON 이벤트는 `EventPublisher.publish(type, payload)`로만** 보냅니다. 순번 `seq` 증가 · 모든 세션 대기열 넣기 · 새 세션 등록(HELLO의 seq)을
  한 잠금 안에서 해서, 접속 순간에 발행된 이벤트도 순번이 어긋나지 않습니다.
- 설정은 `robofleet.sim.*`(시드 · 로봇 수 · 운행 상한 · 접속 0명이면 정지) · `robofleet.ws.*`(상한 · 무조작 · ping · 전송 제한 · 허용 웹 주소), `application.yml`에 기본값과 설명이 있습니다.
- **무료 서버 부하 예산**: 동시 세션 20개(넘으면 종료 코드 4001), `VIEW visible:false` 세션은 1Hz, 30분 동안 `ACTIVE`가 없으면 4002로 종료.
  공개 서버(`ROBOFLEET_PUBLIC_DEMO=true`)에서는 부하 측정 모드 요청을 거부합니다.
- 접속은 1회용 티켓(30초)으로 인증합니다. URL에 JWT를 남기지 않습니다.

## 6. 보안 (설계서 9-5)

- 익명 = VIEWER, 로그인 = OPERATOR · ADMIN. 권한은 메서드 보안(`@PreAuthorize`)으로 컨트롤러에 명시합니다.
- 체험 계정(`operator` · `admin` / `demo`)은 데모 프로필에서만 만듭니다.
- 공개 데모 보호: 방문자가 바꾼 설정 · 정지 · 장애는 5분 뒤 기본값으로 되돌리고, 관리 동작은 계정당 분당 5회(초과 429).
- 엑셀 업로드는 .xlsx · 1MB · 200행 · 압축 해제 크기 제한, 내보내기는 모든 값을 문자열 셀로 (수식 실행 방지).
- 한글 파일명은 `Content-Disposition: attachment; filename*=UTF-8''…`로 보냅니다.
- CORS는 웹 도메인만 허용합니다 (`common/WebCorsConfig`, `/api/**`). 허용 주소는 WebSocket과 같은 `robofleet.ws.allowed-origins` 한 목록을 씁니다 —
  둘로 나누면 한쪽만 고치는 일이 생깁니다. 목록에 없는 출처는 403. 비밀값은 환경 변수로만 받고 코드 · 설정 파일에 쓰지 않습니다.

## 7. 정기 작업 · 로그 · 지표

- 정기 작업(보관 정리 04:00, 공개 데모 5분 복구)은 `@Scheduled`로 서버 안에서 돌립니다. GitHub 예약 워크플로는 쓰지 않습니다.
- 로그는 SLF4J. 틱 루프 안에서는 매 틱 로그를 찍지 않고, 1초 요약이나 이상 상황만 찍습니다.
- 지표 이름은 설계서 9-4의 `robofleet.*`를 그대로 씁니다 (Micrometer). 새 지표는 설계서와 이 가이드에 함께 적습니다.

## 8. 테스트

- 단위 테스트: service · 인코더 · 규칙 (JUnit 5 + AssertJ).
- 웹 계층: `@WebMvcTest` 슬라이스로 컨트롤러 · 오류 응답 형식 확인.
- DB가 필요한 테스트는 Testcontainers(PostgreSQL 17). H2로 대신하지 않습니다 (SQL 방언 차이).
  테스트 클래스에 `@SpringBootTest` + `@Import(TestcontainersConfiguration.class)`를 붙이면 컨테이너 하나를 테스트끼리 공유합니다.
  데이터를 넣는 테스트는 `@Transactional`로 끝나면 되돌립니다. 로컬에서 DB 없이 앱을 띄울 때는 `./gradlew :api:bootTestRun`.
- 골든 샘플: `TelemetryEncoder` 출력이 `protocol/golden/telemetry-*.bin`과 바이트 단위로 같아야 합니다 (`sim-core` 테스트).
  샘플이나 인코더를 바꾸면 `./gradlew :sim-core:exportTelemetryGolden`으로 골든 파일을 다시 만들어 같은 PR에 넣습니다.
- 포맷은 Spotless(google-java-format AOSP, 4칸)가 정합니다. 손으로 맞추지 말고 `./gradlew spotlessApply`.

## 체크리스트

- [ ] Jackson import가 `tools.jackson.*`이고, `ObjectMapper` 예전 설정 코드가 없는가
- [ ] 엔티티가 응답으로 나가지 않는가 (record DTO)
- [ ] 오류가 `ProblemDetail` 형식이고, 500에 내부 메시지가 노출되지 않는가
- [ ] 목록 조회에 N+1이 없는가 (SQL 로그로 확인)
- [ ] 틱 스레드에서 DB · 네트워크를 기다리지 않는가
- [ ] 권한(`@PreAuthorize`)과 `Idempotency-Key`가 명령 API에 있는가
- [ ] API를 바꿨다면 OpenAPI → 프론트 생성 타입도 갱신했는가
- [ ] `./gradlew spotlessCheck build`가 통과하는가
