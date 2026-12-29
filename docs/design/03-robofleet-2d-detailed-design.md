# RoboFleet 2D 상세 설계서: 창고 로봇 1,000대 실시간 관제 대시보드

> 문서 버전 v1.6 (2026-12-29) · 이전 버전 v1.5 · v1.4 · v1.3 · v1.2 · v1.1(2026-12-24) · v1.0(2026-12-08)은 `_이전버전_20261224/`에 보관 · 관련 문서: `01` 표준 아키텍처(1-1 버전 선정 원칙 · 1-2 저장소 구성 · 1-3 IDE 표준), `02` #8 RoboFleet 2D 기획, `04` 화면설계서 v1.7(화면 · 영역 명세, 우선순위, 내비게이션)

> [!TIP]
> **한 줄 요약**
> **Java 21 + Spring Boot 4.1** 서버가 로봇 1,000대(동시 운행 상한 100대, 나머지는 선반 아래 주차)를 시뮬레이션해 **WebSocket 바이너리(10Hz)** 로 보내고, 브라우저는 **Web Worker + PixiJS 8**로 60fps 관제 화면을 그립니다. 조회 · 명령 · 알람 처리는 **REST**로 합니다. 저장소는 하나로 묶고(모노레포), 배포는 분리합니다. 모든 버전은 **최신이 아닌 검증된 안정 버전**으로 고정합니다.

> [!IMPORTANT]
> **v1.1 ~ v1.6 변경 요약 (2026-12-24 ~ 12-29)**
> - **무료 지속 공개 (v1.6)**: 공개 URL은 서버 없이 도는 정적 사이트(데모 모드 기본), 라이브 서버는 선택 — Oracle이 회수하거나 조건을 바꿔도 공개 URL은 계속 동작. 무료 서버 부하 예산(동시 20 · 숨긴 탭 1Hz · 30분 무조작), 시뮬레이터 빈틈 6건 보완, 실시간 처리 구현 규칙 — 2 · 4-3 · 6 · 7 · 8-7 · 9-2 · 10 · 13 · 14
> - **운영 결정 (v1.5)**: 결정 질문 28개 확정, 공개 데모 보호(5분 뒤 자동 복구 · 분당 5회), 이력 보관(알람 · 명령 30일, 미션 7일), 접속자 0명이면 시뮬레이터 일시정지 — 9-2 · 9-5 · 10 · 13 · 부록 A
> - **내비게이션 (v1.4)**: 상단 메뉴 유지(사이드 메뉴 없음), 메뉴는 `menu.ts` 한 곳에서 정의, 권한별 노출 · 현재 위치 · 권한 없음 · 없는 주소 · 데모 모드 · 좁은 화면 규칙. DB 메뉴관리 · 화면 탭(MDI)은 넣지 않음 — 1-2 · 5-2 · 8-6
> - **따라가기 (v1.3)**: 로봇을 선택하면 상세 탭이 열리고 맵이 그 로봇을 따라감(기본 켜짐). 드래그 · 맞춤 · Esc · 선택 해제로 끄고, 따라가는 동안 "따라가는 중" 칩 표시 — 8-3 · 8-4 · 8-5
> - **짐 여부 표시 (v1.2 · v1.3)**: 색은 상태에만 쓰고 짐 여부는 모양으로 — 빈 로봇은 상태색 테두리, 짐 실은 로봇은 채운 원(줌과 관계없이 같은 모양), 통신 끊김은 점선 테두리 — 6-2 · 8-3 · 8-5
> - **맵 운영 규칙 B안**: 로봇 1,000대 보유 · **동시 운행 상한 100대**, 쉬는 로봇은 **선반 아래 주차**, **빈 로봇만 선반 밑 통과**(짐을 실은 로봇은 통로만), 통로 **일방통행** + 외곽 반시계 순환 — 6-1 · 6-5 · 6-6 · 9-2 · 9-3, ADR 012
> - **성능 측정 분리**: 렌더링은 **부하 시나리오**(1,000대 전부 이동), 처리량 · 규칙 준수는 **운영 시나리오**(상한 100) — 1-3 · 11
> - **선반 밑 이동의 표현과 검증**: 선반 아래 로봇은 반투명 + 선반 틀을 위에 겹쳐 그림, `RULE_VIOLATION` 알람, 매 틱 불변식 검사 + CI 속성 테스트 — 6-3 · 6-7 · 8-3
> - **`04` 화면설계서 반영**: 로그인 모달 · 관리자 패널 · 이력 3화면 + 엑셀 · 벤치마크 페이지 · 다크/라이트 테마, 화면 · 기능별 **우선순위 P0~P2** — 1-2 · 4 · 7-1 · 8-5 · 9-5 · 12-1
> - `04`의 결정 질문 28개는 2026-12-24 **추천안으로 확정**했습니다. 해당 내용에는 **[확정 · 질문 ID]** 를 붙였고 전체 목록은 부록 A에 있습니다.

---

## 1. 개요

### 1-1. 목표

- 창고 로봇(AMR/AGV) **1,000대 보유 · 동시 운행 상한 100대**(관리자가 20~300으로 조정)를 한 화면에서 60fps로 관제합니다. 운행하지 않는 로봇은 선반 아래에 주차합니다.
- 렌더링 한계는 **1,000대가 모두 움직이는 부하 시나리오**로 따로 확인합니다 (11장).
- **알람 발생 → 확인(Ack) → 원격 명령 → 완료**까지 실제 관제 흐름을 시연합니다.
- 렌더링 방식 4종의 성능 차이를 **수치와 그래프**로 제시합니다.
- 통행 규칙(일방통행 · 짐을 실은 로봇은 통로만)을 지키는지 **화면 표시와 자동 테스트**로 보여 줍니다.

### 1-2. 범위

