# 실시간 렌더링 가이드 (apps/web — render · worker · protocol)

**언제 읽나**: PixiJS 렌더링, Worker, 텔레메트리 디코딩, 보간, 미니맵, 클릭 판정을 만들거나 고칠 때.
근거: 설계서 8-1 ~ 8-3 · 8-7, 프로토콜 `protocol/telemetry-v1.md`.

## 1. 데이터가 흐르는 길

```text
WebSocket ─▶ fleet.worker.ts ─(transfer, 복사 없음)─▶ FleetBuffer(링 버퍼 3칸) ─▶ PixiJS 티커(매 프레임)
            (수신 · 디코딩 · SoA 변환)                       │
                                                             └─▶ 4Hz 요약 ─▶ React (useSyncExternalStore)
```

- **Worker**: 소켓 수신 → 바이너리 디코딩 → 필드별 배열(`x` · `y` · `heading`은 `Float32Array`, `battery` · `status` · `flags`는
  `Uint8Array`)로 바꿔 `postMessage(msg, [buffers])`로 넘깁니다. 메인 스레드에서 디코딩하지 않습니다.
- **FleetBuffer** (`src/render/fleetBuffer.ts`): 최근 스냅샷 3개만 보관합니다. 늘리지 않습니다. 보간 결과는 미리 만든 `FleetSample`에 씁니다.
- **PixiJS 티커**가 `FleetBuffer`를 직접 읽어 그립니다. React를 거치지 않습니다.
- **React**는 4Hz로 요약(선택 로봇 실시간 값, 상태별 대수)만 구독합니다.

**지금 상태**: Worker가 `VITE_WS_URL`(로컬 `ws://localhost:18080/ws/fleet`)로 서버에 먼저 붙습니다(`LiveSource`). 서버가 응답하지 않으면 바로,
연결 뒤 끊기면 다섯 번 다시 연결해 보고 Worker 안의 목 피드(`PreviewSource`)로 바꿉니다 (ADR 0017). 어느 원천이든 디코딩한 필드별 배열을 복사 없이 넘기고,
메인 스레드는 받은 배열을 `FleetBuffer`에 넣고 그리기만 합니다. 지금 원천은 헤더 배지와 상태줄(`fleetStats.source`)에 나옵니다.
정적 배포(Cloudflare Pages)는 `VITE_WS_URL`이 비어 있어 미리보기만 씁니다.
서버가 부하 측정 모드면(HELLO `sim.stressMode`) 헤더 아래 "부하 측정 중" 띠를 보이고, 상태줄은 상한 "없음", 규칙 위반 대신 "검사 안 함"을 씁니다.
알람 · 명령 이벤트(`ALARM_RAISED` · `ALARM_UPDATED` · `COMMAND_UPDATED`)는 Worker가 해석하지 않고 `event` 메시지로 넘기고, 메인 스레드의 `fleetLink`가 기능에 전달합니다.
미리보기에서는 원격 명령도 Worker 안 목 함대가 흉내 냅니다: 화면이 접수된 명령(`REQUESTED`)을 `command` 메시지로 넘기면 `PreviewCommandRelay`가 서버와 같은 순서(SENT → 1~3단계 뒤 ACKED + 실행 → DONE/FAILED, 못 보내면 REJECTED)로 `COMMAND_UPDATED` 이벤트를 보냅니다 (복귀는 흉내 내지 않음).
순번은 모든 이벤트가 나눠 쓰므로 알람 피드도 명령 이벤트를 순번 확인에는 셉니다
(순번 확인 · 쿼리 캐시 반영은 [web-api.md](web-api.md) 3장). 상태줄의 "이동"은 움직이는 로봇 전부라 미션 로봇만 세는 상한을 잠깐 넘을 수 있어 분수로 쓰지 않습니다.

