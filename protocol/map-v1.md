# 맵 JSON v1

창고 맵(노드-엣지 그래프)의 JSON 형식입니다. 설계서 6-1 · 6-5 · 7-1(`GET /api/v1/maps/current`).

- **기준 구현**: `backend/sim-core`의 `WarehouseMapGenerator`(생성) · `MapJson`(직렬화). 화면설계서 프로토타입 시뮬레이터의 맵 규칙을 그대로 옮겼습니다.
- **골든 파일**: [`maps/warehouse-v1.json`](maps/warehouse-v1.json). Java 테스트는 생성 결과가 이 파일과 바이트 단위로 같은지, TS 테스트는 이 파일이
  아래 규칙을 지키는지 확인합니다.
- **다시 만들기**: 생성 규칙을 바꿨다면 `cd backend && ./gradlew :sim-core:exportMap`으로 파일을 다시 만들어 같은 PR에 넣습니다.
- 레이아웃에는 난수가 없어 언제 만들어도 결과가 같습니다. 시드는 로봇 배치 · 미션 생성에서만 씁니다.

## 최상위 필드

| 필드 | 타입 | 설명 |
| :--- | :--- | :--- |
| `version` | number | 형식 버전. 이 문서는 `1` |
| `name` | string | 맵 이름 (`warehouse-60x40`) |
| `width` · `height` | number | 칸 수 (60 × 40) |
| `cellSize` | number | 칸 한 변 길이(m). `1.0` |
| `edgeDefaults` | object | 엣지 기본값. `length` = 1.0(m) |
| `aisleColumns` | number[] | 세로 통로 열 번호 (7개) |
| `passThroughColumns` | number[] | 통과 전용 선반 열 번호 (6개, 주차 금지 · 양방향) |
| `zones` | Zone[] | 10m × 10m 구역 24개 |
| `stations` | Station[] | 피킹 P1~P15, 하역 D1~D15 (이 순서) |
| `chargers` | Station[] | 충전소 C1~C40 (이 순서) |
| `nodes` | Node[] | 칸 2,400개 (id 순서) |
| `edges` | Edge[] | 이웃한 칸 쌍마다 하나 |

## Node

| 필드 | 타입 | 설명 |
| :--- | :--- | :--- |
| `id` | number | `row * width + col` (0부터) |
| `x` · `y` | number | 칸 중심 좌표(m) = `col + 0.5`, `row + 0.5`. y는 화면 아래쪽으로 커짐 |
| `type` | string | `AISLE` · `RACK` · `STATION_PICK` · `STATION_DROP` · `CHARGER` |
| `parkable` | boolean | `RACK`에만 있음. 통과 전용 열이면 `false` |

## Edge

| 필드 | 타입 | 설명 |
| :--- | :--- | :--- |
| `from` · `to` | number | 노드 id. 두 칸은 상하좌우로 이웃 |
| `kind` | string | `AISLE` · `UNDER_RACK` (한쪽 끝이 `RACK`이면 `UNDER_RACK`) |
| `oneway` | boolean | `true`면 `from → to` 방향만, `false`면 양방향 |

- 같은 칸 쌍에 엣지는 하나뿐입니다. 길이는 `edgeDefaults.length`, 속도 제한은 시뮬레이터 설정을 따릅니다.

## Station · Zone

- Station: `code`(P1 · D1 · C1 …), `type`(`STATION_PICK` · `STATION_DROP` · `CHARGER`), `node`(노드 id)
- Zone: `code`(A1~F4, 문자 = x 방향 10m 단위 열, 숫자 = y 방향 10m 단위 행), `x` · `y` · `width` · `height`(m)

## 이동 규칙 (그래프에 담긴 것 + 시뮬레이터가 지키는 것)

| 규칙 | 어디에 |
| :--- | :--- |
| 통로 일방통행 (가로 줄 · 세로 열마다 방향 교대), 외곽 2칸 반시계 순환 | 엣지 `oneway` · 방향 |
| 선반 칸끼리 · 선반 칸과 이웃 칸 사이는 양방향 | 엣지 `UNDER_RACK`, `oneway: false` |
| **짐을 실은 로봇은 `UNDER_RACK` 엣지를 쓰지 않음** (선반 칸에 들어가지 않음) | 시뮬레이터 · 경로 계산 |
| 스테이션 · 충전소는 **목적지일 때만** 들어감 (포켓 칸) | 시뮬레이터 · 경로 계산 |
| 통과 전용 열(`parkable: false`)에는 주차하지 않음 | 배차 · 주차 |
| 한 칸에 로봇 1대 (노드 예약) | 시뮬레이터 |

## 변경 규칙

- 필드를 추가하는 것은 하위 호환이므로 `version`을 그대로 둡니다. 필드를 빼거나 의미를 바꾸면 `version`을 올리고 이 문서에 v2를 따로 씁니다.
- 맵 JSON은 화면이 시작할 때 한 번만 받습니다(라이브: REST, 데모 모드: 정적 파일).
