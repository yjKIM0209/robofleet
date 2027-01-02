package com.robofleet.api.mission;

import java.time.Instant;

/**
 * 미션 응답 (protocol/openapi-v1.yaml {@code Mission}). 미션 저장 · 조회는 미션 기능에서 만들고, 지금은 로봇 상세의 {@code
 * currentMission} 자리(항상 null)에만 씁니다.
 */
public record Mission(
        long id,
        String robotCode,
        String source,
        String fromStation,
        String toStation,
        String priority,
        String status,
        Integer progress,
        Instant createdAt,
        Instant completedAt,
        Integer durationMs) {}