| 파일 | 하는 일 |
| :--- | :--- |
| `worker/fleet.worker.ts` | Worker 진입점. `start` · `view` · `active` · `command`(미리보기 명령) · `stop` 메시지를 받아 라이브 원천을 돌리고, 라이브가 끝나면 미리보기로 바꿈 |
| `worker/liveSource.ts` | 라이브 원천: WebSocket → HELLO(로봇 수 · 운행 상한 · 순번)를 `source`로 알림, 알람 이벤트는 그대로 `event`로 → 스냅샷 디코딩 → `postMessage(frame, transferList)`. 숨긴 탭이면 서버에 `VIEW`(1Hz), 최신 1개만 보관. 재접속 1 · 2 · 4 · 8 · 16초 |
| `worker/fleetSource.ts` | 미리보기 원천: 목 피드 → 바이너리 → `decodeTelemetry` → `postMessage(frame, transferList)`. 숨긴 탭이면 1Hz로 진행하며 최신 1개만 보관, 다시 보이면 `reset` + 지금 시각 프레임 |
| `worker/previewCommands.ts` | 미리보기 원격 명령 흉내: 목 함대(`createMockFleet`의 `commandRejectReason` · `executeCommand` · `markCommand`)로 서버 `CommandRelay`와 같은 단계 · 거부 문구. 이벤트 순번은 미리보기 원천 안에서 1부터 |
| `worker/messages.ts` | 메인 ↔ Worker 메시지 타입(`frame` · `reset` · `source`(라이브면 HELLO 순번 포함) · `event`(알람 · 명령) · `error`, 메인 → Worker `command`)과 `transferList` |
| `render/fleetWorker.ts` | 메인 쪽: Worker를 띄우고 프레임 · reset · 원천을 `FleetCanvas`에 전달. `visibilitychange`와 사용자 조작(1분에 한 번 `ACTIVE`)을 Worker에 알림 |

| 파일 | 하는 일 |
| :--- | :--- |
| `render/mapLayer.ts` | 정적 맵: 바닥 · 선반 · 통과 전용 열(청록 점선) · 통행 방향 꺾쇠 · 스테이션 · 충전소. 선반 틀은 따로(`createRackFrames`) |
| `render/robotLayer.ts` | 로봇 스프라이트 1,000개. 아틀라스 1장(채움 · 테두리 · 점선 · 방향선 없는 테두리) + `tint`. 선반 칸 위면 반투명 + 선반 틀 아래 레이어로 옮김 |
| `render/palette.ts` | 맵 · 로봇 상태 · 알람 심각도 색의 **유일한 기준** (화면설계서 4장). 범례 · KPI 같은 DOM도 `cssColor()`로 같은 값을 씀 |
| `render/viewport.ts` · `render/camera.ts` | 카메라: 맞춤 · 커서 기준 휠 줌(최대 1m당 80px, 최소 맞춤의 절반) · 드래그 이동(맵이 화면에 80px 이상 남게). 줌 · 이동 전에는 창 크기가 바뀌면 다시 맞춤. 5px 안에서 눌렀다 떼면 클릭(`onTap`, 월드 좌표), 넘으면 드래그(`onPan` 한 번 — 따라가기 끔). `centerOn`은 배율을 두고 가운데만 옮김(따라가기) |
| `render/fleetStats.ts` | 4Hz 요약 스토어: 상태별 대수 · 주차 · 규칙 위반(짐 실은 로봇이 선반 칸) · FPS · 지연 · 수신량. 상태줄(M01-7) · KPI 바(M01-2)가 구독 |
| `render/mapController.ts` | 맵 도구 버튼(+ · − · 맞춤)이 카메라를 움직이는 창구. 맞춤은 따라가기를 끔. 로봇으로 옮겨 가기는 여기로 하지 않고 `selection`으로 고름 |
| `render/fleetLink.ts` | Worker → React 기능: 데이터 원천(`pending` · `live` · `preview`)과 서버 이벤트(HELLO 순번 · 알람 발생/변경 · 명령 상태). 텔레메트리는 지나가지 않음. 반대 방향은 미리보기 명령 하나(`previewCommand` → Worker) |
| `render/alarmOverlay.ts` · `render/alarmLayer.ts` | React(알람 기능) → 렌더: 고리를 그릴 로봇 · 심각도 · 깜박임, 데드락 화살표. 티커가 매 프레임 읽어 로봇 위치에 그림. 확인 전 CRITICAL은 1초 주기 깜박임, 움직임 줄이기 설정이면 굵은 고리 |
| `render/selection.ts` | 선택 로봇 · 따라가기 · 경로 (Zustand 스토어, 화면설계서 D-9). 고르는 곳: 맵 클릭 · 코드 검색 · 알람 위치 보기 · 주소 `?robot=`. 고르면 따라가기 켜짐, 드래그 · 맞춤 · Esc · 선택 해제로 꺼짐(휠 줌은 유지). `seq`는 고를 때마다 늘어 패널 탭 전환 · 카메라 이동에 씀 |
| `render/pick.ts` | 클릭 판정: 반지름(0.45m, 축소했으면 화면 12px) 안 가장 가까운 로봇 |
| `render/selectionLayer.ts` | 선택 링 + 경로선(선반 밑 짧은 점선 · 통로 긴 점선 · 목적지 고리). 지난 칸은 잘라 내고(`trimRoute`), 칸 사이 선은 경로가 바뀌거나 칸을 지날 때만, 로봇 → 다음 칸 한 구간만 매 프레임 다시 그림. 장애 · 통신 끊김이면 경로를 넘기지 않음 |
| `render/selectedRobot.ts` | 선택 로봇 실시간 값 4Hz 요약(배터리 · 속도 · 위치 · 회전각 · 짐 · 선반 아래). 속도는 텔레메트리에 없어 `FleetBuffer.speedOf`(최근 두 스냅샷 거리 ÷ 시간)로 계산 |

