package com.robofleet.api.command;

import java.time.Instant;
import java.util.UUID;

/**
 * 명령 응답 (protocol/openapi-v1.yaml {@code Command}). WebSocket {@code COMMAND_UPDATED}의 payload도 같은
 * 모양입니다.
 *
 * @param robotCode 전체 명령(FLEET)이면 null
 * @param requestedBy 요청자 아이디 (로그인 기능 전에는 null)
 * @param completedAt DONE · FAILED · TIMEOUT · REJECTED가 된 시각
 * @param latencyMs 요청 → 로봇 수신 확인(ACKED)까지
 */
public record Command(
        UUID id,
        CommandTarget target,
        String robotCode,
        CommandType type,
        CommandStatus status,
        String requestedBy,
        Instant requestedAt,
        Instant sentAt,
        Instant ackedAt,
        Instant completedAt,
        Integer latencyMs,
        String failureReason,
        String idempotencyKey) {}
