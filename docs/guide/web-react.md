# React 가이드 (apps/web)

**언제 읽나**: React 컴포넌트 · 훅 · 화면 · 상태를 만들거나 고칠 때. 렌더링 루프 · Worker는 [web-realtime.md](web-realtime.md),
서버 호출은 [web-api.md](web-api.md)를 함께 봅니다.

## 1. 폴더와 import

설계서 5-2의 구조를 따릅니다.

| 폴더 | 넣는 것 | 넣지 않는 것 |
| :--- | :--- | :--- |
| `app/` | 라우팅, 레이아웃, 프로바이더, `menu.ts` | 화면별 로직 |
| `pages/` | 주소 하나에 화면 하나 (`monitor` · `history` · `bench`) — 조립만 | 재사용 컴포넌트, 데이터 가공 |
| `features/<이름>/` | 기능 단위 컴포넌트 · 훅 · 쿼리 (`alarms`, `robots`, `commands`, `missions`, `admin`) | 다른 feature의 내부 파일 import |
| `render/` · `worker/` · `protocol/` | 실시간 경로 (React 아님) | React 상태 |
| `api/` | 생성된 API 타입 + 클라이언트 | 화면 로직 |
| `theme/` | 색 토큰 | 컴포넌트 안의 하드코딩 색 |
| `lib/` | 도메인과 무관한 유틸 (`empty.ts` · `random.ts`) | 로봇 · 알람 같은 도메인 이름 |
| `mock/` | 서버 없이 개발 · 테스트할 때 쓰는 목 데이터 (`createMockFleet` · `createMockRecords`) | 운영 화면이 의존하는 로직 |

- **경로 별칭 `@/`를 씁니다** (`@/features/alarms/AlarmList`). 상위로 두 단계 이상 올라가는 상대 경로(`../../`)는 쓰지 않습니다.
  이유: 파일을 옮겨도 import가 깨지지 않고, 어느 층을 참조하는지 한눈에 보입니다.
  설정은 `tsconfig.app.json`의 `paths`와 `vite.config.ts`의 `resolve.alias` 두 곳에 같게 둡니다. 저장소 루트 `protocol/`의 계약 파일(맵 · 골든 샘플)은 `@protocol/`로 읽습니다.
- **feature끼리는 각 feature의 `index.ts`로만 참조합니다.** 내부 파일을 직접 import하면 feature를 고칠 때 다른 곳이 깨집니다.
- **공통 폴더(`src/api/client.ts` · `src/lib/` · `src/theme/` · `src/app/` · `features/auth`)는 도메인 feature를 import하지 않습니다.**
  메뉴 항목처럼 도메인 값이 필요하면 `app/menu.ts`처럼 설정으로 넘깁니다 (`docs/guide/README.md` 재사용 경계).
- **의존 방향은 한쪽으로**: `pages → features → api · theme`, `render · worker → protocol`. 순환 import는 빈 객체를 받아
  "is not a function" 같은 엉뚱한 오류로 나타나므로 만들지 않습니다.

## 2. 훅 규칙 (Rules of Hooks)

React는 매 렌더링마다 훅이 **같은 순서, 같은 개수**로 호출된다고 가정합니다. 어긋나면 "Rendered fewer hooks than expected"
오류로 화면 전체가 멈춥니다. `eslint-plugin-react-hooks`가 대부분 잡아 주지만, 아래는 직접 지킵니다.

- 훅은 컴포넌트 · 커스텀 훅의 **맨 위에서만** 부릅니다. `if` · 반복문 · 중첩 함수 · `try/catch` 안에서 부르지 않습니다.
- **조기 반환(`return null`)은 모든 훅을 부른 뒤에** 둡니다.
- 프로바이더가 없을 수도 있는 곳에서 컨텍스트 훅을 `try/catch`로 감싸지 않습니다. 프로바이더를 `app/`에서 항상 감싸 두거나,
  React 밖 값이면 모듈 단위 스토어(Zustand `getState()`)를 씁니다.

