# 0001. 백엔드 Java 21 + Spring Boot 4.1

- 상태: 채택 (2026-12-30)
- 관련: 설계서 2장 ADR 001, 4-2 · 9장, ADR 0007

## 맥락

백엔드는 100ms 틱 시뮬레이터(로봇 1,000대), WebSocket 방송, REST · 인증 · DB · 엑셀을 한 서버에서 처리해야 합니다.
시뮬레이터는 CPU를 꾸준히 쓰고, 틱 스레드 하나와 요청 처리 스레드들이 동시에 돌아갑니다.

## 결정

Java 21(LTS) + Spring Boot 4.1로 만듭니다. 시뮬레이터는 Spring에 의존하지 않는 순수 Java 모듈(`sim-core`)로 분리합니다.

## 결과

- 좋은 점: 국내 엔터프라이즈 백엔드에서 가장 널리 쓰이는 스택이라 참고 자료 · 도구가 많습니다.
  JIT 컴파일된 시뮬레이터 성능, 동시성 도구(`ScheduledExecutorService`, 동시성 큐, 가상 스레드), Spring Security · Data JPA · Flyway ·
  Actuator(Micrometer)를 바로 씁니다. 앞으로 만들 다른 프로젝트와 스택을 통일합니다.
- 감수할 점: 초기 코드량이 FastAPI보다 많습니다. Boot 4 · Jackson 3로 바뀐 부분은 인터넷 예제와 달라 주의가 필요합니다
  (`docs/guide/backend-java.md` 1장).
- 검토한 대안: FastAPI(초기 생산성은 높지만, 틱 루프 성능과 타입 안정성, 스택 통일 면에서 불리).
