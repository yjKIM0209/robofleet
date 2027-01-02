# API 연동 가이드 (apps/web — api · features)

**언제 읽나**: REST를 호출하거나, TanStack Query 훅 · 로그인 · 오류 표시 · 엑셀 내려받기를 만들 때.
근거: 설계서 7-1 · 7-3 · 7-4 · 8-4 · 9-5 · 13-1, 화면설계서 A01 · M04 · H01~H03.

## 1. 호출은 한 곳으로

- **모든 REST 호출은 `src/api/client.ts`의 클라이언트를 거칩니다.** 컴포넌트 · 훅에서 `fetch`를 직접 부르지 않습니다.
  이유: 기본 주소 · 인증 헤더 · 타임아웃 · 오류 변환을 한 곳에서 바꿀 수 있어야 합니다.
- **기본 주소는 `VITE_API_BASE`**, 경로는 `/api/v1/...` 상대 경로로 씁니다. 도메인 · IP를 코드에 쓰지 않습니다.
- **타입은 생성물만 씁니다.** OpenAPI에서 `openapi-typescript`로 만든 `src/api/generated/`(손으로 고치지 않음)를 쓰고, 응답 타입을 손으로 쓰지 않습니다.
  화면 코드에서는 `Schemas['Alarm']`처럼 씁니다 (`src/api/schema.ts`). WebSocket 이벤트 타입(`Schemas['WsEvent']`)도 같은 생성물에 있습니다.
  - 원본: 지금은 `protocol/openapi-v1.yaml`(ADR 0015). 백엔드 컨트롤러는 이 파일과 같은 모양 · 설명을 따르고, 나중에는 springdoc 출력이 원본이 됩니다.
  - 원본을 바꾸면 `pnpm api:gen`으로 다시 만들고 같은 PR에 넣습니다. `pnpm verify`의 `api:check`가 차이를 잡습니다 (springdoc 출력과 비교하는 CI 계약 검사는 추가 예정, 설계서 12-3).

### 클라이언트가 하는 일

| 항목 | 동작 |
| :--- | :--- |
| 인증 | JWT를 `Authorization: Bearer`로 붙임. 토큰은 메모리에 두고 새로고침 유지를 위해 `sessionStorage`에만 백업(`localStorage`는 쓰지 않음). 로그인 전 공개 API는 `{ auth: false }` |
| 타임아웃 | 기본 10초 (`AbortController`). 엑셀 내보내기는 60초 |
| 오류 변환 | `!res.ok`이면 응답의 RFC 9457 Problem Details(`type` · `title` · `status` · `detail` · `errors`)를 읽어 `ApiError`로 throw |
| 401 | 로그인 모달을 열고, 로그인하면 **하려던 요청을 다시 실행** (설계서 9-5, 화면설계서 A01-3) |
| 429 | "잠시 후 다시 시도" 안내 (공개 데모 관리 동작 분당 5회 제한 등) |
| 명령 API | `Idempotency-Key`(UUID)를 요청별 `headers`로 붙임(`features/robots/api.ts`). 누를 때마다 새 키, "다시 시도"(응답을 못 받음)는 같은 키 |

**지금 상태**: `src/api/client.ts`는 기본 주소 · 10초 제한(호출부 `signal`과 함께) · 배열 쿼리 반복(`status=ACTIVE&status=ACKED`) ·
JSON 본문(`body`) · 요청별 헤더(`headers`) · Problem Details → `ApiError`까지 합니다. 인증 헤더 · 401 재시도 · 429 안내는 로그인 기능에서 붙입니다.
UUID는 `src/lib/uuid.ts`(`crypto.getRandomValues`)로 만듭니다 — `crypto.randomUUID`는 https · localhost에서만 있어 사내망 다른 PC의 `http://IP` 접속에서 깨집니다.
서버는 `/api/**`에 CORS를 열어 두었고, 허용 웹 주소는 WebSocket과 같은 `robofleet.ws.allowed-origins`입니다 (로컬 `http://localhost:[*]`).

```ts
// 사용 예 — 컴포넌트가 아니라 features/<이름>/api.ts 에서
export const getAlarms = (q: AlarmQuery, signal?: AbortSignal) =>
  api.get<AlarmPage>('/api/v1/alarms', { query: q, signal });
```

## 2. 오류는 한 번만 보여 줍니다

- **오류 안내는 공통 계층(전역 토스트 · 배너)이 한 번 띄웁니다.** 호출부의 `catch`는 로딩 해제 같은 뒷정리만 하고 또 띄우지 않습니다.
  두 군데서 띄우면 같은 오류가 두 번 보입니다.
- 화면이 직접 안내해야 하는 경우(예: 폼 필드별 검증 오류)만 `{ silentError: true }`로 공통 안내를 끄고 `catch`에서 처리합니다.
- 백그라운드 재조회(4Hz 요약, 주기 갱신)는 실패해도 토스트를 띄우지 않습니다. 연결 상태는 화면설계서 M04 배너로만 보여 줍니다.
- 오류를 삼키지 않습니다. `catch`에서 아무것도 안 하고 넘어가면 원인을 찾을 수 없습니다.