```tsx
// ✗ 조기 반환 뒤의 훅
if (!robot) return null;
const [tab, setTab] = useState('info');

// ✓ 훅을 모두 부른 뒤 조기 반환
const [tab, setTab] = useState('info');
if (!robot) return null;
```

## 3. 참조를 안정적으로 — 불필요한 재렌더 막기

- **기본값에 인라인 `[]` · `{}`를 쓰지 않습니다.** 매 렌더링마다 새 객체라서 `useMemo` · `React.memo` · effect 의존성이 모두 무효가 됩니다.
  `src/lib/empty.ts`의 고정 상수 `EMPTY_ARRAY` · `EMPTY_OBJECT`를 씁니다.
- **컨텍스트 `value`는 `useMemo`로 감쌉니다.** `<Ctx.Provider value={{ a, b }}>`는 부모가 한 번 그릴 때마다 구독자 전부를 다시 그립니다.
  가능하면 컨텍스트 대신 Zustand 셀렉터로 필요한 값만 구독합니다.
- **긴 목록 · 표의 행은 `React.memo`** 로 감싸고, 바뀐 행만 다시 그리게 비교 함수를 둡니다. 이력 표(최대 수천 행)는 가상 스크롤을 씁니다.
- **Zustand는 셀렉터로 필요한 값만** 구독합니다 (`useUiStore(s => s.selectedRobotId)`). 객체를 통째로 꺼내면 아무 값이 바뀌어도 다시 그립니다.
  여러 값을 한 번에 꺼낼 때는 `useShallow`를 씁니다.

```ts
// src/lib/empty.ts
export const EMPTY_ARRAY: readonly never[] = Object.freeze([]);
export const EMPTY_OBJECT: Readonly<Record<string, never>> = Object.freeze({});
```

## 4. 상태 변경의 황금률 — 바뀌었을 때만 바꿉니다

`setState` · 스토어 갱신 · 부모 콜백(`onChange`)은 **현재 값과 실제로 다를 때만** 부릅니다. 같은 값을 계속 넣으면 콘솔에 오류 없이
CPU만 계속 쓰는 무한 렌더링이 생깁니다.

자주 생기는 원인 세 가지:

1. **매번 새로 만들어지는 값과 `===` 비교** — `props.items ?? []`는 매번 다른 배열이라 비교 가드가 항상 통과합니다. → 3장의 고정 상수.
2. **부모 ↔ 자식 핑퐁** — 자식 effect가 부모 `onChange`를 부르고, 부모가 새 props를 내려 주면 자식 effect가 다시 부릅니다.
   → 부모에게 알리는 것은 사용자 동작(이벤트 핸들러)에서만, effect에서는 하지 않습니다.
3. **가드 없는 구독 콜백** — 외부 이벤트를 받을 때마다 무조건 `setState`. → 이전 값과 비교 후 갱신.

```ts
// ✓ 같은 값이면 건너뜀
setFilter(prev => (prev === next ? prev : next));
```

- props를 state로 복사하지 않습니다. 계산으로 얻을 수 있는 값은 렌더링 중에 계산하고, 무거우면 `useMemo`.
- "props가 바뀌면 state를 초기화"는 effect 대신 `key`를 바꿔서 합니다 (`<RobotPanel key={robotId} />`).

## 5. effect 규칙

- effect는 **React 밖과 동기화할 때만** 씁니다 (WebSocket · PixiJS · 타이머 · DOM 이벤트). 데이터 가공 · 이벤트 처리에는 쓰지 않습니다.
- **만든 것은 정리 함수에서 반드시 해제합니다.** React 19 StrictMode는 개발 모드에서 effect를 한 번 더 실행하므로,
  정리하지 않으면 PixiJS 앱 · Worker · 소켓이 두 개씩 생깁니다. (`render/FleetCanvas.tsx`의 `disposed` 패턴 참고)
