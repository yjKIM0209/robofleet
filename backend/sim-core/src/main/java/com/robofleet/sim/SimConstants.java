package com.robofleet.sim;

/** sim-core 기본 상수. 시뮬레이터 본체는 {@code engine} 패키지에 있습니다. */
public final class SimConstants {

    /** 시뮬레이터 틱 주기(ms). 설계서 9-2. */
    public static final int TICK_MILLIS = 100;

    /** 초당 틱 수. */
    public static final int TICK_HZ = 1000 / TICK_MILLIS;

    private SimConstants() {}
}
