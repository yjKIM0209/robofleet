package com.robofleet.sim.engine;

/** 로봇이 지금 하는 일. PICK · DROP이 "운행"(동시 운행 상한에 들어가는 미션)입니다. */
enum Task {
    NONE,
    /** 피킹 스테이션으로 가서 싣기 */
    PICK,
    /** 하역 스테이션으로 가서 내리기 */
    DROP,
    /** 빈 선반 칸 아래로 가서 주차 */
    PARK,
    /** 충전소로 가서 충전 */
    CHARGE;

    boolean isMission() {
        return this == PICK || this == DROP;
    }
}