## 3. TanStack Query 규칙

- **쿼리 키는 feature별 팩토리**로 만듭니다. 문자열을 흩어 쓰지 않습니다.

```ts
export const alarmKeys = {
  all: ['alarms'] as const,
  list: (q: AlarmQuery) => [...alarmKeys.all, 'list', q] as const,
  detail: (id: string) => [...alarmKeys.all, 'detail', id] as const,
};
```

- `queryFn`은 `signal`을 클라이언트에 넘겨, 화면을 떠나면 요청이 취소되게 합니다.
- 서버 데이터를 Zustand에 복사하지 않습니다. 필요한 곳에서 같은 쿼리를 다시 구독합니다 (캐시가 중복 요청을 막음).
- 변경(mutation) 뒤에는 관련 키만 무효화합니다 (`invalidateQueries({ queryKey: alarmKeys.all })`).
- **WebSocket 이벤트는 쿼리 캐시에 합칩니다** (`setQueryData`). 알람 발생 · 확인, 명령 상태 변화가 REST 목록과 한곳에서 맞춰집니다 (설계서 8-4).
  이벤트 `seq`가 비면 해당 키를 무효화해 REST로 다시 맞춥니다 (설계서 7-3).
- 기본값: `staleTime` 30초, 창 포커스 재조회 끔(실시간 이벤트로 갱신), 재시도 1회(4xx는 재시도 안 함). `src/main.tsx`에 있습니다.
- **첫 구현 — 알람 콘솔**(`features/alarms`):
  - 열린 알람은 `GET /alarms?status=ACTIVE&status=ACKED&size=500` 한 번 (서버는 열린 알람만 찾으면 24시간 기본 기간을 두지 않음), 키는 `['alarms', 'open', 원천]`.
  - `feed.ts`: HELLO(연결 · 다시 연결)마다 다시 부르고, 이벤트 `seq`가 직전 + 1이 아니면 반영 후 다시 부릅니다.
    조회하는 동안 온 이벤트는 모아 두었다가 응답 목록에 다시 반영합니다 (응답이 그 이벤트보다 먼저 만들어졌을 수 있음). 해소(`CLEARED`)는 목록에서 뺍니다.
  - 확인은 응답 알람을 바로 반영하고, 409 · 404면 목록을 다시 맞춥니다. 공통 오류 안내 계층이 생기기 전까지 실패 문구는 카드 · 배너에 직접 보입니다.
  - 미리보기(서버 없음)는 같은 키 자리에 목 알람(`preview.ts`, 맵 Worker와 같은 시드)을 꽂고, 확인은 이 화면 안에서만 바뀝니다.
    미리보기에서 리셋이 끝나면(`COMMAND_UPDATED` RESET DONE) 그 로봇의 장애 알람을 목록에서 뺍니다 (라이브는 서버가 `ALARM_UPDATED`로 알림).
- **로봇 상세 · 명령**(`features/robots`):
  - 상세는 `GET /robots/{code}`, 키 `['robots', 'detail', 원천, 코드]`. 라이브는 1초마다 다시 받아 경로선 · 하는 일 · 처리 중 명령을 맞춥니다 (미션 이벤트가 생기기 전까지, 숨긴 탭에서는 멈춤).
    맵 표시(경로선)와 패널이 같은 쿼리를 써서 요청은 한 번입니다. 실시간 값(상태 · 배터리 · 위치)은 REST가 아니라 텔레메트리 4Hz 요약(`selectedRobot`)에서 읽습니다.
  - 명령 목록은 키 `['robots', 'commands', 원천, 코드]` 한 칸에 접수 응답 · `COMMAND_UPDATED` · 조회 결과를 모읍니다. 같은 명령은 단계가 앞서는 쪽만 남겨(`applyCommand`)
    접수 응답(REQUESTED)이 WebSocket의 SENT · DONE보다 늦게 와도 되돌아가지 않습니다. 선택할 때 한 번 `GET /commands?robotCode=&size=5`로 받아 캐시에 있던 것과 합칩니다.
    이벤트는 캐시가 있는 로봇만 고칩니다 (빈 캐시를 만들면 그 로봇을 고를 때 조회를 건너뜀).
  - 처리 중으로 알고 있던 명령이 상세의 `pendingCommand`에서 사라졌으면 2초 뒤 `GET /commands/{id}`로 한 번 맞춥니다 (끊긴 동안 이벤트를 놓쳤을 때).

## 4. 목록 · 이력 화면

- 목록 파라미터는 `page` · `size` · `sort`, 이력 기본 기간은 최근 24시간 (설계서 7-1, H-1 · H-2).
- 필터 · 페이지는 URL 검색 파라미터에 둡니다 (새로고침 · 링크 공유 시 유지).
- **엑셀 내려받기**는 목록과 같은 필터로 `/…/export`를 부르고 Blob으로 받습니다. 파일명은 `Content-Disposition`의
  `filename*=UTF-8''…`를 디코딩해서 씁니다 (한글 파일명). 최대 10,000행 안내를 버튼 옆에 둡니다.

