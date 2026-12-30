package com.robofleet.sim.engine;

/**
 * 시뮬레이터 설정 (설계서 6-6 · 7-1 {@code /sim/config}).
 *
 * @param robotCount 보유 대수
 * @param maxActive 동시 운행 상한 — 미션을 수행 중인 로봇이 이보다 적을 때만 새 미션을 배정합니다
 */
public record SimConfig(int robotCount, int maxActive) {

    /** 기본값: 1,000대 · 상한 100 */
    public static final SimConfig DEFAULT = new SimConfig(1000, 100);

    public SimConfig {
        if (robotCount < 1) {
            throw new IllegalArgumentException("robotCount는 1 이상이어야 합니다: " + robotCount);
        }
        if (maxActive < 0) {
            throw new IllegalArgumentException("maxActive는 0 이상이어야 합니다: " + maxActive);
        }
    }
}