| 구분 | 포함 (4주) | 제외 (후속 과제) |
| :--- | :--- | :--- |
| 화면 | 2D 맵 관제, KPI 바, 알람 콘솔, 로봇 상세(기체 탑뷰) · 원격 명령, 미니맵, 로그인 모달, 관리자 패널, 이력 3화면(알람 · 명령 · 미션) + 엑셀 다운로드, 미션 생성, 벤치마크 페이지, 다크 · 라이트 테마 | 3D 뷰(#10 CubeWMS), RN 태블릿 앱 |
| 서버 | 로봇 시뮬레이터(동시 운행 상한 · 선반 아래 주차 · 일방통행 · 규칙 검사), REST API, WebSocket 스트리밍, 알람 · 명령 · 미션 이력, 엑셀 내보내기 | 실제 로봇 연동, 서버 다중화 |
| 기타 | 성능 벤치마크 자동화(부하 · 운영 시나리오), 데모 모드(녹화 재생), 배포(정적 데모 상시 + 라이브 서버 선택) | 사용자 · 메뉴 관리 화면 |
| 여유 시 (P2) | 히트맵 레이어, 스파크라인, 명령 이력 화면, 알람 상세 드로어, 미션 엑셀 업로드, 데모 구간 이동 · 배속 | 4주 안에 못 하면 README에 2차 계획으로 적음 |

- 화면 · 영역별 명세와 우선순위(**P0** 필수 · **P1** 권장 · **P2** 여유 시)는 `04` 화면설계서 v1.7을 따릅니다. **[확정 · G-2 · G-4]**

### 1-3. 성공 기준 (KPI)

| 항목 | 목표 | 측정 방법 |
| :--- | :--- | :--- |
| 렌더링 | 1,000대 **전부 이동(부하 시나리오)** · CPU 4배 스로틀링에서 프레임 타임 p95 ≤ 16.7ms | Playwright + Chrome 성능 트레이스 |
| 메인 스레드 | 정상 상태에서 50ms 초과 Long Task 0건 | `PerformanceObserver` |
| 메모리 | 10분 연속 실행 시 JS Heap 증가 없음 | 힙 스냅샷 비교 |
| 서버 틱 | 1,000대 기준 틱 처리 p99 ≤ 20ms (주기 100ms) | Micrometer 타이머 |
| 전송량 | 1,000대 기준 클라이언트당 약 160KB/s | 프레임 크기 × 10Hz |
| 시연 | 알람 → Ack → 명령 → 완료 흐름을 1분 안에 재현 | 시나리오 주입 API |
| 상시 공개 | 라이브 서버가 꺼져 있어도 공개 URL에서 관제 화면이 데모 모드로 바로 재생 | 라이브 서버를 끈 상태로 접속 확인 |
| 운영 처리량 | 1,000대 보유 · 운행 상한 100대에서 처리량(건/분) · 효율 실측값 기록 (간이 실험 예상: 약 45~48건/분, 효율 76~83%) | 운영 시나리오 10분 × 3회 중앙값 |
| 규칙 준수 | 운영 시나리오에서 규칙 위반 0건 | `robofleet.sim.rule.violations` 지표 + CI 속성 테스트 |

- 렌더링 · 메인 스레드 · 메모리는 **부하 시나리오**, 처리량 · 규칙 준수는 **운영 시나리오**로 측정합니다 (11장). 전송량은 주차 로봇까지 1,000대를 모두 보내므로 두 시나리오가 같습니다.

---

## 2. 주요 의사결정 (ADR 요약)

각 항목은 저장소의 `docs/adr/`에 개별 문서로 남깁니다.

| ADR | 결정 | 이유 | 검토한 대안 |
| :-: | :--- | :--- | :--- |
| 001 | 백엔드 **Java 21 + Spring Boot 4.1** | 국내 대기업 백엔드 표준, 시뮬레이터 성능과 동시성 도구, 다른 프로젝트(#1 WMS)와 스택 통일 | FastAPI (초기 생산성은 높음) |
| 002 | **REST + 순수 WebSocket** 혼합 | REST는 조회 · 명령, WebSocket은 서버 푸시(텔레메트리 · 이벤트). REST 폴링은 요청 비용 · 지연 · 지터 문제 | REST 폴링, SSE, STOMP |
| 003 | 텔레메트리는 **바이너리**, 이벤트는 **JSON** | 1,000대 기준 JSON 대비 약 1/5 전송량, 디코딩 비용 감소 | 전부 JSON |
| 004 | 렌더링 **PixiJS 8 (WebGL)** | 대량 스프라이트 배치 렌더링에 유리 | Konva(Canvas 2D), 순수 Canvas |
| 005 | **데드락 · 충돌 판정은 서버** | 판정 근거(노드 예약 상태)가 서버에만 있고 알람 이력으로 남겨야 함. 클라이언트는 시각화용 계산만 | 클라이언트 계산 |
| 006 | 저장소 **하나로 묶기**, 배포는 분리 | 계약 변경을 한 PR로 처리, AI 코딩 컨텍스트 통합 | 저장소 2개 |
| 007 | **검증된 안정 버전** 고정 | `01` 문서 1-1 규칙 적용 | 최신 버전 추종 |
| 008 | IDE: **VS Code(프론트) + IntelliJ 무료(백엔드) + Claude Code(루트)** | 언어별로 강한 도구 사용, 무료 범위로 충분 | VS Code 단독, IntelliJ Ultimate |
| 009 | **Redis 미도입** | 서버 1대 구성이라 불필요. 서버를 늘릴 때 Pub/Sub로 도입 | Redis Pub/Sub |
| 010 | 데모 모드 = **녹화 재생** | 시뮬레이터를 TS로 중복 구현하지 않고, 서버 출력 녹화본을 같은 디코더로 재생 | 브라우저 내 시뮬레이터 |
| 011 | CI 한 파일 + 필수 체크 **`ci-ok`** 하나 | 경로 필터로 건너뛴 워크플로가 필수 체크를 "대기 중"으로 남겨 PR 머지를 막는 문제를 피함 | 워크플로 파일 여러 개 |
| 012 | 맵 운영 = **동시 운행 상한 + 선반 아래 주차 + 일방통행** | 간이 실험(6-6)에서 양방향 통로는 100대만 움직여도 약 15건/분에서 막힘. 일방통행 + 빈 로봇 선반 밑 통과는 100대에서 약 48건/분, 150대부터 혼잡 붕괴. 맵을 4배로 키워도 외곽 스테이션이 병목이라 효과가 작음 | 맵 확대, 보유 대수 축소, 양방향 통로 |
| 013 | 이력 표 = **TanStack Table**, 엑셀 = **서버 Apache POI** **[확정 · G-5]** | 엑셀은 서버에서 스트리밍으로 만들어 브라우저 메모리와 무관. 브라우저 엑셀 라이브러리는 npm 배포판 보안 문제(SheetJS) · 관리 중단(ExcelJS), 그리드 제품의 엑셀 기능은 유료(AG Grid · MUI)이거나 라이선스 필요(RealGrid) | AG Grid Community, SheetJS, ExcelJS, RealGrid |
| 014 | 공개 배포 = **정적 데모 상시 + 라이브 서버 선택** | 무료 서버 조건(2026-06 Oracle 한도 축소 · 유휴 회수 · 용량 부족)은 바꿀 수 없음. 공개 URL이 서버에 기대지 않으면 무엇이 꺼져도 계속 동작 (13장) | Oracle 종량제 전환, 유료 호스팅, 잠드는 무료 PaaS |

---

## 3. 시스템 아키텍처

```mermaid
flowchart LR
    subgraph Browser["브라우저 (React 19 + Vite 7)"]
        UI["React UI<br/>KPI · 알람 콘솔 · 명령"]
        Pixi["PixiJS 8 렌더 루프<br/>rAF 60fps · 보간"]
        Worker["Web Worker<br/>WS 수신 · 디코딩 · 히트맵"]
        Worker -->|"Transferable"| Pixi
    end

    subgraph Server["Spring Boot 4.1 (Java 21)"]
        REST["REST 컨트롤러<br/>조회 · 명령 · Ack"]
        WS["WebSocket 핸들러<br/>바이너리 10Hz + JSON 이벤트"]
        Svc["도메인 서비스<br/>알람 · 명령 · 미션"]
        Sim["sim-core<br/>100ms 틱 · A* · 노드 예약<br/>운행 상한 · 주차 · 규칙 검사"]
        REST --> Svc
        Svc --> Sim
        Sim --> Svc
        Sim --> WS
    end

    DB[("PostgreSQL 17")]
    UI <-->|"REST (JSON)"| REST
    WS -->|"WebSocket"| Worker
    Svc --> DB
```

- **실시간 경로**: `sim-core` 틱(100ms) → 스냅샷을 한 번만 인코딩 → 모든 세션에 전송 → Worker가 디코딩 → Transferable로 메인 스레드 전달 → PixiJS가 보간해 60fps로 렌더링.
- **요청 경로**: 화면의 조회 · 명령 · Ack는 REST로 보내고, 그 결과(명령 진행 상태, 알람 변화)는 WebSocket 이벤트로 돌아옵니다.

---

## 4. 기술 스택 & 버전

`01` 문서 1-1 규칙(런타임은 오래 검증된 LTS, 메이저는 GA 6개월 이상, 마이너는 출시 3개월 이상 + 패치 2회 이상)을 적용한 **2026년 12월 기준선**입니다. 착수 당일 각 공식 릴리스 노트로 다시 확인합니다.

### 4-1. 프론트엔드

| 영역 | 선택 (고정 버전) | 용도 · 메모 |
| :--- | :--- | :--- |
| 런타임 · 패키지 | **Node.js 24 LTS**, pnpm (`packageManager` 필드로 고정) | 빌드 · 테스트 |
| 언어 | **TypeScript 5.9.x** | `strict` 모드. 6.0은 과도기, 7.x는 typescript-eslint 정식 지원 후 검토 |
| 프레임워크 | **React 19.2.x**, **Vite 7.3.x** | SPA (SEO가 필요 없으므로 Next.js 미사용) |
| 렌더링 | **PixiJS 8.x** | 맵 · 로봇 레이어 |
| 라우팅 | **React Router 7.18.x** | `/` 관제, `/history/*` 이력, `/bench` 벤치마크 **[확정 · G-2]**. 8.x는 마이너 기준(3개월 + 패치 2회) 미충족 |
| 상태 | **Zustand 5.x**(UI 상태), **TanStack Query 5.x**(REST) | 텔레메트리는 React 상태에 넣지 않음 |
| 표 | **TanStack Table 8.21.x** (헤드리스) | 이력 3화면의 정렬 · 페이지. 엑셀 파일은 서버에서 만듦 **[확정 · G-5]**. 9.x는 GA 6개월 미만 |
| UI | **Tailwind CSS 4.x** + shadcn/ui | 패널 · 테이블 · 다이얼로그. 색 토큰은 CSS 변수 + `data-theme`(다크 기본 · 라이트 전환) **[확정 · G-1]** |
| 차트 | **uPlot 1.6.x** | 스파크라인 · 시계열 (가벼운 Canvas 차트) |
| API 타입 | **openapi-typescript** | 백엔드 OpenAPI 명세 → TS 타입 자동 생성 |
| 품질 | **ESLint 10.x + typescript-eslint 8.x**, Prettier | |
| 테스트 | **Vitest**(Vite 7 호환 버전), **Playwright** | 단위 / E2E · 벤치마크 자동화 |

### 4-2. 백엔드

| 영역 | 선택 (고정 버전) | 용도 · 메모 |
| :--- | :--- | :--- |
| 언어 | **Java 21 LTS** (Eclipse Temurin) | Gradle toolchain으로 고정. 25 LTS는 다음 후보 |
| 프레임워크 | **Spring Boot 4.1.x** 최신 패치 | Web MVC, WebSocket, Validation, Security, Actuator |
| 동시성 | 가상 스레드 (`spring.threads.virtual.enabled=true`) | REST 요청 처리 |
| 실시간 | **Spring WebSocket (STOMP 미사용)** | 바이너리 프레임 = 텔레메트리, 텍스트 프레임 = JSON 이벤트 |
| 시뮬레이터 | 순수 Java 모듈 **`sim-core`** | Spring 의존 없음 → 단위 테스트 · 재현이 쉬움 |
| 데이터 | Spring Data JPA, **Flyway**, PostgreSQL JDBC | 스키마 변경 이력 관리 |
| 보안 | Spring Security + OAuth2 Resource Server(JWT 검증) | 익명 = VIEWER, 로그인 = OPERATOR / ADMIN |
| API 문서 | **springdoc-openapi 3.x** (Spring Boot 4 호환 라인) | Swagger UI, OpenAPI JSON |
| 관측 | Actuator + Micrometer | 틱 처리 시간 · 세션 수 · 송신량 |
| 엑셀 | **Apache POI (poi-ooxml) 5.5.x** (작성 시점 5.5.1 확인) | 이력 내보내기(SXSSF 스트리밍) · 미션 업로드 검증(P2) |
| 테스트 | JUnit · AssertJ (Spring Boot 관리 버전), **Testcontainers**(PostgreSQL) | 통합 테스트는 실제 DB로 |
| 속성 테스트 | JUnit 파라미터 테스트 + 시드 고정 무작위 시나리오 | 통행 규칙 불변식 검사(6-7). 전용 라이브러리(jqwik 등)는 Spring Boot 4의 JUnit 버전과 호환을 확인한 뒤 ADR로 검토 |
| 품질 · 빌드 | Spotless + google-java-format, **Gradle Wrapper**, version catalog | |

### 4-3. 데이터 · 인프라

| 영역 | 선택 | 메모 |
| :--- | :--- | :--- |
| DB | **PostgreSQL 17** | 로컬은 Docker Compose, 라이브 서버는 같은 VM의 Docker. 데모 데이터라 지워져도 시작할 때 시드로 다시 만듦 |
| 웹 호스팅 | **Cloudflare Pages** | 공개 URL의 기본(ADR 014). 정적 파일은 대역폭 · 요청 제한 없음(무료), 파일당 25MiB 이하. 루트 디렉터리 `apps/web` |
| 라이브 서버 (선택) | **Oracle Cloud Always Free A1 VM** + Docker Compose | 2 OCPU · 12GB(2026-06-15부터 축소된 무료 한도), 무료 계정 그대로(카드 · 종량제 전환 안 함). 회수 · 정지돼도 공개 URL은 데모로 동작 |
| 프록시 · HTTPS | Caddy | HTTPS 인증서 자동화, WebSocket 업그레이드 처리 |
| 도메인 | 기본 없음 | 정적 사이트는 `*.pages.dev`, 라이브 서버는 무료 동적 DNS 서브도메인 + Caddy 인증서. 도메인을 사면 연결만 바꿈 |
| CI/CD | GitHub Actions | 검사는 `ci.yml`. 웹 배포는 Pages의 Git 연동, 라이브 서버 이미지는 수동 실행 워크플로 |
| 의존성 갱신 | Renovate (또는 Dependabot) | 패치만 자동 PR(주 1회, 자동 병합 안 함 — 병합하지 않아도 공개 사이트는 마지막 빌드로 계속 동작), 마이너 · 메이저는 ADR 후 수동 |

### 4-4. 버전 고정 방법

- **백엔드**: `java { toolchain { languageVersion = JavaLanguageVersion.of(21) } }`, `gradle/libs.versions.toml`, Spring Boot BOM, Gradle Wrapper 파일 커밋.
- **프론트엔드**: `.nvmrc`(24), `package.json`의 `packageManager` · `engines`, `.npmrc`의 `save-exact=true`, `pnpm-lock.yaml` 커밋.
- **CI**: 로컬과 같은 버전 사용 (`setup-java` 21, `setup-node`는 `.nvmrc` 참조).
- **기준**: 최신이 아니라 지원 기간이 프로젝트 이후까지 넉넉히 남은 안정 라인 (ADR 0007). 2026-12-29 재확인 — Spring Boot 4.1(오픈소스 지원 2027-07-31까지, 4.2는 출시 1개월이라 보류), Node 24(보안 지원 2028-04-30까지), Java 21 · PostgreSQL 17은 직전 LTS · 메이저.

---

## 5. 저장소 구성 & 개발 환경

### 5-1. 저장소 구성 결정

`01` 문서 1-2의 비교에 따라 **저장소는 하나로 묶고(모노레포), 배포는 분리**합니다.

- REST · WebSocket 프로토콜이 바뀌면 **Java 인코더 · TS 디코더 · 명세 · 골든 샘플을 한 PR**에서 함께 수정합니다.
- Claude Code를 저장소 루트에서 실행하면 프론트 · 백엔드 · 문서를 **한 세션**에서 다룰 수 있습니다.
- 프론트 빌드를 Spring Boot jar에 넣어 함께 배포하는 방식은 사용하지 않습니다. CDN · 독립 배포 · 응답 헤더 제어 장점을 잃고, 화면만 고쳐도 백엔드를 다시 배포해야 하기 때문입니다.

### 5-2. 디렉터리 구조

```text
robofleet/
├─ apps/
│  └─ web/                      # React 19 + Vite 7 + PixiJS 8
│     ├─ src/
│     │  ├─ app/                # 라우팅, 레이아웃, 프로바이더, menu.ts(메뉴 정의)
│     │  ├─ pages/              # monitor · history · bench (React Router)
│     │  ├─ features/           # alarms, robots, commands, missions, admin
│     │  ├─ theme/              # 색 토큰 (다크 · 라이트)
│     │  ├─ render/             # PixiJS 레이어(선반 틀 · 반투명 포함), 보간, LOD
│     │  ├─ worker/             # fleet.worker.ts (WS 수신 · 디코딩 · 히트맵)
│     │  ├─ protocol/           # 바이너리 디코더 (protocol 명세 구현)
│     │  └─ api/                # openapi-typescript 생성 타입 + 클라이언트
│     ├─ bench/                 # 벤치마크 변형 A~D, Playwright 스크립트
│     └─ CLAUDE.md
├─ backend/                     # IntelliJ에서 이 폴더를 연다
│  ├─ sim-core/                 # 순수 Java: 그래프, A*, 노드 예약, 데드락, 배차 · 주차, 규칙 검사
│  ├─ api/                      # Spring Boot: REST, WebSocket, JPA, Security
│  ├─ gradle/libs.versions.toml
│  ├─ settings.gradle.kts
│  └─ CLAUDE.md
├─ protocol/
│  ├─ telemetry-v1.md           # 바이너리 레이아웃 명세
│  └─ golden/                   # 골든 샘플 (.bin + 기대값 .json)
├─ docs/
│  ├─ adr/                      # 0001-backend-java.md ...
│  ├─ bench/                    # 벤치마크 결과 CSV(render-* 부하 · ops-* 운영) · 그래프
│  ├─ design/                   # 03 상세설계서 · 04 화면설계서 사본
│  └─ erd/
├─ .github/workflows/           # ci.yml(web · backend · ci-ok), deploy.yml
├─ .vscode/                     # extensions.json, settings.json
├─ .editorconfig  .gitattributes  .nvmrc
├─ docker-compose.yml           # postgres:17
├─ pnpm-workspace.yaml
└─ CLAUDE.md                    # 저장소 전체 규칙
```

### 5-3. IDE 세팅

#### (1) 역할 분담

| 작업 | 도구 | 여는 위치 |
| :--- | :--- | :--- |
| 프론트엔드 · 프로토콜 · 문서 | **VS Code** | 저장소 루트 |
| 백엔드 (Java) | **IntelliJ IDEA (무료)** | `backend/` |
| AI 코딩 | **Claude Code (CLI)** | 저장소 루트 (IDE 통합 터미널 또는 외부 터미널) |
| DB | **DBeaver** | 로컬 Docker · 운영 DB |
| API 확인 | Swagger UI(springdoc) + VS Code REST Client | `.http` 파일을 저장소에 보관 |

#### (2) VS Code (기존 환경 유지)

- **권장 확장** (`.vscode/extensions.json`에 기록): ESLint, Prettier, Tailwind CSS IntelliSense, Vitest, Playwright Test, REST Client, EditorConfig, Claude Code.
- **설정** (`.vscode/settings.json`): 저장 시 포맷, Prettier를 기본 포매터로 지정, `files.watcherExclude` · `search.exclude`에 `backend/**/build`, `backend/.gradle`, `**/node_modules` 추가.
- **Java 확장은 설치하지 않습니다.** 백엔드는 IntelliJ에서만 열어 두 IDE가 같은 Gradle 프로젝트를 중복으로 인덱싱 · 빌드하지 않게 합니다.

#### (3) IntelliJ IDEA 무료 버전

- **설치**: 통합 설치본을 받아 구독 없이 사용합니다. 2025.3부터 Community/Ultimate 구분 없이 하나의 설치본이며, 구독이 없으면 무료 기능으로 동작합니다.
- **프로젝트 열기**: `backend/settings.gradle.kts`를 Gradle 프로젝트로 엽니다.
- **JDK**: Project SDK = Temurin 21, Gradle JVM = Project SDK.
- **실행**: `ApiApplication`의 main 실행 구성(프로필 `local`)을 사용하고, 테스트는 Gradle로 실행해 CI와 같은 결과를 냅니다.
- **코드 스타일**: google-java-format 플러그인 + Spotless (CI와 같은 규칙).
- **플러그인**: Claude Code [Beta].

| 무료 버전에 없는 기능 (Ultimate 전용) | 대안 |
| :--- | :--- |
| Spring 전용 자동완성 · 빈(Bean) 탐색 · Spring 다이어그램 | Actuator `/actuator/beans`, `/actuator/mappings`, 생성자 주입 + 명확한 패키지 구조 |
| 데이터 조회 · SQL 작업 | DBeaver |
| HTTP 요청 테스트 도구 | Swagger UI, VS Code REST Client |

> [!NOTE]
> **30일 Ultimate 체험 활용 팁**
> 체험 기간은 한 번뿐이므로, 백엔드 작업이 가장 많은 **2주차(관제 도메인 · 보안 구현) 시작일**에 켜는 것을 권장합니다. 체험이 끝나도 같은 IDE에서 무료 기능으로 계속 사용할 수 있습니다.

#### (4) Claude Code

- **저장소 루트에서 실행**해 프론트 · 백엔드 · 프로토콜 · 문서를 한 세션에서 다룹니다. 같은 파일을 두 세션이 동시에 고치지 않도록 기본은 루트 세션 하나만 씁니다.
- **CLAUDE.md 구성**
  - 루트 `CLAUDE.md`: 전체 구조, 실행 명령, 공통 규칙, 버전 정책 요약 (200줄 이내 권장)
  - `apps/web/CLAUDE.md`: 프론트 규칙 (예: 텔레메트리는 React 상태에 넣지 않는다, 렌더 코드는 `render/`에만)
  - `backend/CLAUDE.md`: 백엔드 규칙 (예: 시뮬레이션 상태는 틱 스레드만 변경, DB 저장은 비동기 큐)
  - 하위 폴더의 `CLAUDE.md`는 Claude가 그 폴더의 파일을 다룰 때 자동으로 읽힙니다.
- **IDE 연동**: VS Code 확장 · JetBrains 플러그인을 설치하면 변경 사항을 IDE의 diff 화면으로 보고, 편집기에서 선택한 코드를 바로 공유할 수 있습니다. 외부 터미널에서 실행했다면 `/ide` 명령으로 연결합니다. JetBrains 플러그인은 CLI를 포함하지 않으므로 CLI를 먼저 설치합니다.
- **주의**: JetBrains IDE에서 편집 자동 승인 모드를 켜 두면 IDE 설정 파일까지 바뀔 수 있으므로, 백엔드 작업 중에는 편집 승인을 수동으로 유지합니다.

#### (5) 공통 설정 파일 (Windows 개발 환경 기준)

- `.editorconfig`: UTF-8, LF, 들여쓰기 (TS 2칸 / Java 4칸).
- `.gitattributes`: `* text=auto eol=lf`, `*.bat text eol=crlf`, `*.bin binary`. Windows에서 `gradlew` · 셸 스크립트가 CRLF 때문에 실패하는 문제를 막습니다.
- **Docker Desktop (WSL 2 기반)**: 로컬 PostgreSQL과 Testcontainers 실행에 필요합니다.

---

## 6. 도메인 설계

### 6-1. 창고 맵: 노드-엣지 그래프

- **격자**: 1m 격자 60 × 40(2,400칸). 칸 하나가 노드 하나이고, 이웃한 칸끼리 엣지로 잇습니다.
- **노드**: `id`, `x`, `y`(m), `type` — `AISLE`, `RACK`, `STATION_PICK`, `STATION_DROP`, `CHARGER`. 따로 `PARKING` 노드를 두지 않고 **선반 칸(`RACK`)을 주차 자리**로 씁니다.
- **엣지**: `from`, `to`, `length`, `kind`(`AISLE` · `UNDER_RACK`), `oneway`(방향), `speedLimit`. 한쪽 끝이 선반 칸이면 `UNDER_RACK`입니다.
- **배치**: 2행짜리 선반 블록 사이마다 가로 통로, 세로 통로 7개, 외곽 2칸 순환로. 선반 열 중 6개는 **통과 전용 열**(주차 금지 · 양방향)입니다.
- **스테이션 · 충전소**: 피킹 P1~P15(왼쪽 외곽), 하역 D1~D15(오른쪽 외곽), 충전소 40개(위 · 아래 외곽). 모두 외곽 순환로 바깥 줄의 **포켓 칸**으로, 그 칸이 목적지인 로봇만 들어갑니다. 순환로 안쪽 차선은 늘 비어 있어 작업 · 충전 중인 로봇이 순환로를 막지 않습니다(화면설계서 프로토타입에서 1,000대로 확인).
- **구역(Zone)**: 10m × 10m 단위 24개(A1~F4). 혼잡도 · 히트맵 집계와 위치 표시에 씁니다.
- 맵은 시드 고정 생성기로 만들고, JSON은 `warehouse_maps.graph`(JSONB)에 저장합니다. 화면은 `GET /api/v1/maps/current`로 한 번만 받습니다.

### 6-2. 로봇 상태 코드

| 코드 | 상태 | 의미 |
| :-: | :--- | :--- |
| 0 | `IDLE` | 대기 |
| 1 | `MOVING` | 이동 중 |
| 2 | `LOADING` | 적재 · 하역 |
| 3 | `CHARGING` | 충전 중 |
| 4 | `PAUSED` | 원격 일시정지 |
| 5 | `WAITING` | 다음 노드 예약 대기 |
| 6 | `ERROR` | 장애 |
| 7 | `OFFLINE` | 통신 끊김 |

- **짐 여부는 상태가 아닙니다.** 텔레메트리 `flags` bit0(적재)로 따로 보내고, 화면에서는 "짐 있음 / 빈 로봇"이라고 불러 상태 `LOADING`(적재 · 하역 작업 중)과 구분합니다.

### 6-3. 알람 규칙

| 유형 | 발생 조건 | 심각도 | 자동 해제 조건 |
| :--- | :--- | :--- | :--- |
| `DEADLOCK` | 대기 그래프에 순환이 생기고 3초 이상 지속 (자연 발생 기준 시간은 1주차 실측으로 조정 — 9-3) | CRITICAL | 순환 해소 |
| `COLLISION_RISK` | 두 로봇 중심 거리 0.8m 미만 | MAJOR | 거리 회복 |
| `LOW_BATTERY` | 배터리 20% 미만 (10% 미만이면 MAJOR) | MINOR | 충전 시작 |
| `ROBOT_FAULT` | 장애 시나리오 주입. 고장 부위 `component`(`LIDAR` · `DRIVE_L` · `DRIVE_R` · `BUMPER` · `BATTERY`, 기본 무작위)를 함께 기록 | CRITICAL | `RESET` 명령 성공 |
| `LONG_WAIT` | `WAITING` 상태 30초 이상 | MINOR | 이동 재개 |
| `RULE_VIOLATION` | 틱 불변식 검사 실패 — 짐을 실은 로봇이 선반 칸에 있음, 일방통행 역주행, 한 칸에 로봇 2대 (6-7) | MAJOR | 위치가 정상으로 돌아옴 |

- 알람 상태: `ACTIVE` → `ACKED`(운영자 확인) → `CLEARED`(조건 해소). 확인 없이 해소되면 `ACTIVE` → `CLEARED`.
- `RULE_VIOLATION`은 정상 운영에서 0건이어야 합니다. 생기면 시뮬레이터 버그이므로 CI 속성 테스트(6-7)로 먼저 막습니다.

### 6-4. 원격 명령 상태

```mermaid
stateDiagram-v2
    [*] --> REQUESTED: POST 명령 (202)
    REQUESTED --> REJECTED: 권한 · 상태 검증 실패
    REQUESTED --> SENT: 다음 틱에 로봇으로 전달
    SENT --> ACKED: 로봇 수신 확인
    ACKED --> DONE: 실행 완료
    SENT --> FAILED: 실행 불가
    ACKED --> FAILED: 실행 중 오류
    SENT --> TIMEOUT: 5초 내 응답 없음
    ACKED --> TIMEOUT: 5초 내 완료 없음
    DONE --> [*]
    FAILED --> [*]
    TIMEOUT --> [*]
    REJECTED --> [*]
```

- 명령 종류: `PAUSE`, `RESUME`, `RETURN_HOME`, `RESET`, `EMERGENCY_STOP_ALL`, `RESUME_ALL`.
- 시뮬레이터는 로봇 응답 지연(100~300ms)과 실패율(약 2%)을 흉내 내어 실제와 비슷한 상태 변화를 보여 줍니다.
- 관제 화면에서는 **낙관적 업데이트(Optimistic UI)를 쓰지 않습니다.** 실제 로봇 상태가 기준이므로 버튼은 "처리 중" → "완료/실패"로 서버 이벤트에 따라 바뀝니다.
- 같은 로봇에 처리 중인 명령이 있으면 끝날 때까지 그 로봇의 명령 버튼을 막습니다(큐 없음). **[확정 · M02-2]**
- `RETURN_HOME`은 가까운 **선반 아래 대기 위치**(주차)로 보냅니다 (6-6).

### 6-5. 통행 규칙

| 규칙 | 내용 |
| :--- | :--- |
| 일방통행 | 가로 통로는 줄마다, 세로 통로는 열마다 방향을 번갈아 정합니다. 외곽 2칸은 반시계 방향 순환로입니다. |
| 선반 밑 통과 | **빈 로봇만** `UNDER_RACK` 엣지를 씁니다(선반 칸을 지나는 지름길). 짐을 실은 로봇은 `AISLE` 엣지만 씁니다. |
| 통과 전용 열 | 선반 열 6개는 주차 금지 · 양방향 통과 전용입니다. 마주 오는 로봇이 생길 수 있는 곳이라 데드락 시연 지점으로 씁니다 (9-3). |
| 노드 예약 | 다음 칸을 예약해야 움직이고, 한 칸에는 로봇 1대만 있습니다. |
| 멈춘 로봇 | 주차 · 일시정지 · 장애 · 통신 끊김 로봇이 있는 칸은 경로 계산에서 장애물로 봅니다. |

- 경로 계산은 A*에 엣지 허용 조건(적재 여부 · 방향)을 넣어 처리합니다. 막힌 채 2.5초가 지나면 경로를 다시 계산합니다.

### 6-6. 배차 · 주차

- **동시 운행 상한(`maxActive`, 기본 100)**: 미션 수행 · 충전 이동 중인 로봇이 상한보다 적을 때만 새 미션을 배정합니다. 관리자 패널에서 20~300으로 바꾸며 재시작 없이 바로 적용됩니다. **[확정 · P01-3]**
- **상한을 줄이면**: 진행 중인 미션은 끝까지 마치고, 끝난 로봇부터 주차합니다.
- **주차**: 미션을 마친 로봇은 가장 가까운 빈 선반 칸(통과 전용 열 제외)을 예약하고 그 밑으로 들어가 기다립니다.
- **충전**: 배터리 25% 미만인 빈 로봇은 가까운 충전소로 가고, 충전이 끝나면 주차합니다. 짐을 싣고 있으면 미션을 마친 뒤 갑니다.
- **미션 생성**: 자동 생성은 "로봇이 비고 상한에 여유가 있을 때 하나씩" 만드는 방식이라 대기 미션이 쌓이지 않습니다(프로토타입과 같은 방식). 수동 · 업로드 미션은 우선 배정하고 대기열은 500건 상한 — 넘으면 `POST /missions`가 429.

**간이 실험 결과** (60 × 40 격자 · 시드 고정 · 참고값, 1주차 실측으로 교체)

| 조건 | 운행 대수 | 처리량 | 효율 |
| :--- | :-: | :-: | :-: |
| 양방향 통로 | 100 | 약 15건/분 | — |
| 일방통행 + 빈 로봇 선반 밑 통과 | 50 | 약 29건/분 | 97% |
| 일방통행 + 빈 로봇 선반 밑 통과 | **100** | **약 48건/분** | **83%** |
| 일방통행 + 빈 로봇 선반 밑 통과 | 150 | 약 10건/분 (혼잡 붕괴) | 14% |
| 같은 규칙 + 1,000대 보유(나머지 선반 아래 주차) | 100 | 약 45건/분 | 76% |

- 효율 = 로봇 1대당 처리량을 혼잡이 없을 때와 비교한 비율입니다. 맵을 4배로 키운 실험은 외곽 스테이션이 병목이라 큰 차이가 없었습니다.

### 6-7. 규칙 검증

- **매 틱 불변식 검사** (9-2의 7단계): ① 짐을 실은 로봇은 선반 칸에 없다 ② 한 칸에 로봇 1대 ③ 일방통행 엣지를 거꾸로 지나지 않는다 ④ 운행 로봇 수 ≤ `maxActive` (상한을 줄인 직후 진행 중인 미션은 예외)
- **위반 시**: `RULE_VIOLATION` 알람(`detail`에 규칙 이름 · 칸 · 로봇), 지표 `robofleet.sim.rule.violations` 증가, 로그에 시드 · 틱 번호를 남겨 그대로 재현합니다.
- **CI 속성 테스트**: `sim-core` 테스트에서 무작위 시드 여러 개로 10분(6,000틱)씩 돌려 위반 0건 · 상한 준수 · 데드락 자동 해소를 확인합니다. 실패하면 시드를 출력합니다.
- **화면 확인**: 바이너리 v1 그대로 `flags` bit0(적재)와 맵 칸 종류로 위반을 다시 계산해 빨간 점선 고리로 표시합니다 (8-3). 짐 실은 로봇은 채운 원으로 그리므로, 선반 틀 아래에 채운 원이 보이는 것 자체가 이상 신호입니다. 위반을 일부러 만드는 기능은 테스트 코드에만 둡니다.

---

## 7. 통신 설계

### 7-1. REST API

공통 규칙: 기본 경로 `/api/v1`, JSON, 오류 응답은 RFC 9457 Problem Details, 목록은 `page` · `size` · `sort`. 이력 목록의 기본 조회 기간은 최근 24시간입니다. **[확정 · H-1 · H-2]**

| 메서드 | 경로 | 설명 | 권한 |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/login` · `/auth/logout` · `GET /auth/me` | 로그인 (JWT 발급) | 누구나 |
| `POST` | `/ws-ticket` | WebSocket 접속용 1회용 티켓 (30초 유효) | 누구나 (익명은 VIEWER) |
| `GET` | `/health` | 라이브 서버 상태(상태 · 프로토콜 버전 · 세션 수 / 상한). 정적 사이트가 접속 전에 확인 (13-1) | 모두 (인증 없음) |
| `GET` | `/maps/current` | 맵 (노드 · 엣지 · 구역) | VIEWER |
| `GET` | `/robots` · `/robots/{robotId}` | 로봇 목록 · 상세 (현재 미션 · 최근 알람 · `model`(크기 · 최대 적재 · 최고 속도) · `faultComponent`) | VIEWER |
| `POST` | `/robots/{robotId}/commands` | 개별 명령 → `202` + `commandId` (`Idempotency-Key` 필수) | OPERATOR |
| `POST` | `/fleet/commands` | 전체 정지 · 재개 → `202` | ADMIN |
| `GET` | `/commands/{commandId}` · `/commands?status=&type=&robotId=&requestedBy=&from=&to=` | 명령 상태 · 이력 조회 | VIEWER |
| `GET` · `POST` | `/missions` | 미션 목록 · 생성 (출발 · 도착 스테이션 · 우선순위 · 로봇 지정) | VIEWER · OPERATOR |
| `GET` | `/missions/stats?window=60m` | 최근 60분 완료 미션 수 (KPI "시간당 처리량") **[확정 · M01-3]** | VIEWER |
| `GET` | `/alarms?status=&severity=&type=&robotId=&from=&to=` · `/alarms/{alarmId}` | 알람 목록 · 이력 · 상세 | VIEWER |
| `POST` | `/alarms/{alarmId}/ack` | 알람 확인 | OPERATOR |
| `POST` | `/sim/scenarios/{name}` | 장애 시나리오 주입 (`deadlock`, `battery-drain`, `robot-fault`) | ADMIN |
| `GET` · `PUT` | `/sim/config` | 로봇 수(`robotCount`) · 동시 운행 상한(`maxActive`) · 속도 배율 · 자동 데드락 해소 · 부하 측정 모드(`stressMode`) | ADMIN |
| `GET` | `/alarms/export` · `/commands/export` · `/missions/export` | 목록과 같은 필터로 .xlsx 내려받기 (최대 10,000행, 시트: 결과 + 조회 조건) | VIEWER |
| `GET` · `POST` | `/missions/import/template` · `/missions/import?dryRun=true\|false` | 미션 엑셀 업로드(P2): 양식 받기 → 검증 결과 → 정상 행만 등록 (multipart, .xlsx · 1MB · 200행, 등록은 `Idempotency-Key`) **[확정 · H-4 · H03-2]** | OPERATOR |

### 7-2. WebSocket

- **주소**: `wss://api.robofleet.<도메인>/ws/fleet?ticket=<1회용 티켓>`
- **프레임 구분**: 바이너리 프레임 = 텔레메트리 스냅샷, 텍스트 프레임 = JSON 이벤트
- **연결 유지**: 서버가 15초마다 ping, 클라이언트는 끊기면 1초 → 2초 → 4초 … 최대 30초 간격으로 재접속

**텔레메트리 스냅샷 (바이너리 v1, 리틀 엔디언)** — 헤더 20바이트 + 로봇당 16바이트

| 오프셋 | 크기 | 타입 | 필드 | 설명 |
| :-: | :-: | :-: | :--- | :--- |
| 0 | 2 | u16 | `magic` | `0x5246` ("RF") |
| 2 | 1 | u8 | `version` | 1 |
| 3 | 1 | u8 | `type` | 1 = 텔레메트리 스냅샷 |
| 4 | 4 | u32 | `tick` | 시뮬레이터 틱 번호 |
| 8 | 8 | f64 | `serverTimeMs` | 서버 시각 (epoch ms) |
| 16 | 2 | u16 | `count` | 로봇 수 |
| 18 | 2 | u16 | `reserved` | 0 |
| 로봇 +0 | 2 | u16 | `robotIndex` | 로봇 번호 (`GET /robots` 순서) |
| 로봇 +2 | 4 | f32 | `x` | 위치 (m) |
| 로봇 +6 | 4 | f32 | `y` | 위치 (m) |
| 로봇 +10 | 2 | i16 | `heading` | 회전각 rad × 10,000 (−π ~ π) |
| 로봇 +12 | 1 | u8 | `battery` | 0 ~ 100 (%) |
| 로봇 +13 | 1 | u8 | `status` | 6-2 상태 코드 |
| 로봇 +14 | 1 | u8 | `flags` | bit0 적재, bit1 활성 알람, bit2 명령 처리 중 |
| 로봇 +15 | 1 | u8 | `reserved` | 0 |

- 1,000대 기준 한 프레임은 20 + 16 × 1,000 = **16,020바이트**, 10Hz면 약 **160KB/s**입니다.
- B안에서도 바이너리 v1은 바꾸지 않습니다. 주차 로봇도 매 틱 보내고(전체 스냅샷 원칙), 선반 아래 여부와 규칙 위반은 화면이 맵 칸 종류와 `flags` bit0(적재)로 계산합니다.
- Java는 `ByteBuffer`(`ByteOrder.LITTLE_ENDIAN`)로 쓰고, TS는 `DataView`로 읽습니다. 양쪽 모두 `protocol/golden/`의 같은 샘플로 테스트합니다.

**JSON 이벤트** — 모든 이벤트에 순번 `seq`를 붙여, 클라이언트가 누락을 감지하면 REST로 다시 맞춥니다.

```json
{
  "type": "ALARM_RAISED",
  "seq": 1842,
  "ts": 1796712345678,
  "payload": {
    "alarmId": 931,
    "robotCode": "AMR-0123",
    "alarmType": "DEADLOCK",
    "severity": "CRITICAL",
    "relatedRobots": ["AMR-0123", "AMR-0456"]
  }
}
```

이벤트 종류: `HELLO`(프로토콜 버전 · 틱 주기 · 현재 seq), `ALARM_RAISED`, `ALARM_UPDATED`, `COMMAND_UPDATED`, `MISSION_UPDATED`, `FLEET_RESET`(로봇 수가 바뀜 → `GET /robots` 다시 조회) **[확정 · P01-2]**, `SIM_STATE`(전체 정지 · 시나리오 · 부하 측정 모드 · 운행 상한 · 공개 데모 복구 시각).

클라이언트 → 서버 제어 메시지(JSON 텍스트): `{"type":"VIEW","visible":false}`(탭 숨김 → 이 세션만 1Hz로), `{"type":"VIEW","visible":true}`(10Hz 복귀 + 다음 전체 프레임), `{"type":"ACTIVE"}`(사용자 조작 알림, 1분에 최대 1번 — 무조작 타이머 초기화). 서버 종료 코드: `4001` 동시 접속 상한, `4002` 30분 무조작 (13-3).

### 7-3. 접속 · 재동기화 순서

```mermaid
sequenceDiagram
    participant M as 메인 스레드
    participant W as Web Worker
    participant R as REST API
    participant S as WebSocket

    M->>R: GET /maps/current
    M->>R: POST /ws-ticket
    M->>W: start(ticket)
    W->>S: 연결 (ticket)
    S-->>W: HELLO (version, tickHz, seq)
    W-->>M: connected(seq)
    M->>R: 활성 알람 · 진행 중 명령 조회
    Note over M: 이벤트와 REST 결과를 id 기준으로 병합
    loop 100ms마다
        S-->>W: 바이너리 스냅샷
        W-->>M: Float32Array 등 (Transferable)
    end
    S-->>W: 이벤트 (seq)
    W-->>M: 이벤트 전달
    Note over M: seq가 건너뛰면 REST로 다시 조회
```

- 텔레메트리는 매 틱 **전체 스냅샷**이라 별도 재동기화가 필요 없습니다. 재동기화 대상은 알람 · 명령 · 미션 이벤트뿐입니다.

### 7-4. 원격 명령 처리 순서

```mermaid
sequenceDiagram
    participant UI as 관제 화면
    participant API as REST 컨트롤러
    participant SVC as 명령 서비스
    participant SIM as sim-core
    participant WS as WebSocket

    UI->>API: POST 명령 (PAUSE)
    API->>SVC: 권한 · 상태 검증
    SVC-->>API: REQUESTED 저장
    API-->>UI: 202 (commandId)
    Note over UI: 버튼 "처리 중"
    SVC->>SIM: 명령 큐에 추가
    SIM->>SIM: 다음 틱에 적용
    SIM-->>SVC: ACKED → DONE
    SVC-->>WS: COMMAND_UPDATED
    WS-->>UI: COMMAND_UPDATED (DONE)
    Note over UI: 버튼 "완료" (5초 초과 시 TIMEOUT)
```

- 같은 `Idempotency-Key`로 다시 요청하면 새 명령을 만들지 않고 기존 `commandId`를 돌려줍니다.

---

## 8. 프론트엔드 설계

### 8-1. 스레드 구조

- **Worker**: WebSocket 연결 → 바이너리 디코딩 → 필드별 배열(SoA)로 변환 (`x` · `y` · `heading`은 `Float32Array`, `battery` · `status` · `flags`는 `Uint8Array`) → `postMessage`의 transfer 목록으로 복사 없이 전달. 구역별 혼잡도는 1초마다 집계해 함께 전달합니다.
- **메인 스레드**: `FleetBuffer`(최근 스냅샷 3개를 보관하는 링 버퍼)를 PixiJS 티커가 직접 읽어 그립니다. React는 4Hz로 요약 정보(선택 로봇 상세, 상태별 대수)만 구독합니다 (`useSyncExternalStore`).
- `SharedArrayBuffer`는 cross-origin isolation 헤더가 필요하므로 v1에서는 쓰지 않고, 벤치마크 추가 실험 항목으로 둡니다.

### 8-2. 스냅샷 보간

- 렌더 시점 = 현재 시각 − 120ms. 그 시점을 감싸는 두 스냅샷 사이를 선형 보간합니다.
- 회전각은 −π ~ π 범위에서 **가장 짧은 방향**으로 보간합니다.
- 스냅샷이 늦으면 최대 200ms까지만 예측 이동하고 이후에는 정지 표시합니다.
- 서버와 클라이언트 시계 차이는 (수신 시각 − `serverTimeMs`)의 지수 이동 평균으로 보정합니다.

### 8-3. 렌더 레이어

| 레이어 (그리는 순서) | 내용 | 갱신 주기 | 기법 |
| :--- | :--- | :--- | :--- |
| 정적 맵 | 바닥 · 통로 · 선반 바닥 · 스테이션 · 충전소 · 구역 | 맵 변경 시 | 한 번 그려 텍스처로 캐시 |
| 히트맵 (P2) | 구역별 혼잡도 | 1Hz | 저해상도 텍스처 갱신 |
| 경로 | 선택 · 호버 로봇의 A* 경로 (선반 밑 구간은 짧은 점선, 통로는 긴 점선) | 미션 이벤트 시 | Graphics 1개 |
| 로봇 (선반 아래) | 선반 칸에 있는 로봇 (정상이면 모두 빈 로봇 = 테두리) | 매 프레임 | 반투명(알파 0.5) 스프라이트 |
| 선반 틀 | 선반 틀 · 다리, 통과 전용 열(청록 점선), 통행 방향 화살표(토글) | 맵 변경 시 | 텍스처 캐시, **선반 아래 로봇 위에 겹침** |
| 로봇 (통로) | 나머지 로봇 (1,000개까지) | 매 프레임 | 텍스처 아틀라스 1장(채움 · 테두리 · 점선 테두리) + tint(상태색)로 배치 렌더 |
| 오버레이 | 선택 링, 라벨(줌 1.5배 이상) **[확정 · M01-2]**, 알람 마커, 데드락 대기 화살표, 규칙 위반 빨간 점선 고리 · 라벨, "따라가는 중" 칩, KPI 필터 강조 **[확정 · M01-4]** | 매 프레임 | 라벨은 줌 레벨 기준 LOD, BitmapText 사용 |

- **그리는 순서가 곧 의미입니다**: 선반 아래 로봇 → 선반 틀 → 통로 로봇. 정상 통과는 "틀 아래 반투명"으로 보이고, 짐을 실은 로봇이 선반 칸에 있으면 빨간 점선 고리로 표시되어 선반을 뚫고 지나가는 버그와 구분됩니다 (6-7).
- **색 = 상태, 모양 = 짐 여부**: 빈 로봇은 상태색 테두리, 짐 실은 로봇은 상태색으로 채운 원이며, 줌과 관계없이 같은 모양입니다. 통신 끊김은 점선 테두리로 그립니다(짐 여부를 확신할 수 없음). 미니맵처럼 아주 작게 그릴 때는 모두 채운 점입니다. 주차한 로봇은 모두 빈 로봇이라 테두리로 옅게 보여, 일하는 로봇이 눈에 띕니다. (`04` D-8)
- 짐 여부를 색 농도로 나누지 않은 이유: 색은 이미 상태 8종을 나타내고, 맞춤 화면의 로봇 크기에서는 농도 차이가 거의 보이지 않으며 색약 · 라이트 테마에서 더 흐려집니다.
- **클릭 판정**: 균일 그리드 공간 해시로 가까운 로봇만 검사합니다.
- **미니맵**: 별도의 저해상도 렌더를 5fps로 갱신합니다.

### 8-4. 상태 관리 경계

| 데이터 | 저장 위치 | 이유 |
| :--- | :--- | :--- |
| 텔레메트리 | `FleetBuffer` (typed array, React 밖) | 초당 10회 × 1,000대 → React 재렌더 금지 |
| UI 상태 (선택 로봇, 따라가기, 필터, 레이어 토글) | Zustand | 가볍고 구독 단위가 명확 |
| 서버 데이터 (알람 · 미션 · 명령 이력) | TanStack Query | 캐시 · 재시도 · 무효화 |
| 실시간 이벤트 | WebSocket 이벤트 → TanStack Query 캐시 갱신 (`setQueryData`) | REST 결과와 한 곳에서 병합 |

### 8-5. 화면 구성

화면 · 영역별 명세, 상태 · 예외, 우선순위는 `04` 화면설계서 v1.7(HTML 프로토타입 + md)를 기준으로 합니다. 관제는 한 화면(모달 · 드로어)에서, 이력 · 벤치마크는 별도 경로로 엽니다. **[확정 · G-2]**

| ID | 화면 | 경로 | 우선순위 |
| :-: | :--- | :--- | :-: |
| M01 | 관제 메인 | `/` | P0 |
| M02 | 로봇 상세 · 원격 명령 | `/?robot=AMR-0123` | P0 |
| M03 | 알람 대응 흐름 | `/` | P0 |
| M04 | 연결 상태 · 예외 | `/` | P0 |
| A01 | 로그인 | `/` (모달) | P0 |
| P01 | 관리자 패널 | `/` (오른쪽 드로어) | P0 |
| H01 | 알람 이력 | `/history/alarms` | P1 |
| H02 | 명령 이력 | `/history/commands` | P2 |
| H03 | 미션 이력 · 생성 | `/history/missions` | P1 |
| B01 | 벤치마크 결과 | `/bench` | P0 |
| D01 | 데모 모드 | `/?demo=1` | P1 |

- **상단 KPI 바**: 운행(현재 / 상한) · 대기 · 주차 · 충전 · 장애 대수, 활성 알람 수, 시간당 처리량
- **중앙 2D 맵**: 줌/팬, 레이어 토글(경로 · 라벨 · 구역 · 통행 방향 · 히트맵), 범례(색 = 상태 8종, 모양 = 짐 있음 · 빈 로봇 · 통신 끊김, 선반 · 통과 전용 열 · 반투명 · 규칙 위반)
- **우측 패널**: 탭(알람 콘솔 · 로봇 상세), 로봇을 고르면 상세 탭으로 자동 전환 **[확정 · M01-1]**.
- **따라가기**: 로봇을 고르면(맵 클릭 · 코드 검색 · 알람 위치 보기 · 주소 `/?robot=`) 맵이 그 로봇을 부드럽게 가운데에 두며 따라갑니다(기본 켜짐). 맵 드래그 · "맞춤" · Esc · 선택 해제(×) · 상세 패널의 "따라가기" 버튼으로 끄고, 휠 줌은 따라가기를 유지합니다. 따라가는 동안 맵 오른쪽 위에 "AMR-0123 따라가는 중 · 해제(Esc)" 칩을 띄웁니다. (`04` D-9)
- **알람 콘솔**: 알람 정렬은 심각도 → 최신순, CRITICAL은 상단 배너 + 맵 마커 깜박임(소리 없음), 일괄 Ack 없음 **[확정 · M03-1~3]**
- **우하단**: 미니맵 (P1)
- **하단 상태줄** (개발 모드): 연결 상태, FPS, 틱 지연, 수신량, 보유 · 운행 상한 · 주차 대수, 규칙 위반 수
- **최소 화면 폭** 1440px — 그보다 좁으면 오른쪽 패널을 접습니다. **[확정 · G-3]**

### 8-6. 내비게이션

상단 메뉴(관제 · 이력 · 벤치마크)를 유지하고 사이드 메뉴는 두지 않습니다. 관제 화면은 맵 폭이 가장 중요하고 최상위 화면이 3개뿐이기 때문입니다. (`04` D-10)

| 메뉴 | 경로 | 보이는 사람 | 하위 화면 · 탭 |
| :--- | :--- | :--- | :--- |
| **관제** | `/` | 모든 사용자 | 오른쪽 패널 탭: 알람 콘솔 · 로봇 상세(`/?robot=AMR-0123`). 데모 모드: `/?demo=1` |
| **이력** | `/history/alarms` | 모든 사용자 | 화면 안 탭: 알람(/history/alarms) · 명령(/history/commands) · 미션(/history/missions) |
| **벤치마크** | `/bench` | 모든 사용자 | — |
| **관리자 패널 (헤더 버튼)** | 주소 없음 — 관제 위 오른쪽 드로어 | ADMIN | — |
| **로그인 · 사용자 (헤더 오른쪽)** | 주소 없음 — 모달 | 로그인 전: 로그인 버튼 / 후: 이름 · 역할 · 로그아웃 | — |

**메뉴 정의** — 라우터 · 헤더 메뉴 · 이력 탭 · 권한 가드가 모두 이 목록 하나를 읽습니다.

```ts
// apps/web/src/app/menu.ts
export type Role = 'VIEWER' | 'OPERATOR' | 'ADMIN';

export const MENU = [
  { id: 'monitor', label: '관제', path: '/', icon: 'map', minRole: 'VIEWER' },
  { id: 'history', label: '이력', path: '/history/alarms', icon: 'list', minRole: 'VIEWER', inDemo: false,
    tabs: [
      { id: 'alarms', label: '알람', path: '/history/alarms' },
      { id: 'commands', label: '명령', path: '/history/commands' },
      { id: 'missions', label: '미션', path: '/history/missions' },
    ] },
  { id: 'bench', label: '벤치마크', path: '/bench', icon: 'chart', minRole: 'VIEWER' },
] as const;

// 헤더 오른쪽 버튼 (주소 없음 — 관제 위 드로어)
export const HEADER_ACTIONS = [{ id: 'admin', label: '관리자 패널', minRole: 'ADMIN' }] as const;
```

| 규칙 | 내용 | 우선순위 |
| :--- | :--- | :-: |
| 메뉴 정의 | `apps/web/src/app/menu.ts` 한 곳에 id · 이름 · 경로 · 아이콘 · 필요 권한(minRole) · 하위 탭을 두고, 라우터 · 헤더 메뉴 · 이력 탭 · 권한 가드가 모두 이 목록을 읽는다. 메뉴를 바꿀 때는 이 파일만 고친다 | P0 |
| 권한별 노출 | 메뉴 3개는 모두에게 보이고, 관리자 버튼은 ADMIN에게만 보인다. 실제 차단은 서버(Spring Security · API 권한)가 하고, 화면에서 숨기는 것은 편의다 | P0 |
| 현재 위치 | 주소 앞부분으로 헤더 메뉴를 강조한다(/history/* → 이력). 이력 탭도 주소로 강조하고, 브라우저 탭 제목은 "알람 이력 · RoboFleet" 형식 | P0 |
| 이동 방식 | 메뉴와 탭은 실제 링크라 브라우저 뒤로 가기 · Ctrl+클릭(새 탭)이 동작한다. 관제를 떠나면 맵 렌더링은 멈추고 실시간 연결(Worker)은 유지해, 헤더 연결 상태를 계속 보여 주고 돌아오면 바로 최신 화면을 그린다 | P0 |
| 권한 없음 | 권한이 필요한 페이지 주소는 없다(관리자는 드로어). 명령 · 알람 확인처럼 권한이 필요한 동작은 로그인 창(A01)으로 처리하고, API가 403을 주면 "권한이 없습니다" 안내 | P0 |
| 없는 주소 | "찾는 화면이 없습니다" + 관제로 가기 버튼. 정적 호스팅(Cloudflare Pages)은 404.html이 없으면 모든 경로에 index.html을 돌려주고(SPA), 판단은 화면 라우터가 한다 | P1 |
| 데모 모드 | `/?demo=1`에서는 이력 메뉴를 비활성으로 두고 "서버에 연결되면 볼 수 있습니다"를 안내한다(이력은 서버 데이터 필요). 벤치마크는 정적 CSV라 그대로 열린다 | P1 |
| 좁은 화면 | 1440px 이상이 기준(G-3). 메뉴가 3개뿐이라 접지 않고 글자 그대로 두며, 1440px 미만에서는 오른쪽 패널을 접어 버튼으로 연다 | P1 |

- **넣지 않는 것**: 사이드 메뉴 — 맵 폭이 우선(240px 메뉴면 맵이 약 16% 좁아짐) · DB 메뉴관리 화면 — 메뉴가 고정이고 사용자 관리도 범위 밖 · 화면 탭(MDI) — 열 화면이 5개뿐이라 상단 메뉴와 겹침

### 8-7. 실시간 처리 구현 규칙

무료 서버와 평범한 PC에서 문제없이 돌도록 구현할 때 지키는 규칙입니다.

| 대상 | 규칙 |
| :--- | :--- |
| 숨긴 탭 | 그리기가 멈춰도 Worker는 최신 프레임 1개만 보관(버퍼 누적 금지)하고 서버에 `VIEW` 메시지로 알려 1Hz로 낮춤. 다시 보이면 보간 버퍼를 비우고 다음 프레임부터 그림 |
| React 갱신 | 텔레메트리는 React 상태에 넣지 않음(8-4). 로봇 상세 패널 수치는 4Hz로 묶어 구독 |
| 개발 모드 이중 실행 | React 19 StrictMode는 effect를 두 번 실행 — PixiJS 앱 · Worker · WebSocket 생성은 정리 함수와 짝으로 두어 하나만 남게 |
| 렌더러 | PixiJS 렌더러를 WebGL로 고정(측정 일관성). 절전 복귀 등으로 WebGL 컨텍스트를 잃으면 텍스처를 다시 만듦 |
| 해상도 | 해상도 배율 상한 2. 벤치마크는 배율 1로 측정해 PC 간 차이를 없앰 |
| 한글 글자 | BitmapText는 로봇 코드(숫자 · 영문)에만. "규칙 위반" 같은 한글 라벨은 DOM 오버레이나 일반 Text |
| 벤치마크 | GPU 없는 CI에서는 측정하지 않음(동작 확인만). 측정은 고정한 실제 PC의 Chrome에서 |
| 서버 전송 | 스냅샷은 틱마다 한 번만 인코딩. 세션마다 "최신 프레임만" 보내고 밀린 이전 프레임은 버림(`robofleet.ws.dropped`) |
| 엑셀 파일명 | 한글 파일명은 `Content-Disposition: attachment; filename*=UTF-8''...` 형식으로 |

---

## 9. 백엔드 설계

### 9-1. 모듈 구조

- **`sim-core`** (Spring 없음)
  - `graph/`: `WarehouseGraph`, `AStar`
  - `traffic/`: `NodeReservationTable`, `TrafficRules`(일방통행 · 엣지 허용), `WaitForGraph`, `DeadlockDetector`, `ProximityIndex`, `RuleChecker`(틱 불변식)
  - `fleet/`: `Robot`, `FleetSimulator`, `Dispatcher`(운행 상한 · 미션 배정), `ParkingPlanner`(선반 아래 주차 자리), `BatteryModel`
  - `scenario/`: `ScenarioInjector`, `ScenarioRecorder`
- **`api`** (Spring Boot)
  - `realtime/`: `FleetWebSocketHandler`, `SessionRegistry`, `TelemetryEncoder`, `TelemetryBroadcaster`
  - `command/`, `alarm/`, `mission/`, `map/`, `auth/`, `sim/`(`SimulationRunner`: 스케줄러와 `sim-core` 연결), `export/`(엑셀 내보내기 · 업로드 검증, Apache POI)
  - 계층: controller → service → repository. 엔티티는 API 응답에 직접 노출하지 않고 DTO(Java record)로 변환합니다.

### 9-2. 틱 루프 (100ms)

1. 명령 큐 적용 (`PAUSE` 등)
2. 미션 할당 — 운행 로봇이 `maxActive`보다 적을 때만, 주차 중인 가까운 빈 로봇에게 (6-6)
3. 경로 계산 (할당 시 A*, 엣지 허용 조건 = 적재 여부 · 일방통행, 막히면 재계산)
4. 다음 노드 예약 → 이동 (예약 실패 시 `WAITING`)
5. 배터리 소모 · 충전, 25% 미만이면 충전소 미션 생성. 미션을 마친 로봇은 주차 미션 생성
6. 근접 판정(매 틱, 공간 해시) · 데드락 판정(1초마다)
7. 규칙 불변식 검사 (6-7) → 위반 시 `RULE_VIOLATION`
8. 알람 · 미션 · 명령 이벤트 발행 → **비동기 큐**로 DB 저장 (틱 스레드는 DB를 기다리지 않음)
9. 스냅샷 **한 번 인코딩** → 모든 세션에 브로드캐스트

- 단일 스레드 스케줄러(`ScheduledExecutorService`, 100ms 고정 주기)만 시뮬레이션 상태를 바꿉니다. 외부 명령은 동시성 큐로 넘겨 락 없이 처리합니다.
- **결정성**: 시드를 고정한 난수를 사용해 같은 시나리오를 재현합니다. 녹화(데모 모드)와 테스트에 같은 시드를 씁니다. 그래서 `sim-core`에서는 시스템 시계를 직접 읽지 않고(시계 주입), 판단에 HashMap · HashSet 순회 순서를 쓰지 않으며(배열 · 리스트 · LinkedHashMap), 병렬 처리를 하지 않습니다.
- **부하 측정 모드**(`stressMode`): 통행 규칙 · 운행 상한을 끄고 모든 로봇을 움직여 렌더링 부하만 만듭니다 (11-1). 실제 이동 대신 **단순 이동 모델**(규칙 · 충돌 무시, 겹침 허용)을 써서 맵 칸(2,400개)보다 많은 5,000대도 만들 수 있게 합니다. 1,000대 초과는 벤치마크 CLI에서만, 공개 서버에서는 이 모드를 끕니다(13-3). 화면에는 "부하 측정 중" 띠를 표시하고, 이 모드에서는 규칙 검사를 하지 않습니다.
- **접속자 0명이면 일시정지**: 세션이 0개가 되면 틱 루프를 멈추고(스케줄러는 1초마다 세션 수만 확인), 첫 세션이 연결되면 이어서 돌립니다. 멈춘 시간은 시뮬레이터 시간에서 건너뛰며, 벤치마크 · 녹화는 세션을 연결한 채로 돌립니다. 무료 VM의 CPU와 DB 증가를 줄이기 위함입니다. (`04` D-13)

### 9-3. 데드락 처리

- **대기 그래프**: 로봇 A가 로봇 B가 점유한 노드를 기다리면 A → B 간선을 둡니다.
- **판정**: 1초마다 순환을 탐지(DFS)하고, 3초 이상 지속되면 관련 로봇 목록과 함께 `DEADLOCK` 알람을 발행합니다.
- **B안에서 생기는 곳**: 일방통행 통로에서는 마주 오는 로봇이 없어 순환이 거의 생기지 않습니다. 양방향인 통과 전용 열과 교차부에서만 생기므로, 시나리오 주입(`deadlock`)은 통과 전용 열에 로봇 2대를 마주 보게 세웁니다.
- **판정 시간**: 3초를 기본으로 두되, 일시 정체가 데드락으로 자주 잡히면 1주차 실측으로 조정합니다 (화면설계서 프로토타입은 자연 발생 8초 · 주입 3초).
- **해소 정책**: 자동 모드에서는 우선순위가 가장 낮은 로봇이 우회 경로를 다시 계산합니다. 수동 모드에서는 운영자가 명령(`RETURN_HOME` 등)으로 해소합니다. 시연은 수동 모드로 "알람 → 조치" 흐름을 보여 주고, 벤치마크는 자동 모드로 돌립니다.

### 9-4. 브로드캐스트와 느린 클라이언트

- 틱마다 바이너리를 한 번만 인코딩하고, 같은 `BinaryMessage`를 모든 세션에 보냅니다.
- 세션마다 `ConcurrentWebSocketSessionDecorator`(전송 제한 1초, 버퍼 512KB, 초과 시 오래된 메시지 버림)를 씌워 느린 클라이언트 하나가 전체 전송을 막지 않게 합니다.
- 버려진 이벤트는 클라이언트가 `seq` 누락으로 감지해 REST로 다시 맞춥니다.
- **지표**: `robofleet.tick.duration`, `robofleet.ws.sessions`, `robofleet.ws.bytes.sent`, `robofleet.ws.dropped`, `robofleet.sim.active`(운행 대수), `robofleet.sim.parked`, `robofleet.sim.rule.violations`, `robofleet.missions.completed`.

### 9-5. 보안

- **익명 접속 = VIEWER**: 데모를 보는 것은 누구나 가능, 명령은 불가.
- **로그인 사용자**: OPERATOR(명령 · Ack · 미션 생성), ADMIN(전체 정지 · 시나리오 주입 · 시뮬레이터 설정).
- **토큰**: JWT(유효 15분)를 Spring Security Resource Server로 검증. WebSocket은 URL에 토큰을 남기지 않도록 1회용 티켓을 씁니다.
- **로그인 화면**: 관제 화면 위 모달. 토큰이 만료되면 로그인 창을 다시 띄우고, 로그인 후 하려던 동작을 이어서 실행합니다. **[확정 · A01-1 · A01-3]**
- **체험 계정**: `operator` · `admin`(비밀번호 `demo`)을 **데모 서버에서만** 만들고 로그인 창 · README에 안내합니다. **[확정 · A01-2]**
- **엑셀**: 업로드는 .xlsx만 · 1MB · 200행 · 압축 해제 크기 제한(zip bomb 방지), OPERATOR 이상. 내보내기는 조회 권한과 같고 분당 횟수를 제한하며, 모든 값을 문자열 셀로 써서 수식이 실행되지 않게 합니다.
- **공개 데모 보호** (`ROBOFLEET_PUBLIC_DEMO=true`인 서버만): 체험 계정으로 누구나 관리 동작을 할 수 있고 모든 방문자가 같은 시뮬레이터를 보므로, 방문자가 바꾼 시뮬레이터 설정 · 전체 정지 · 개별 일시정지 · 장애 주입을 5분 뒤 기본값(1,000대 · 상한 100 · 속도 1배 · 정지 해제 · 장애 복구)으로 되돌립니다. 관리 동작은 계정당 분당 5회로 제한하고(초과 시 429), `SIM_STATE`에 `publicDemo` · `revertAt`을 실어 화면이 "공개 데모 — 다른 방문자도 같은 화면을 봅니다 · m:ss 뒤 기본값으로 돌아갑니다" 띠를 보여 줍니다. 공개 서버에서는 부하 측정 모드를 끄고 동시 접속을 20명으로 제한합니다(13-3). (`04` D-11 · D-15)
- **기타**: CORS는 웹 도메인만 허용, 명령 API는 `Idempotency-Key` 필수.

---

## 10. 데이터베이스

```mermaid
erDiagram
    USERS ||--o{ ROBOT_COMMANDS : requests
    USERS ||--o{ ALARMS : acknowledges
    WAREHOUSE_MAPS ||--o{ ROBOTS : hosts
    ROBOTS ||--o{ MISSIONS : performs
    ROBOTS ||--o{ ALARMS : raises
    ROBOTS ||--o{ ROBOT_COMMANDS : receives
    ROBOTS ||--o{ ROBOT_STATE_1S : records
    MISSIONS ||--o{ MISSION_EVENTS : has

    USERS {
        bigint id PK
        varchar username UK
        varchar password_hash
        varchar role
        timestamptz created_at
    }
    WAREHOUSE_MAPS {
        bigint id PK
        varchar name
        int version
        jsonb graph
        timestamptz created_at
    }
    ROBOTS {
        bigint id PK
        varchar code UK
        bigint map_id FK
        varchar model
        varchar home_node_id
    }
    MISSIONS {
        bigint id PK
        bigint robot_id FK
        varchar from_node
        varchar to_node
        varchar status
        int priority
        timestamptz created_at
        timestamptz completed_at
        int duration_ms
    }
    MISSION_EVENTS {
        bigint id PK
        bigint mission_id FK
        varchar event_type
        varchar node_id
        timestamptz occurred_at
    }
    ALARMS {
        bigint id PK
        bigint robot_id FK
        varchar type
        varchar severity
        varchar status
        jsonb detail
        timestamptz raised_at
        bigint acked_by FK
        timestamptz acked_at
        timestamptz cleared_at
    }
    ROBOT_COMMANDS {
        uuid id PK
        varchar idempotency_key UK
        varchar target
        bigint robot_id FK
        varchar type
        varchar status
        bigint requested_by FK
        timestamptz requested_at
        timestamptz completed_at
        varchar failure_reason
    }
    ROBOT_STATE_1S {
        bigint robot_id PK
        timestamptz ts PK
        real x
        real y
        real heading
        smallint battery
        smallint status
    }
```

| 테이블 | 설명 | 주요 인덱스 |
| :--- | :--- | :--- |
| `alarms` | 알람 이력 (Ack 사용자 · 시각 포함). `detail`에 고장 부위 · 규칙 이름 등 | `(status, raised_at DESC)`, `(robot_id, raised_at DESC)`, `(raised_at)` 정리용 |
| `missions` · `mission_events` | 미션과 진행 이벤트. 자동 생성 미션은 완료 때 1행만(진행 이벤트 생략), 수동 · 업로드 미션만 이벤트 저장. 소요 시간 `duration_ms`는 시뮬레이터 시간(일시정지 구간 제외) | `(status, created_at)`, `(robot_id, created_at DESC)`, `(created_at)` 정리용 |
| `robot_commands` | 원격 명령 감사 로그. `target`(`ROBOT` · `FLEET`), 전체 명령이면 `robot_id`는 NULL | `idempotency_key` UNIQUE, `(robot_id, requested_at DESC)`, `(requested_at)` 정리용 |
| `robot_state_1s` | 리플레이용 1초 다운샘플 — **1차 제외(P2)**. 1,000대 × 초당 1행이면 하루 8,640만 행이고, 리플레이는 녹화 파일로 함 | PK `(robot_id, ts)` |

- **저장 원칙**: 10Hz 텔레메트리 원본은 DB에 저장하지 않습니다. 리플레이가 필요하면 1초 단위로 줄인 데이터만 저장합니다.
- **보관 기간**: 알람 · 명령 30일, 미션 · 미션 이벤트 7일(`robot_state_1s`를 나중에 만들면 7일). 간이 실험 기준 미션이 하루 6만 건을 넘어 무료 VM의 DB가 금방 커지기 때문입니다. 매일 04:00(Asia/Seoul) `@Scheduled` 정리 작업이 1만 행씩 나눠 지워 잠금을 짧게 유지하고, 이력 화면의 조회 기간도 보관 기간 안에서만 고릅니다. (`04` D-12)
- 스키마 변경은 Flyway 마이그레이션(`V1__init.sql` …)으로만 하고, ERD는 DBeaver로 추출해 `docs/erd/`에 둡니다.

---

## 11. 성능 벤치마크 설계

성능 측정을 두 시나리오로 나눕니다. 렌더링 결과와 처리량 결과는 한 그래프에 섞지 않습니다. 결과는 앱 안 `/bench` 페이지와 README에 게시합니다. **[확정 · B01-1]**

### 11-1. 부하 시나리오 (렌더링)

| 변형 | 구현 | 확인하려는 것 |
| :-: | :--- | :--- |
| A | React state + DOM(div) | 단순 구현의 기준선 |
| B | DOM + `transform` 직접 조작 (React 재렌더 없음) | DOM 최적화의 한계점 |
| C | PixiJS + 메인 스레드 디코딩 | WebGL 렌더링만의 효과 |
| D | PixiJS + Worker + 바이너리 + Transferable | 최종안 |

- **로봇 수**: 100 / 500 / 1,000 / 2,000 / 5,000 — **모두 움직임**(부하 측정 모드, 통행 규칙 끔). 2,000 · 5,000대 녹화는 단순 이동 모델로 만듦(9-2)
- **조건**: 같은 시드의 녹화 데이터를 재생(네트워크 영향 제거), CPU 4배 스로틀링, 60초 × 3회 측정 후 중앙값
- **지표**: 평균 FPS, 프레임 타임 p95, Long Task 수 · 총 시간, JS Heap, 줌/팬 입력 지연
- **산출물**: `docs/bench/render-*.csv`와 그래프, 결론 문장 ("DOM 최적화로 N대까지 가능, 그 이상은 WebGL이 필요" 같은 형태)

### 11-2. 운영 시나리오 (처리량 · 규칙)

- **조건**: 1,000대 보유, 운행 상한 50 · 100 · 150, 시드 고정, 10분 × 3회 중앙값 (처음 1분은 워밍업으로 제외)
- **지표**: 처리량(건/분), 효율(6-6), 평균 대기 시간, 데드락 수, 규칙 위반 수(0이어야 함)
- **산출물**: `docs/bench/ops-*.csv`. 1주차에 처음 측정해 상한 기본값 100을 확인하고, 결과가 다르면 기본값과 6-6 표를 고칩니다.

---

## 12. 개발 프로세스

### 12-1. 단계별 일정 (준비 2~3일 + 4주)

**우선순위**: P0(필수) → P1(권장) → P2(여유 시) 순서로 만듭니다. P0만으로 관제 · 알람 대응 · 벤치마크 시연이 성립하도록 1~3주차에 P0를 먼저 끝내고, P1은 3~4주차, P2는 시간이 남을 때 합니다. **[확정 · G-4]**

| 등급 | 기준 | 주요 항목 (영역 단위 전체 목록은 `04` 화면설계서) |
| :-: | :--- | :--- |
| **P0** | 없으면 시연이 성립하지 않음 | 관제 메인(맵 · KPI · 알람 콘솔 · 범례 · 규칙 위반 표시), 로봇 상세 · 명령, 알람 대응 흐름, 재접속 배너, 로그인, 관리자 시나리오 주입 · 전체 정지, 벤치마크(부하 · 운영) |
| **P1** | 완성도를 올림 | 미니맵, 기체 탑뷰, 재동기화 · 초기 로딩 표시, 관리자 설정(로봇 수 · 운행 상한 · 부하 측정 모드), 알람 · 미션 이력 + 엑셀 다운로드, 미션 생성, 데모 모드(반복 재생), 체험 계정 안내, 라이트 테마 |
| **P2** | 여유 시 (못 하면 README에 2차 계획) | 히트맵, 스파크라인, 명령 이력 화면, 알람 상세 드로어, 미션 엑셀 업로드, 데모 구간 이동 · 배속 |

| 단계 | 백엔드 | 프론트엔드 | 완료 기준 |
| :--- | :--- | :--- | :--- |
| **0단계** 준비 · 계약 (2~3일) | Gradle 멀티모듈, Spring Boot 뼈대, Docker Compose(PostgreSQL 17), Flyway V1 | Vite + PixiJS 뼈대, 시드 고정 목 데이터 생성기, 색 토큰(다크 · 라이트) | 버전 고정 · IDE 설정 · CI 통과, ADR 001~013, 맵 JSON v1(선반 칸 · `UNDER_RACK` · 일방통행), 프로토콜 v1 + 골든 샘플, REST 초안 |
| **1주차** 렌더링 코어 | `sim-core` — 화면설계서 프로토타입 시뮬레이터(`sim_b.js`, 1,000대 검증)를 옮기는 것부터(그래프 이동 · A* · 일방통행 · 선반 밑 통과 · 운행 상한 · 주차), 규칙 불변식 검사 + 속성 테스트, 바이너리 인코더, WebSocket 10Hz 전송 | Worker 디코딩, 보간, 레이어(선반 틀 · 반투명 포함), 줌/팬, FPS 표시 | 로컬에서 1,000대 60fps (부하 시나리오) + 운영 시나리오 첫 측정 · 위반 0건 |
| **2주차** 관제 기능 | 노드 예약 · 데드락, 배터리 · 충전, 시나리오 주입, 알람 · 명령 · 미션 API + DB, 보안 · 체험 계정 | 알람 콘솔, 로봇 상세 · 명령(탑뷰 P1), 로그인 모달, 관리자 패널(시나리오 · 전체 정지), TanStack Query 연동, 재접속 · 재동기화 | 데드락 → 알람 → Ack → 명령 → 완료 흐름 시연 |
| **3주차** 완성도 · 측정 | 시나리오 녹화, Actuator 지표, 동시 세션 20개 부하 확인, 이력 API · 엑셀 내보내기, 보관 정리 작업, 공개 데모 보호, 접속 0명 일시정지 | 데모 모드(반복 재생, P0) + Cloudflare Pages에 정적 데모 먼저 공개, 미니맵, LOD, 알람 · 미션 이력 + 엑셀 다운로드, 관리자 설정, 벤치마크 A~D + 운영 시나리오 자동화 | 공개 URL(데모) 동작 + 벤치마크 결과 · 그래프 (부하 · 운영) |
| **4주차** 배포 · 문서 | 라이브 서버(선택): Oracle VM + Caddy + Docker Compose, VM 재생성 스크립트 | 라이브 서버 확인 → 데모 자동 전환 마무리, 라이트 테마 마감, 남는 시간에 P2 | 공개 URL(데모 상시 + 라이브 선택), README(GIF · 구조도 · ERD · 벤치마크 · 2차 계획), ADR 정리 |
| (선택) | — | RN 태블릿 앱: QR 스캔 → 상태 조회 → 리셋 | — |

### 12-2. 기능 하나를 만드는 흐름

1. **이슈 등록**: GitHub Issue (마일스톤 = 주차, 라벨 `fe` · `be` · `protocol` · `docs`)
2. **브랜치**: `feat/<이슈번호>-<요약>`
3. **PR**: 템플릿(변경 요약, 스크린샷 또는 측정값, 체크리스트) 작성
4. **CI 통과 후 squash merge**: 커밋 메시지는 Conventional Commits 형식

### 12-3. CI 구성

| 워크플로 | 실행 조건 | 검사 내용 |
| :--- | :--- | :--- |
| `web.yml` | `apps/web/**`, `protocol/**` 변경 | 타입 검사, ESLint, Vitest(골든 샘플 디코딩 포함), 빌드 |
| `backend.yml` | `backend/**`, `protocol/**` 변경 | Spotless, `gradle test`(Testcontainers), 골든 샘플 인코딩 비교 |
| `contract.yml` | `backend/**`, `apps/web/src/api/**` 변경 | OpenAPI 생성 → TS 타입 재생성 → 차이가 있으면 실패 |
| `deploy.yml` | 수동 실행 | 라이브 서버(선택)용 ARM 이미지 빌드 → VM 배포. 웹은 워크플로 없이 Cloudflare Pages가 `main` 푸시마다 자동 빌드 |

- ADR 011에 따라 `web` · `backend` · `contract` 검사는 한 파일(`ci.yml`)의 작업으로 두고, 필수 체크는 `ci-ok` 하나입니다.
- `backend` 작업에 규칙 속성 테스트(무작위 시드 · 위반 0건, 6-7)를 포함합니다.

### 12-4. 완료 기준 (Definition of Done)

- [ ] 테스트 작성 및 CI 통과
- [ ] API · 프로토콜이 바뀌면 명세 · 골든 샘플 · ADR 갱신
- [ ] 성능 예산 유지 (주 1회 벤치마크 실행, 결과를 `docs/bench`에 기록)
- [ ] 시뮬레이터를 바꾸면 운영 시나리오에서 규칙 위반 0건 확인
- [ ] 화면이 바뀌면 PR에 스크린샷 또는 GIF 첨부

---

## 13. 배포 & 운영

목표는 **신경 쓰지 않아도 계속 동작하는 무료 공개**입니다. 무료 서버의 조건은 바꿀 수 없으므로(2026-06 Oracle 무료 한도 축소, 유휴 회수, 용량 부족), 공개 URL이 서버에 기대지 않게 나눕니다. (ADR 014 · `04` D-14)

### 13-1. 3단 구성

| 단계 | 내용 | 비용 · 관리 | 꺼지면 |
| :--- | :--- | :--- | :--- |
| **A. 상시 (기본)** | 정적 사이트 — Cloudflare Pages에 `apps/web` 빌드 결과 + 녹화 파일(`/demo/scenario-*.bin`). 주소 `robofleet.pages.dev` | 무료. 정적 파일은 대역폭 · 요청 제한 없음, 파일당 25MiB 이하 | 꺼질 서버가 없음 |
| **B. 라이브 (선택)** | Oracle Always Free A1 VM(2 OCPU · 12GB)에 Docker Compose(api · postgres · caddy), 이미지 `linux/arm64` | 무료. 무료 계정 그대로(카드 등록 · 종량제 전환 안 함) | 공개 URL이 자동으로 데모 모드 — 급히 살릴 필요 없음 |
| **C. 로컬 (시연 · 영상 · 측정)** | 내 PC에서 `docker compose up` + `pnpm dev` | 무료 | — |

- **접속 흐름**: 화면이 열리면 `GET {VITE_API_BASE}/api/v1/health`를 한 번(2초 제한) 확인합니다. 응답하면 라이브 모드, 응답이 없거나 `VITE_API_BASE`가 비어 있으면(정적 배포 기본값) 바로 데모 모드("녹화 재생 중 · 라이브 서버가 쉬는 중입니다")로 엽니다. 라이브로 보다 끊기면 5회 재시도 후 데모 모드로 자동 전환합니다. **[확정 · M04-1]**
- **도메인**: 필요 없습니다. 정적 사이트는 `*.pages.dev`, 라이브 서버는 무료 동적 DNS 서브도메인(예: DuckDNS) + Caddy 자동 인증서로 `wss`를 엽니다(HTTPS 페이지는 암호화 안 된 `ws://`에 연결할 수 없음). 도메인을 사면 연결만 바꿉니다 — 유료 도메인은 갱신 관리가 생기므로 기본값은 무료입니다.
- **라이브 서버 다시 만들기**: `deploy/oracle/`에 VM 초기 설정(cloud-init) · `docker-compose.prod.yml` · Caddyfile을 두어, VM이 사라져도 새 VM에서 15분 안에 다시 올립니다.
- **공개 데모 서버 설정**: `ROBOFLEET_PUBLIC_DEMO=true`(9-5 공개 데모 보호), 체험 계정 생성(9-5), 이력 보관 정리 작업(10), 접속 0명 일시정지(9-2).

### 13-2. 무관리 운영 원칙 — 무엇이 꺼져도 공개 URL은 동작

| 상황 | 결과 | 할 일 |
| :--- | :--- | :--- |
| Oracle이 VM을 회수 · 정지(유휴 · 정책 변경 · 용량 부족). 접속 0명 일시정지(9-2) 때문에 7일 내내 한가하면 유휴 회수 기준(CPU · 네트워크 · 메모리 20% 미만)에 걸릴 수 있음 — 일부러 부하를 만들어 버티지 않고 받아들임 | 공개 URL은 데모 모드로 계속 동작 | 없음. 원하면 콘솔에서 다시 켜거나 13-1 스크립트로 재생성 |
| Oracle 무료 조건이 또 바뀜 | 위와 같음 | 없음 |
| 라이브 서버 DB가 지워짐 | 시작할 때 시드 데이터로 다시 만듦(데모 데이터) | 없음 |
| 인증서 만료 | Cloudflare Pages · Caddy가 자동 갱신 | 없음 |
| 의존성 패치 PR이 쌓임 | 정적 사이트는 마지막 빌드로 계속 동작 | 없음 — 손볼 때 한 번에 병합 |
| 정기 작업 | 보관 정리 · 공개 데모 복구는 서버 안(`@Scheduled`)에서 실행. GitHub 예약 워크플로는 공개 저장소에 60일간 활동이 없으면 멈추므로 운영 작업에 쓰지 않음 | 없음 |

### 13-3. 부하 예산 — 무료 서버가 넘치지 않게 (`04` D-15)

| 항목 | 규칙 | 이유 |
| :--- | :--- | :--- |
| 동시 라이브 접속 | 20명 상한. 21번째부터 "라이브 접속자가 많습니다 · 데모 모드로 보기"(종료 코드 4001) | 2 OCPU VM과 전송량 보호. 설계 KPI(동시 세션 20)와 같은 수 |
| 숨긴 탭 | `VIEW` 메시지로 그 세션만 1Hz, 다시 보이면 10Hz + 전체 프레임 | 켜 두고 떠난 탭의 전송 · 처리 절약 |
| 무조작 | 30분 동안 `ACTIVE`가 없으면 연결 종료 + "계속 보기" 버튼(4002) | 버려진 탭이 시뮬레이터 · DB 쓰기를 계속 돌리지 않게. 모두 나가면 시뮬레이터 일시정지(9-2) |
| 부하 측정 모드 | 공개 서버에서는 끔 | 벤치마크는 로컬과 녹화로만 |
| 데이터 | 자동 생성 미션은 완료 1행만, `robot_state_1s` 1차 제외, 보관 기간 · 정리 작업(10) | DB 증가를 하루 수십 MB 이하로 |
| 전송량 | 세션당 약 160KB/s(시간당 약 0.58GB). 20명이 한 달 내내 접속해도 약 8.3TB로 무료 전송량(월 10TB) 안 | 프로토콜 v1(전체 스냅샷)을 그대로 유지. 바뀐 로봇만 보내는 방식은 P2 |

### 13-4. 데모 모드

- **데모 모드 (P0)**: 라이브 서버가 없을 때의 기본 화면이자 `?demo=1`로 강제로 들어가는 화면입니다. 녹화 파일을 같은 디코더로 재생하고 "녹화 재생 중"을 표시합니다.
  - 녹화: 시나리오 3종(데드락 · 배터리 급감 · 로봇 장애) × 3분 × 1,000대(운행 100대), gzip 압축. 원본은 약 29MB지만 900대가 멈춰 있어 크게 줄어듭니다(1주차에 실제 크기 확인, 파일당 25MiB 이하 유지). **[확정 · D01-1]**
  - 1차(P0)는 반복 재생 · 시나리오 선택, 구간 이동 · 배속 · 알람 지점 표시는 P2입니다. 데모 모드에서는 명령 · 확인 버튼을 막고 이력 메뉴를 비활성으로 둡니다(8-6).
- **운영 점검**: 공개용은 `GET /api/v1/health`(최소 정보), Actuator는 외부 비공개.

---

## 14. 리스크 & 대응

| 리스크 | 영향 | 대응 |
| :--- | :--- | :--- |
| Spring Boot 4 생태계 라이브러리 호환 | 빌드 · 실행 실패 | Boot가 관리하는 의존성을 우선 사용, springdoc 3.x처럼 호환 라인 확인. 인터넷 · AI 예제는 대부분 Boot 3 · Jackson 2 기준이라 Jackson 3(`tools.jackson`) 기준을 CLAUDE.md에 명시. JWT는 Jackson 2에 묶인 라이브러리 대신 Spring Security 기본 JWT(Nimbus) 사용 |
| Oracle 무료 VM 생성 실패 · 회수 · 조건 변경 (2026-06 한도 축소) | 라이브 서버 없음 | 공개 URL은 정적 데모로 계속 동작(ADR 014). 라이브 서버는 선택이라 일정에 영향 없음 |
| Java ↔ TS 프로토콜 불일치 | 화면 오류 | 골든 샘플 양방향 테스트 |
| 1,000대 60fps 미달 | KPI 미달 | LOD 강화, 라벨 축소, 축소 화면에서 클러스터 표시 |
| 맵 혼잡 붕괴 (운행 대수가 많으면 처리량 급감) | 시연 중 정체 · 데드락 남발 | 운행 상한 기본 100(6-6), 관리자 화면에 혼잡 안내, 1주차 운영 시나리오 실측 |
| 선반 밑 통과가 "벽 뚫기" 버그처럼 보임 | 시연 신뢰도 하락 | 반투명 + 선반 틀 표현(8-3), 규칙 위반 표시 · 알람, CI 속성 테스트(6-7) |
| 일정 초과 | 완성도 저하 | P2 → P1 순서로 범위 축소(12-1), RN은 선택 과제. 4주차는 배포 · 문서에 고정 |
| Windows 개발 환경 차이 | 스크립트 실패 | `.gitattributes`로 LF 고정, Docker Desktop(WSL 2) 사용 |

---

## 15. 향후 확장

- **버전 상향 후보** (1-1 규칙을 만족하면 ADR 후 진행): Java 25 LTS, Spring Boot 4.2, Vite 8, TypeScript 7
- **기능 확장**: RN 태블릿 앱, `#10 CubeWMS 3D`와 맵 좌표계 공유, `#9 SorterStream`과 시뮬레이터 공유, `01` 문서 `#1 Smart Mini-WMS`의 피킹 지시 → 로봇 미션 연동

---

## 부록 A. 결정 항목 (`04` 결정 질문 28개 — 2026-12-24 추천안으로 확정)

`04` 화면설계서의 결정 질문은 2026-12-24 모두 아래 추천안으로 확정했습니다. 나중에 바꾸게 되면 "반영 위치"의 절만 고칩니다.

| ID | 질문 | 확정한 답 | 반영 위치 |
| :-: | :--- | :--- | :--- |
| G-1 | 기본 테마는? | 다크 기본 + 헤더에서 라이트로 전환(선택 기억) | 4-1 |
| G-2 | 화면 구성 방식은? | 관제는 한 화면(모달 · 드로어), 이력 · 벤치마크는 별도 경로 | 1-2 · 4-1 · 8-5 |
| G-3 | 최소 지원 화면 폭은? | 1440px | 8-5 |
| G-4 | 늘어난 범위(이력 3화면 · 관리자 · 라이트 테마 · 엑셀)를 4주 안에 어떻게 넣을까요? | 우선순위대로 — P0는 1~3주차, P1은 3~4주차, P2는 시간이 남을 때(못 하면 README에 2차 계획). 라이트 테마는 1주차에 색 토큰만 만들고 4주차에 마감 | 1-2 · 12-1 |
| G-5 | 이력 표(그리드)는 무엇으로 만들까요? | TanStack Table(무료 · 헤드리스, MIT) + 엑셀 파일은 서버 Apache POI로 생성 | 2(ADR 013) · 4-1 |
| M01-1 | 오른쪽 패널을 어떻게 나눌까요? | 탭(알람 콘솔 · 로봇 상세) + 로봇을 고르면 상세 탭으로 자동 전환 | 8-5 |
| M01-2 | 로봇 코드 라벨은 언제 보일까요? | 줌 1.5배 이상에서만 | 8-3 |
| M01-3 | "시간당 처리량"은 어떻게 셀까요? | 최근 60분 동안 완료된 미션 수 | 7-1 · 8-5 |
| M01-4 | KPI 항목을 누르면 어떻게 할까요? | 해당 상태 로봇만 맵에서 강조, 다시 누르면 해제 | 8-3 |
| M02-1 | 명령을 보내기 전에 확인 창을 띄울까요? | RESET · RETURN_HOME만 확인 창, 전체 정지는 문구 입력 확인 | `04` M02 |
| M02-2 | 같은 로봇에 처리 중인 명령이 있을 때는? | 완료될 때까지 그 로봇의 명령 버튼 비활성 | 6-4 |
| M03-1 | 알람 콘솔 정렬 기준은? | 심각도 → 최신순 | 8-5 |
| M03-2 | CRITICAL 알람은 어떻게 강조할까요? | 상단 배너 + 맵 마커 깜박임, 소리 없음 | 8-5 |
| M03-3 | 여러 알람을 한 번에 확인(일괄 Ack)할 수 있게 할까요? | 허용하지 않음 — 건별 확인 | 8-5 |
| M04-1 | 서버에 계속 연결되지 않으면? | 재시도 5회 실패 후 데모 모드 전환을 제안 | 13 |
| A01-1 | 로그인 화면 형태는? | 관제 화면 위 모달 | 9-5 |
| A01-2 | 데모 계정을 공개할까요? | 로그인 창 · README에 operator · admin 데모 계정 표시 | 9-5 |
| A01-3 | 토큰이 만료되면(15분)? | 로그인 창을 다시 띄움 | 9-5 |
| P01-1 | 관리자 패널 형태는? | 관제 화면 오른쪽 드로어 | `04` P01 |
| P01-2 | 로봇 수를 바꾸면? | 시뮬레이터 재시작 + FLEET_RESET 이벤트로 화면이 로봇 목록을 다시 받음 | 7-2 |
| P01-3 | 동시 운행 상한을 바꾸면? | 재시작 없이 바로 적용 — 늘리면 주차 로봇을 곧바로 배차, 줄이면 진행 중 미션은 마치고 주차 | 6-6 |
| H-1 | 이력 목록은 어떻게 넘길까요? | 페이지 번호(page · size) | 7-1 |
| H-2 | 이력 화면 기본 조회 기간은? | 최근 24시간 | 7-1 |
| H-4 | 엑셀 업로드는 어느 화면에 둘까요? (다운로드는 세 화면 모두 확정) | 미션 이력만 — 미션 일괄 생성. 알람 · 명령 이력은 다운로드만 | 7-1 |
| H03-1 | 미션은 어디서 만들까요? | 미션 이력 화면의 생성 다이얼로그 | `04` H03 |
| H03-2 | 업로드 파일에 오류 행이 섞여 있으면? | 검증 결과를 먼저 보여 주고, 확인하면 정상 행만 등록 | 7-1 |
| B01-1 | 벤치마크 결과를 어디에 보여 줄까요? | 앱 안 /bench 페이지 + README 요약 | 11 |
| D01-1 | 데모 녹화는 어떻게 만들까요? | 시나리오 3종 × 3분 · 로봇 1,000대(운행 100대) · gzip | 13 |

## 부록 B. 문서 변경 이력

| 버전 | 날짜 | 내용 |
| :-: | :-: | :--- |
| v1.0 | 2026-12-08 | 최초 작성 |
| v1.1 | 2026-12-24 | 맵 운영 규칙 B안(1,000대 보유 · 동시 운행 상한 100대 · 선반 아래 주차 · 빈 로봇 선반 밑 통과 · 일방통행), 성능 측정 분리(부하 · 운영), 규칙 검증(`RULE_VIOLATION` · 틱 불변식 · CI 속성 테스트), `04` 화면설계서 v1.2 반영(로그인 · 관리자 · 이력 3화면 · 엑셀 · 벤치마크 페이지 · 테마 · 우선순위 P0~P2), ADR 011~013 추가 |
| v1.2 | 2026-12-24 | 짐 여부 표시 — 색은 상태, 모양은 짐 여부(빈 로봇 테두리 · 짐 있음 채움 · 확대 시 짐 사각형 · 통신 끊김 점선), 화면 용어 "짐 있음 / 빈 로봇" (6-2 · 6-7 · 8-3 · 8-5). `04` 화면설계서 v1.3 기준 |
| v1.3 | 2026-12-24 | 짐 여부 표시를 채움 · 테두리만으로 정리(v1.2의 확대 시 짐 사각형 제거). 로봇을 선택하면 따라가기 기본 켜짐 · "따라가는 중" 칩 · Esc 해제 (8-3 · 8-4 · 8-5). `04` 화면설계서 v1.4 기준 |
| v1.4 | 2026-12-24 | 내비게이션 절(8-6) 신설 — 상단 메뉴 유지, `menu.ts` 메뉴 정의, 권한별 노출 · 현재 위치 · 권한 없음 · 없는 주소 · 데모 모드 · 좁은 화면 규칙. 1-2 제외에 메뉴 관리 추가, 5-2에 `menu.ts`. `04` 화면설계서 v1.5 기준 |
| v1.5 | 2026-12-24 | 결정 질문 28개 추천안으로 확정(표시를 "확정"으로 변경), 공개 데모 보호(9-5) · 이력 보관 기간과 정리 작업 · 정리용 인덱스(10) · 접속 0명 일시정지(9-2) · 공개 데모 서버 설정(13) 추가. `04` 화면설계서 v1.6 기준 |
| v1.6 | 2026-12-29 | 무료 지속 공개 구조(ADR 014 · 13장 재구성: 정적 데모 상시 + 라이브 서버 선택, 무관리 운영 원칙, 부하 예산), 웹 호스팅 Cloudflare Pages, 도메인 기본 없음. 시뮬레이터 보완(포켓 칸 · 미션 생성 방식 · 결정성 · 부하용 단순 이동 모델 · `duration_ms` · `robot_state_1s` 제외), `/health` · `VIEW`/`ACTIVE` 메시지 · 종료 코드, 8-7 실시간 처리 구현 규칙, 버전 기준 재확인. `04` 화면설계서 v1.7 기준 |
