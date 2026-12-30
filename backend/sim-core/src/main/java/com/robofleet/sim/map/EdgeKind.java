package com.robofleet.sim.map;

/** 엣지 종류. 한쪽 끝이 선반 칸이면 {@link #UNDER_RACK}입니다. 설계서 6-1 · 6-5. */
public enum EdgeKind {
    /** 통로 엣지. 누구나 지날 수 있습니다. */
    AISLE,
    /** 선반 밑 엣지. 빈 로봇만 지날 수 있습니다. */
    UNDER_RACK
}
