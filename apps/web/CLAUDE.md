# apps/web 규칙 (React 19 + Vite 7 + PixiJS 8)

자세한 규칙 · 이유 · 예시는 `docs/guide/`에 있습니다. **작업 전에 해당 가이드를 먼저 읽습니다.**

| 작업 | 가이드 |
| :--- | :--- |
| 컴포넌트 · 훅 · 화면 · 상태 | `docs/guide/web-react.md` |
| PixiJS 렌더링 · Worker · 텔레메트리 · 보간 (`src/render/` · `src/worker/` · `src/protocol/`) | `docs/guide/web-realtime.md` |
| REST · TanStack Query · 로그인 · 오류 표시 · 엑셀 · 라이브/데모 판단 | `docs/guide/web-api.md` |
| 공통 작업 순서 · 디버깅 · 커밋 전 자가 검증 | `docs/guide/00-workflow.md` |

## 꼭 지킬 것

- **텔레메트리는 React 상태에 넣지 않는다.** `FleetBuffer`(typed array)를 PixiJS 티커가 직접 읽고, React는 4Hz 요약만 구독한다.
  React ↔ 렌더 창구는 `fleetStats` · `fleetLink`(원천 · 서버 이벤트) · `mapController` · `alarmOverlay` 넷뿐이다.
- 렌더 코드는 `src/render/`, 소켓 수신 · 디코딩은 `src/worker/`, 디코더는 `src/protocol/`(골든 샘플 테스트).
- 색: 화면 공통 색은 `src/theme/tokens.css`(Tailwind `bg-surface` · `text-ink` 등), 맵 · 로봇 상태 · 알람 색은 `src/render/palette.ts`. 컴포넌트에 색 값을 쓰지 않는다.
- 상태 위치: UI = Zustand, 서버 데이터 = TanStack Query, 실시간 이벤트 = `setQueryData`로 쿼리 캐시에 병합.
- 훅은 맨 위에서만, 조기 반환은 훅 뒤에. 인라인 `[]` · `{}` 기본값 금지. `setState` · `onChange`는 값이 실제로 바뀔 때만.
- effect에서 만든 PixiJS 앱 · Worker · 소켓은 정리 함수에서 해제 (StrictMode 두 번 실행에도 하나만 남게).
- REST는 `src/api/client.ts`로만, 타입은 `src/api/generated/`(손으로 고치지 않음, `pnpm api:gen`)를 `Schemas['Alarm']`처럼 쓴다. 명령 결과는 낙관적 업데이트 없이 서버 이벤트로 확정.
- import는 `@/`(src) · `@protocol/`(저장소 `protocol/`) 별칭으로. `../../`는 쓰지 않는다.
- 서버 없이 만들 때는 `src/mock/`(시드 고정 목 로봇 · REST 데이터, 화면 규칙 준수)을 쓴다.
- 공통 폴더(`src/api/client.ts` · `src/lib/` · `src/theme/` · `src/app/` · `features/auth`)는 도메인 feature를 import하지 않는다 (`docs/guide/README.md` 재사용 경계).
- 공개 URL은 서버 없이 데모 모드로도 동작해야 한다 (ADR 0014).
- 끝나기 전에 `pnpm verify`.
