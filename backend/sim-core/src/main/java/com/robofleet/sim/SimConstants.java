package com.robofleet.sim;

/** sim-core 기본 상수. 그래프 · A* · 노드 예약 · 데드락 판정은 1주차부터 추가합니다. */
public final class SimConstants {

    /** 시뮬레이터 틱 주기(ms). 설계서 9-2. */
    public static final int TICK_MILLIS = 100;

    /** 초당 틱 수. */
    public static final int TICK_HZ = 1000 / TICK_MILLIS;

    private SimConstants() {}
}