- **React와 렌더 쪽이 만나는 창구는 여섯뿐입니다**: `fleetStats`(4Hz 요약, `useSyncExternalStore`) · `fleetLink`(원천 · 서버 이벤트 · 미리보기 명령) ·
  `mapController`(카메라 명령) · `alarmOverlay`(맵에 그릴 알람 표시 값) · `selection`(선택 · 따라가기 · 경로, 티커는 `getState()`로 읽음) · `selectedRobot`(선택 로봇 4Hz 값).
  컴포넌트가 `FleetBuffer`나 스프라이트를 직접 만지지 않습니다.

## 2. 절대 규칙

| 규칙 | 이유 |
| :--- | :--- |
| 텔레메트리를 React state · Zustand에 넣지 않는다 | 초당 10회 × 1,000대면 React가 화면 전체를 계속 다시 그립니다 |
| 프레임마다 새 객체 · 배열 · `Graphics`를 만들지 않는다 | GC가 주기적으로 프레임을 끊습니다. 미리 만들어 재사용합니다 |
| 로봇은 텍스처 아틀라스 1장 + `tint`로 그린다 (채움 · 테두리 · 점선 테두리) | 배치 렌더로 1,000개를 드로 콜 몇 번에 그립니다 |
| 정적 맵 · 선반 틀은 한 번 그려 텍스처로 캐시한다 | 바뀌지 않는 것을 매 프레임 그리지 않습니다 |
| 그리는 순서: 선반 아래 로봇 → 선반 틀 → 통로 로봇 → 오버레이 | 순서가 곧 의미입니다 (설계서 8-3, 규칙 위반 구분) |
| 색 = 상태, 모양 = 짐 여부 (빈 로봇 테두리 · 짐 실은 로봇 채움 · 통신 끊김 점선) | 화면설계서 D-8. 색 농도로 짐 여부를 나누지 않습니다 |

## 3. 보간 (설계서 8-2)

- 렌더 시점 = 현재 시각 − 120ms. 그 시점을 감싸는 두 스냅샷 사이를 선형 보간합니다.
- 회전은 −π ~ π에서 **가장 짧은 방향**으로 보간합니다 (359° → 1°가 한 바퀴 돌지 않게).
- 스냅샷이 늦으면 최대 200ms까지만 예측 이동, 그 뒤에는 멈춰 그립니다.
- 시계 차이는 (수신 시각 − `serverTimeMs`)의 지수 이동 평균으로 보정합니다.
- 보간 함수는 순수 함수로 두고 단위 테스트를 씁니다 (경계: 각도 랩어라운드, 스냅샷 1개뿐, 늦은 스냅샷).

## 4. React와 만나는 곳

- 요약 값은 `useSyncExternalStore`로 구독하고, 스토어는 4Hz(250ms)로만 알림을 보냅니다. 값이 같으면 알리지 않습니다.
- PixiJS 앱 · Worker · 소켓은 effect에서 만들고 정리 함수에서 해제합니다. React 19 StrictMode는 개발 모드에서 effect를 두 번
  실행하므로 생성과 해제가 반드시 짝이어야 합니다. 비동기 `app.init()`이 끝나기 전에 정리되면 끝난 뒤 바로 `destroy`합니다
  (`render/FleetCanvas.tsx` 참고).
- 선택 · 따라가기 · 레이어 토글 같은 UI 상태는 Zustand에서 읽되, 티커 안에서는 `useStore.getState()`로 읽습니다 (구독 아님).

## 5. 실시간 처리 구현 규칙 (설계서 8-7)

