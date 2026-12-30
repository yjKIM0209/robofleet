package com.robofleet.sim.map;

/** 맵 칸(노드) 종류. 설계서 6-1. */
public enum NodeType {
    /** 통로. 일방통행 규칙을 따릅니다. */
    AISLE,
    /** 선반 칸. 빈 로봇만 아래로 지나가고, 쉬는 로봇이 주차합니다. */
    RACK,
    /** 피킹 스테이션 (왼쪽 외곽 포켓 칸). 목적지일 때만 들어갑니다. */
    STATION_PICK,
    /** 하역 스테이션 (오른쪽 외곽 포켓 칸). 목적지일 때만 들어갑니다. */
    STATION_DROP,
    /** 충전소 (위 · 아래 외곽 포켓 칸). 목적지일 때만 들어갑니다. */
    CHARGER;

    /** 목적지일 때만 들어가는 포켓 칸인지. */
    public boolean isPocket() {
        return this == STATION_PICK || this == STATION_DROP || this == CHARGER;
    }
}
