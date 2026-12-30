package com.robofleet.sim.engine;

/** 로봇 상태 (설계서 6-2). {@link #code}가 텔레메트리 status 바이트입니다. 짐 여부는 상태가 아니라 flags bit0입니다. */
public enum RobotStatus {
    IDLE(0),
    MOVING(1),
    LOADING(2),
    CHARGING(3),
    PAUSED(4),
    WAITING(5),
    ERROR(6),
    OFFLINE(7);

    public final int code;

    RobotStatus(int code) {
        this.code = code;
    }

    /** 제자리에 멈춰 있어 다른 로봇의 경로에서 장애물로 보는 상태 (설계서 6-5 "멈춘 로봇") */
    boolean blocksTraffic() {
        return this == IDLE || this == PAUSED || this == ERROR || this == OFFLINE;
    }
}
