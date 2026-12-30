-- RoboFleet 2D 스키마 v1 (설계서 10장)
-- 원칙: 10Hz 텔레메트리 원본은 저장하지 않습니다. robot_state_1s(리플레이용 1초 다운샘플)는 1차 범위에서 제외(P2)합니다.
-- 노드는 맵 v1(protocol/map-v1.md)의 정수 id, 스테이션은 코드(P1~P15, D1~D15)로 저장합니다.
-- 보관 기간: 알람 · 명령 30일, 미션 · 미션 이벤트 7일. 매일 04:00 정리 작업이 *_at 인덱스로 1만 행씩 지웁니다.

CREATE TABLE users (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username      VARCHAR(50)  NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    role          VARCHAR(16)  NOT NULL CHECK (role IN ('VIEWER', 'OPERATOR', 'ADMIN')),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE warehouse_maps (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name       VARCHAR(50) NOT NULL,
    version    INT         NOT NULL,
    graph      JSONB       NOT NULL, -- 맵 JSON v1 전체
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (name, version)
);

CREATE TABLE robots (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code         VARCHAR(16) NOT NULL UNIQUE, -- AMR-0001 ~
    map_id       BIGINT      NOT NULL REFERENCES warehouse_maps (id),
    model        VARCHAR(32) NOT NULL,
    home_node_id INT -- 주차(대기) 위치 노드 id, 없으면 가까운 선반 칸
);

CREATE TABLE missions (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    robot_id     BIGINT REFERENCES robots (id), -- 배정 전에는 NULL
    source       VARCHAR(8)  NOT NULL DEFAULT 'AUTO' CHECK (source IN ('AUTO', 'MANUAL', 'UPLOAD')),
    from_node    VARCHAR(16) NOT NULL, -- 출발 스테이션 코드
    to_node      VARCHAR(16) NOT NULL, -- 도착 스테이션 코드
    status       VARCHAR(16) NOT NULL,
    priority     INT         NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ,
    duration_ms  INT -- 시뮬레이터 시간 기준 소요 시간 (일시정지 구간 제외)
);
CREATE INDEX idx_missions_status_created ON missions (status, created_at);
CREATE INDEX idx_missions_robot_created ON missions (robot_id, created_at DESC);
CREATE INDEX idx_missions_created ON missions (created_at);

-- 자동 생성 미션은 이벤트를 남기지 않고(완료 때 missions 1행만), 수동 · 업로드 미션만 저장합니다.
CREATE TABLE mission_events (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    mission_id  BIGINT      NOT NULL REFERENCES missions (id) ON DELETE CASCADE,
    event_type  VARCHAR(16) NOT NULL,
    node_id     INT,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_mission_events_mission ON mission_events (mission_id, occurred_at);
CREATE INDEX idx_mission_events_occurred ON mission_events (occurred_at);

CREATE TABLE alarms (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    robot_id   BIGINT      NOT NULL REFERENCES robots (id),
    type       VARCHAR(20) NOT NULL, -- DEADLOCK, COLLISION_RISK, LOW_BATTERY, ROBOT_FAULT, LONG_WAIT, RULE_VIOLATION
    severity   VARCHAR(8)  NOT NULL CHECK (severity IN ('CRITICAL', 'MAJOR', 'MINOR')),
    status     VARCHAR(8)  NOT NULL CHECK (status IN ('ACTIVE', 'ACKED', 'CLEARED')),
    detail     JSONB, -- 관련 로봇, 고장 부위(component), 규칙 이름 등
    raised_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    acked_by   BIGINT REFERENCES users (id),
    acked_at   TIMESTAMPTZ,
    cleared_at TIMESTAMPTZ
);
CREATE INDEX idx_alarms_status_raised ON alarms (status, raised_at DESC);
CREATE INDEX idx_alarms_robot_raised ON alarms (robot_id, raised_at DESC);
CREATE INDEX idx_alarms_raised ON alarms (raised_at);

CREATE TABLE robot_commands (
    id              UUID PRIMARY KEY,
    idempotency_key VARCHAR(64) NOT NULL UNIQUE,
    target          VARCHAR(8)  NOT NULL CHECK (target IN ('ROBOT', 'FLEET')),
    robot_id        BIGINT REFERENCES robots (id), -- 전체 명령(FLEET)이면 NULL
    type            VARCHAR(24) NOT NULL, -- PAUSE, RESUME, RETURN_HOME, RESET, EMERGENCY_STOP_ALL, RESUME_ALL
    status          VARCHAR(12) NOT NULL, -- REQUESTED, SENT, ACKED, DONE, FAILED, TIMEOUT, REJECTED
    requested_by    BIGINT REFERENCES users (id),
    requested_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at    TIMESTAMPTZ,
    failure_reason  VARCHAR(200),
    CHECK ((target = 'ROBOT') = (robot_id IS NOT NULL))
);
CREATE INDEX idx_commands_robot_requested ON robot_commands (robot_id, requested_at DESC);
CREATE INDEX idx_commands_requested ON robot_commands (requested_at);
