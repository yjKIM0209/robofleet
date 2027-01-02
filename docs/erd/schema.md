# DB 스키마 (현재: Flyway V1)

기준은 마이그레이션 파일 `backend/api/src/main/resources/db/migration/`입니다. 이 문서는 한눈에 보기 위한 요약이며, 스키마를 바꾸면 같은 PR에서 고칩니다.
설계서 10장의 ERD를 따르고, 다른 점은 아래 "설계서와 다른 점"에 적습니다.

```mermaid
erDiagram
    USERS ||--o{ ROBOT_COMMANDS : requests
    USERS ||--o{ ALARMS : acknowledges
    WAREHOUSE_MAPS ||--o{ ROBOTS : hosts
    ROBOTS ||--o{ MISSIONS : performs
    ROBOTS ||--o{ ALARMS : raises
    ROBOTS ||--o{ ROBOT_COMMANDS : receives
    MISSIONS ||--o{ MISSION_EVENTS : has

    USERS {
        bigint id PK
        varchar username UK
        varchar password_hash
        varchar role "VIEWER | OPERATOR | ADMIN"
        timestamptz created_at
    }
    WAREHOUSE_MAPS {
        bigint id PK
        varchar name "UK (name, version)"
        int version
        jsonb graph "맵 JSON v1"
        timestamptz created_at
    }
    ROBOTS {
        bigint id PK
        varchar code UK "AMR-0001"
        bigint map_id FK
        varchar model
        int home_node_id "맵 노드 id"
    }
    MISSIONS {
        bigint id PK
        bigint robot_id FK "배정 전 NULL"
        varchar source "AUTO | MANUAL | UPLOAD"
        varchar from_node "스테이션 코드"
        varchar to_node "스테이션 코드"
        varchar status
        int priority
        timestamptz created_at
        timestamptz completed_at
        int duration_ms "시뮬레이터 시간"
    }
    MISSION_EVENTS {
        bigint id PK
        bigint mission_id FK "ON DELETE CASCADE"
        varchar event_type
        int node_id
        timestamptz occurred_at
    }
    ALARMS {
        bigint id PK
        bigint robot_id FK
        varchar type
        varchar severity "CRITICAL | MAJOR | MINOR"
        varchar status "ACTIVE | ACKED | CLEARED"
        jsonb detail
        timestamptz raised_at
        bigint acked_by FK
        timestamptz acked_at
        timestamptz cleared_at
    }
    ROBOT_COMMANDS {
        uuid id PK
        varchar idempotency_key UK
        varchar target "ROBOT | FLEET"
        bigint robot_id FK "FLEET이면 NULL"
        varchar type
        varchar status
        bigint requested_by FK
        timestamptz requested_at
        timestamptz sent_at "V2"
        timestamptz acked_at "V2"
        timestamptz completed_at
        varchar failure_reason
    }
```

## 인덱스

| 테이블 | 인덱스 | 용도 |
| :--- | :--- | :--- |
| `missions` | `(status, created_at)`, `(robot_id, created_at DESC)`, `(created_at)` | 목록 · 로봇별 이력 · 보관 정리 |
| `mission_events` | `(mission_id, occurred_at)`, `(occurred_at)` | 미션 상세 · 보관 정리 |
| `alarms` | `(status, raised_at DESC)`, `(robot_id, raised_at DESC)`, `(raised_at)` | 활성 알람 · 로봇별 이력 · 보관 정리 |
| `robot_commands` | `idempotency_key` UNIQUE, `(robot_id, requested_at DESC)`, `(requested_at)`, 끝나지 않은 명령만 `(robot_id, requested_at DESC)` (V2 부분 인덱스) | 중복 요청 방지 · 로봇별 이력 · 보관 정리 · 처리 중 명령 찾기 |

## 설계서와 다른 점 (V1)

| 항목 | 설계서 10장 | V1 | 이유 |
| :--- | :--- | :--- | :--- |
| 노드 컬럼 타입 | `varchar` | 노드는 `int`(`home_node_id`, `mission_events.node_id`), 미션 출발 · 도착은 스테이션 코드 `varchar` | 맵 v1(`protocol/map-v1.md`)의 노드 id가 정수이고, 미션은 스테이션(P1 · D3) 단위로 만듦 |
| `missions.source` | 없음 | `AUTO` · `MANUAL` · `UPLOAD` | "자동 생성 미션은 완료 1행만, 수동 · 업로드 미션만 이벤트 저장"(설계서 10장 · 13-3)을 구분하려면 필요 |
| `robot_commands` 검사 | 설명만 있음 | `CHECK ((target = 'ROBOT') = (robot_id IS NOT NULL))` | 개별 명령은 로봇 필수, 전체 명령은 로봇 없음을 DB가 보장 |
| `robot_state_1s` | ERD에 있음 | 만들지 않음 | 1차 범위 제외(P2), 리플레이는 녹화 파일로 (설계서 10장 · 13-3) |
| 역할 · 심각도 · 상태 값 | 설명만 있음 | `CHECK` 제약 | 잘못된 값이 들어가지 않게 DB에서 막음 |
| 알람 관련 로봇 | 표에 없음 | `alarms.detail`의 `relatedRobots`(로봇 코드 배열)에 저장, API에서는 `relatedRobots` 필드로 꺼냄 | 데드락 · 충돌 위험은 로봇 2대 이상이라 대표 로봇(`robot_id`)만으로는 부족. 따로 표를 두기에는 조회가 단순함 |

## 시드 (서버 시작 시)

- `warehouse_maps`: 현재 맵(`warehouse-60x40` v1, `graph`는 맵 JSON v1)이 없으면 넣습니다.
- `robots`: `AMR-0001`부터 설정한 로봇 수(`robofleet.sim.robot-count`)만큼 없는 행을 넣습니다. 로봇 수를 줄여도 지우지 않습니다(이력이 참조).
- `alarms`: 시작할 때 이전 실행에서 열려 있던 알람(`ACTIVE` · `ACKED`)을 `CLEARED`로 바꿉니다 (시뮬레이터가 새로 시작하므로).
- `robot_commands`: 시작할 때 이전 실행에서 끝나지 않은 명령(`REQUESTED` · `SENT` · `ACKED`)을 `FAILED`("서버가 다시 시작되어 중단되었습니다")로 닫습니다.

## 다음 마이그레이션 예정

| 버전 | 언제 | 내용 | 근거 |
| :--- | :--- | :--- | :--- |
| (적용함) `V2__command_stage_times` | 명령 API | `robot_commands`에 `sent_at` · `acked_at` 추가, 끝나지 않은 명령 부분 인덱스 | REST 초안의 명령 단계 시각 (H02 상세, ADR 0015) |
