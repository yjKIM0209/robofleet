# RoboFleet 2D

창고 로봇(AMR/AGV) 1,000대(동시 운행 상한 100대)를 한 화면에서 60fps로 관제하는 실시간 대시보드입니다.
Java 21 + Spring Boot 4.1 서버가 로봇을 시뮬레이션해 WebSocket 바이너리(10Hz)로 보내고,
브라우저는 Web Worker + PixiJS 8로 그립니다. 조회 · 명령 · 알람 처리는 REST로 합니다.

공개 데모는 서버 없이도 녹화 재생(데모 모드)으로 항상 열리고, 라이브 서버가 켜져 있으면 실시간으로 연결됩니다 ([ADR 0014](docs/adr/0014-static-first-hosting.md)).

> 현재 단계: **0단계 (준비 · 계약)** — 저장소 뼈대, 버전 고정, IDE 설정, CI, 통신 계약 · 목 데이터
> 공개 주소: https://robofleet.pages.dev (개발 중 — `main`이 바뀔 때마다 자동 배포)

## 구조

```text
robofleet/
├─ apps/web/        React 19 + Vite 7 + PixiJS 8 + TypeScript 5.9   (VS Code)
├─ backend/         Java 21 + Spring Boot 4.1, Gradle 멀티모듈          (IntelliJ)
│  ├─ sim-core/     순수 Java 시뮬레이터 (그래프 · A* · 노드 예약 · 데드락)
│  └─ api/          REST · WebSocket · JPA · Security
├─ protocol/        텔레메트리 바이너리 명세 + 골든 샘플 (Java · TS 공용)
├─ docs/            설계서 사본, ADR, 세팅 가이드, 벤치마크, ERD
├─ scripts/         PC 세팅 스크립트 (윈도우 · 맥)
└─ .github/         CI 워크플로, PR 템플릿
```

## 빠른 시작

처음이라면 [docs/setup.md](docs/setup.md)부터 보세요 (도구 설치 · GitHub · IDE · CI/CD).

```bash
cp .env.example .env          # 윈도우: copy .env.example .env
pnpm install
pnpm db:up                    # PostgreSQL 17 (Docker)
pnpm dev                      # http://localhost:5173
cd backend && ./gradlew :api:bootRun   # http://localhost:8080/actuator/health
```

## 검사

| 대상 | 명령 |
| :--- | :--- |
| 프론트 | `pnpm verify` (타입 · 린트 · 포맷 · 테스트 · 빌드) |
| 백엔드 | `cd backend && ./gradlew spotlessCheck build` |

## 문서

- 설계서: [docs/design/03-robofleet-2d-detailed-design.md](docs/design/03-robofleet-2d-detailed-design.md)
- 화면설계서: [docs/design/04-robofleet-2d-screen-spec.md](docs/design/04-robofleet-2d-screen-spec.md) (동작하는 프로토타입은 같은 폴더의 `.html`)
- 개발 가이드: [docs/guide/](docs/guide/README.md) — React · 실시간 렌더링 · API · 백엔드 · 시뮬레이터 규칙과 체크리스트
- 일정 · 순서: [docs/roadmap.md](docs/roadmap.md)
- 세팅 가이드: [docs/setup.md](docs/setup.md)
- 결정 기록: [docs/adr/](docs/adr/README.md)