| 대상 | 규칙 |
| :--- | :--- |
| 숨긴 탭 | `visibilitychange`에서 서버에 `{"type":"VIEW","visible":false}` → 서버가 이 세션만 1Hz. Worker는 최신 프레임 1개만 보관(쌓지 않음). 다시 보이면 `visible:true`, 보간 버퍼를 비우고 다음 프레임부터 그림 |
| 사용자 조작 알림 | 클릭 · 키 입력 등이 있으면 1분에 최대 1번 `{"type":"ACTIVE"}`. 30분 동안 없으면 서버가 4002로 끊음 → "계속 보기" |
| 렌더러 | `preference: 'webgl'`로 고정 (측정 일관성). `webglcontextlost` 때 텍스처를 다시 만들어 복구 |
| 해상도 | `resolution`은 `Math.min(devicePixelRatio, 2)`. 벤치마크는 1로 고정 |
| 글자 | `BitmapText`는 로봇 코드(숫자 · 영문)에만. "규칙 위반" 같은 한글은 DOM 오버레이나 일반 `Text` |
| 라벨 LOD | 줌 1.5배 이상에서만 로봇 라벨 표시 (화면설계서 M01-2) |
| 클릭 판정 | 클릭은 가끔이라 한 번 훑음(1,000대에 0.1ms 미만, `render/pick.ts`). 마우스를 올릴 때마다 판정(호버)하게 되면 균일 그리드 공간 해시로 가까운 로봇만 검사 |
| 미니맵 | 별도 저해상도 렌더, 5fps |
| 루프 | 티커 외에 `requestAnimationFrame` · `setInterval` 루프를 따로 만들지 않음. 꼭 필요하면 할 일이 없을 때 멈추는 조건을 둠 |

## 6. 프로토콜 · 골든 샘플

- 디코더(`src/protocol/telemetry.ts`의 `decodeTelemetry`)는 `protocol/telemetry-v1.md`를 그대로 구현합니다 (헤더 20바이트 + 로봇당 16바이트, 리틀 엔디언, `flags` bit0 = 짐).
  목 데이터 · 테스트에서 프레임이 필요하면 같은 파일의 `encodeTelemetry`를 씁니다 (서버와 같은 바이트, 골든 샘플로 확인).
  로봇 1,000대가 움직이는 프레임이 필요하면 `src/mock/fleet.ts`의 `createMockFleet(map).frame()`을 씁니다 (시드 고정, 맵 규칙 준수 — [web-api.md](web-api.md) 7장).
  상태 코드 ↔ 이름은 `RobotStatusCode` · `ROBOT_STATUS_NAMES`(같은 파일)를 씁니다.
- `protocol/golden/`의 `.bin`을 디코딩해 `.json` 기대값과 비교하는 테스트가 항상 통과해야 합니다. Java 인코더도 같은 파일을 씁니다.
- 프로토콜을 바꾸면 Java 인코더 · TS 디코더 · 명세 · 골든 샘플을 같은 PR에서 고칩니다. 버전 필드를 올립니다.
- 알 수 없는 프로토콜 버전을 받으면 그리지 않고 "버전이 맞지 않습니다" 상태로 둡니다 (조용히 틀린 값을 그리지 않음).

## 7. 성능 측정

- FPS는 GPU 없는 CI에서 재지 않습니다. CI는 동작 확인만, 측정은 고정한 실제 PC의 Chrome에서 `apps/web/bench`로 합니다.
- 빠른 확인은 상태줄로 합니다: 개발 서버에서는 항상, 배포 화면(미리보기 주소 포함)은 주소 끝에 `?debug=1`을 붙이면 FPS · 지연 · 수신량이 보입니다.
  GPU 없는 환경(소프트웨어 렌더링)의 FPS는 화면 크기에 비례해 떨어지므로 성능 판단에 쓰지 않습니다.
- 결과는 `docs/bench/`에 CSV로 남깁니다 (설계서 11장). 성능 예산을 깨는 PR은 측정값을 PR에 적습니다.
- 성능 문제를 고칠 때도 [00-workflow.md](00-workflow.md) 2장처럼 먼저 잽니다 (Chrome Performance 패널, `robofleet` 지표).

## 체크리스트

- [ ] 텔레메트리가 React 상태를 거치지 않는가
- [ ] 티커 안에서 매 프레임 객체 · 배열 · `Graphics`를 새로 만들지 않는가
- [ ] Worker · 소켓 · PixiJS 앱 · 텍스처를 정리 함수에서 해제하는가 (StrictMode 두 번 실행에도 하나만 남는가)
- [ ] 숨긴 탭에서 프레임이 쌓이지 않고, 다시 보일 때 튀지 않는가
- [ ] 각도 보간이 가장 짧은 방향인가 (테스트 있음)
- [ ] 한글 라벨에 `BitmapText`를 쓰지 않았는가
- [ ] 골든 샘플 디코딩 테스트가 통과하는가