- 비동기 결과가 늦게 와도 이미 정리된 컴포넌트를 건드리지 않게 `disposed` 플래그나 `AbortController`를 씁니다.
- `setInterval` · `requestAnimationFrame` 안에서 매번 `setState`하지 않습니다. 실시간 값은 [web-realtime.md](web-realtime.md)의 방식으로 읽습니다.

## 6. 상태는 어디에 두나 (설계서 8-4)

| 데이터 | 위치 | 하지 않는 것 |
| :--- | :--- | :--- |
| 텔레메트리 (초당 10회 × 1,000대) | `FleetBuffer` (React 밖 typed array) | React state · Zustand에 넣기 |
| UI 상태 (선택 로봇, 따라가기, 필터, 레이어 토글, 테마) | Zustand | 컨텍스트로 전역 전달 |
| 서버 데이터 (알람 · 미션 · 명령 이력, 로봇 상세) | TanStack Query | Zustand에 복사 |
| 폼 입력 중인 값 | 컴포넌트 state | 스토어에 매 키 입력 저장 |
| 주소에 남아야 하는 값 (이력 필터 · 페이지) | URL 검색 파라미터 | state에만 두기 (새로고침 · 공유 시 사라짐) |

## 7. 컴포넌트 작성

- 함수 컴포넌트 + 이름 있는 export(`export function AlarmList`). 파일 하나에 공개 컴포넌트 하나.
- props 타입은 컴포넌트 옆에 `type Props = { … }`. `any` 금지, 모르는 값은 `unknown`으로 받고 좁힙니다.
- 스타일은 Tailwind 유틸리티 + `theme/` 토큰(CSS 변수). 색 · 간격 값을 직접 쓰지 않습니다 (다크 · 라이트 테마가 깨짐).
  토큰은 `src/theme/tokens.css`(Tailwind `@theme`)에 있고 `bg-page` · `bg-surface` · `border-line` · `text-ink` · `text-muted` · `text-accent` · `text-notice`로 씁니다.
  `<html data-theme="light">`이면 라이트 값으로 바뀝니다. 로봇 상태 · 알람처럼 도메인 색은 `src/render/palette.ts`를 씁니다.
- 사용자에게 보이는 문구는 한국어, 화면설계서의 문구를 그대로 씁니다.
- 접근성: 버튼은 `<button>`, 아이콘만 있는 버튼은 `aria-label`, 키보드로 닫히는 패널은 Esc 처리 (화면설계서 M01 따라가기 해제 등).

## 8. 테스트

- 순수 함수(보간 · 디코더 · 포맷터 · 셀렉터)는 Vitest 단위 테스트 (`*.test.ts`, 같은 폴더).
- 테스트 파일은 `tsconfig.test.json`(Node 타입 포함)으로 검사합니다. 골든 파일을 `node:fs`로 읽는 것은 테스트에서만 하고, 앱 코드는 `tsconfig.app.json`(Node 타입 없음)이라 Node API를 쓸 수 없습니다.
- 컴포넌트는 사용자 동작 기준으로 필요한 것만 테스트합니다. 렌더링 성능은 테스트가 아니라 벤치마크(`apps/web/bench`)로 잽니다.

## 체크리스트

- [ ] 훅이 모두 맨 위에 있고, 조기 반환은 그 뒤에 있는가
- [ ] 인라인 `[]` · `{}` 기본값, 메모 없는 컨텍스트 `value`가 없는가
- [ ] `setState` · `onChange` 전에 값이 실제로 바뀌었는지 확인하는가 (effect에서 부모 콜백 호출 없음)
- [ ] effect에서 만든 것(소켓 · Worker · PixiJS · 타이머 · 리스너)을 정리 함수에서 해제하는가
- [ ] 텔레메트리를 React 상태에 넣지 않았는가
- [ ] `@/` 별칭을 쓰고, 다른 feature의 내부 파일을 직접 import하지 않았는가
- [ ] 하드코딩 색 없이 토큰을 썼고, 다크 · 라이트 테마에서 확인했는가
