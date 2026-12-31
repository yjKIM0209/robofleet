package com.robofleet.sim.engine;

import java.util.Optional;

/**
 * 장애 시나리오 (설계서 7-1 {@code POST /sim/scenarios/{name}} · 9-3, 화면설계서 P01-3). 시연에서 알람 → 확인 → 조치 흐름을 바로
 * 만들려고 넣습니다. {@link #id}가 API 경로 이름입니다.
 */
public enum Scenario {
    /** 통과 전용 선반 열에 빈 로봇 2대를 마주 보게 세움 → 3초 뒤 DEADLOCK */
    DEADLOCK("deadlock"),
    /** 운행 중인 로봇 3대의 배터리가 몇 초 만에 떨어짐 → LOW_BATTERY (한 대는 MAJOR까지) */
    BATTERY_DRAIN("battery-drain"),
    /** 운행 중인 로봇 1대가 장애로 멈춤 → ROBOT_FAULT (고장 부위 무작위) */
    ROBOT_FAULT("robot-fault");

    public final String id;

    Scenario(String id) {
        this.id = id;
    }

    /** API 경로 이름 → 시나리오 */
    public static Optional<Scenario> of(String id) {
        for (Scenario s : values()) {
            if (s.id.equals(id)) {
                return Optional.of(s);
            }
        }
        return Optional.empty();
    }
}
