package com.robofleet.api.sim;

import java.time.Instant;

/**
 * 시뮬레이터 현재 상태 — WebSocket {@code HELLO.sim} · {@code SIM_STATE}의 payload ({@code
 * protocol/openapi-v1.yaml} {@code SimState}). 아직 바꾸는 API가 없어 속도 · 정지 · 시나리오는 기본값입니다.
 */
public record SimState(
        int robotCount,
        int maxActive,
        double speed,
        boolean autoResolveDeadlock,
        boolean stressMode,
        boolean stopped,
        String scenario,
        boolean publicDemo,
        Instant revertAt) {}
