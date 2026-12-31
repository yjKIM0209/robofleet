package com.robofleet.api.alarm;

import com.robofleet.sim.engine.AlarmSeverity;
import com.robofleet.sim.engine.AlarmType;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * 알람 응답 (protocol/openapi-v1.yaml {@code Alarm}). WebSocket {@code ALARM_RAISED} · {@code
 * ALARM_UPDATED}의 payload도 같은 모양입니다 (ADR 0015).
 *
 * @param relatedRobots 관련 로봇 코드 — 데드락 · 충돌 위험이면 2대 이상, 첫 번째가 {@code robotCode}
 * @param detail 유형별 부가 정보 (battery · waitSeconds · distanceM · rule · nodeId)
 * @param ackedBy 확인한 사용자 이름 (로그인 기능 전에는 null)
 */
public record Alarm(
        long id,
        AlarmType type,
        AlarmSeverity severity,
        AlarmStatus status,
        String robotCode,
        List<String> relatedRobots,
        Map<String, Object> detail,
        Instant raisedAt,
        String ackedBy,
        Instant ackedAt,
        Instant clearedAt) {}
