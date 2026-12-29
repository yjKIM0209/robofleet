# 0007. 검증된 안정 버전 고정 (2단계 규칙)

- 상태: 채택 (2026-12-24)
- 관련: 설계서 2장 ADR 007, 4장, `01` 문서 1-1

## 맥락

설계서 규칙은 "런타임은 LTS, 메이저는 GA 6개월 이상, 마이너는 출시 3개월 이상 + 패치 2회 이상"입니다.
그런데 2주마다 마이너를 내고 패치는 거의 내지 않는 도구(ESLint, Playwright, PixiJS, TanStack Query 등)에
그대로 적용하면 ESLint 10.0.3(2026-03), PixiJS 8.14.3(2025-11)처럼 지나치게 오래된 버전으로 내려갑니다.

## 결정

| 구분 | 대상 | 규칙 |
| :--- | :--- | :--- |
| 1단계 (엄격) | Java, Spring Boot, Gradle, Node, React, Vite, TypeScript, PostgreSQL | 원래 규칙 그대로 |
| 2단계 (완화) | 린트 · 테스트 도구, 릴리스가 잦은 라이브러리 | 출시 3개월 지난 마이너 중 최신, 그 마이너의 최신 패치 |

2026-12-24 기준 고정값:

- 백엔드: Java 21(Temurin), Spring Boot 4.1.4, springdoc 3.1.1, Gradle 9.8.2, Spotless 8.10.4
- 프론트: Node 24, pnpm 10.34.10, TypeScript 5.9.3, React 19.2.9, Vite 7.3.8, @vitejs/plugin-react 5.2.0(6.x는 Vite 8 전용),
  PixiJS 8.20.1, Zustand 5.0.16, TanStack Query 5.102.8, Tailwind 4.3.5, uPlot 1.6.32, Vitest 4.1.12,
  ESLint 10.10.0, typescript-eslint 8.70.1, Prettier 3.9.10
- DB: PostgreSQL 17.12 (Docker 이미지 `postgres:17.12`)

## 결과

- 패치는 Renovate가 주 1회 묶어서 PR을 만듭니다. 마이너 · 메이저는 이 ADR을 갱신한 뒤 Dependency Dashboard에서 승인합니다.
- 다음 상향 후보(규칙을 만족하면 검토): Spring Boot 4.2, Vite 8, Java 25, TypeScript 7(typescript-eslint 정식 지원 후).

## 재확인 (2026-12-29) — 고정값 유지

"최신이 아니라 안정 버전"이라는 기준으로 다시 봤고, 바꿀 것이 없습니다.

| 대상 | 고정값 | 지원 기간 | 판단 |
| :--- | :--- | :--- | :--- |
| Spring Boot | 4.1.4 | 오픈소스 지원 2027-07-31까지 | 유지. 4.2는 2026-11-30 출시라 마이너 규칙(3개월) 미달, 4.0은 2026-12-31 종료, 3.5는 이미 종료 |
| Node | 24 (LTS) | 보안 지원 2028-04-30까지 | 유지. 26은 LTS가 된 지 얼마 안 됨 |
| Java | 21 (LTS) | 장기 지원 | 유지. 25 LTS는 생태계 안정화 후 |
| PostgreSQL | 17.12 | 2029-11까지 | 유지 |
| React · Vite · TypeScript | 19.2 · 7.3 · 5.9 | — | 유지 (Vite 8 · TS 7은 규칙 미달) |

주의: Spring Boot 4의 기본 JSON은 **Jackson 3**(`tools.jackson.*`)입니다. 인터넷 · AI 예제 대부분은 Boot 3 · Jackson 2
기준이라 그대로 쓰면 컴파일이 안 됩니다. 규칙은 `backend/CLAUDE.md`에 적어 둡니다.