## 5. 명령 보내기 (설계서 7-4)

- `POST /robots/{id}/commands`는 `202` + `commandId`를 돌려줍니다. 버튼은 즉시 "보내는 중"으로 바꾸고,
  최종 결과(성공 · 실패 · 시간 초과)는 WebSocket 명령 이벤트(`COMMAND_UPDATED`)로 받습니다. REST 응답을 완료로 보지 않고,
  낙관적 업데이트(먼저 성공으로 그리기)도 쓰지 않습니다 — 관제 화면에서 실제와 다른 상태를 보여 주면 안 됩니다.
- 권한이 없으면(익명 = VIEWER) 버튼을 비활성으로 두고 이유를 툴팁으로 보여 줍니다. 서버도 막지만 화면에서 먼저 막습니다.
- 데모 모드(녹화 재생)에서는 명령 · 확인 버튼을 모두 막습니다.
- **지금 상태**(`features/robots/CommandPanel.tsx`): 일시정지 · 재개 · 복귀 · 리셋. 복귀 · 리셋은 패널 안 확인 상자로 한 번 더 묻고(화면설계서 M02-1),
  처리 중이면 그 로봇 버튼을 모두 막습니다(M02-2). 버튼은 서버 시뮬레이터의 거부 규칙과 같게 미리 막고 이유를 `title`로 보여 줍니다(`commandAvailability`) —
  그래도 그사이 상태가 바뀌면 서버가 `REJECTED`로 알립니다. 진행은 요청 → 전송 → 수신 확인, 결과는 "완료 · 수신 241ms" · "거부 · 사유" · "시간 초과 (5초)"로 보입니다.
  권한(VIEWER 비활성)은 로그인 기능과 함께 붙입니다. 미리보기는 REST 대신 Worker의 목 함대로 보내 같은 이벤트를 받습니다 (복귀는 흉내 내지 않아 버튼을 막음).

## 6. 라이브 / 데모 판단 (ADR 0014, 설계서 13-1)

- 앱 시작 때 `GET {VITE_API_BASE}/api/v1/health`를 2초 제한으로 한 번 부릅니다. 응답하면 라이브, 실패하거나
  `VITE_API_BASE`가 비어 있으면 바로 데모 모드로 엽니다.
- 라이브 중 연결이 끊기면 5회 재시도 후 데모로 전환합니다. 종료 코드 4001(접속 상한)은 "데모 모드로 보기", 4002(30분 무조작)는
  "계속 보기"를 보여 줍니다 (화면설계서 M04).
- 데모 모드에서는 REST를 부르지 않습니다. 이력 메뉴는 비활성입니다.

## 7. 목 데이터 — 서버 없이 화면 만들기

- `src/mock/`이 서버와 같은 타입 · 같은 바이트로 데이터를 만듭니다. 시드가 같으면 결과가 같아 테스트에 그대로 씁니다.
  - `createMockFleet(map, { seed, robotCount, activeCount })` — 로봇 목록(`GET /robots` 모양) + 100ms마다 텔레메트리 프레임(`frame()`).
    맵 위를 무작위로 걷지만 일방통행 · 짐 실은 로봇 선반 금지 · 한 칸 1대를 지킵니다 (규칙 위반 표시가 잘못 켜지지 않음).
  - `createMockRecords(fleet, map)` — 알람 · 미션 · 명령 이력. 활성 알람은 텔레메트리 `FLAG_ALARM` 로봇과, 진행 중 미션은 짐 실은 운행 로봇과 맞춥니다.
  - `mockPage` · `mockRobotDetail` · `mockMissionStats` — 페이지 · 상세 · 처리량 응답 모양.
- 목 데이터는 개발 · 테스트와 **녹화 재생이 생기기 전까지의 공개 미리보기**에서만 씁니다. 공개 화면에 쓸 때는 헤더에 "미리보기 데이터" 배지를 붙입니다.
  녹화 재생(데모 모드, ADR 0010)이 생기면 공개 화면은 녹화로 바꾸고, 목 데이터는 개발 · 테스트용으로만 남깁니다.
- 운영 화면의 로직(알람 판단 · 권한 · 명령 처리)이 목 데이터에 기대면 안 됩니다. 목 데이터는 "데이터 원천" 자리에만 꽂습니다.

## 체크리스트

- [ ] `fetch`를 직접 부르지 않고 `src/api/client.ts`를 거쳤는가
- [ ] 응답 타입을 손으로 쓰지 않고 `src/api/generated/`의 생성 타입을 썼는가
- [ ] 오류 안내가 한 번만 뜨는가 (`catch`에서 중복 안내 없음)
- [ ] 쿼리 키 팩토리를 쓰고, `signal`을 넘겼는가
- [ ] 명령 결과를 REST 응답이 아니라 WebSocket 이벤트로 확정하는가
- [ ] 엑셀 한글 파일명이 깨지지 않는가
- [ ] 데모 모드에서 REST 호출 · 명령 버튼이 막혀 있는가
