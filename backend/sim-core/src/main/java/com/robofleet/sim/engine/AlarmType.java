package com.robofleet.sim.engine;

/** 알람 유형 (설계서 6-3). 이름은 DB {@code alarms.type} · API {@code AlarmType}와 같습니다. */
public enum AlarmType {
    /** 대기 그래프 순환이 3초 이상 지속 */
    DEADLOCK,
    /** 두 로봇 중심 거리 0.8m 미만 */
    COLLISION_RISK,
    /** 배터리 20% 미만 (10% 미만이면 MAJOR) */
    LOW_BATTERY,
    /** 장애 시나리오로 멈춘 로봇 (고장 부위 포함). RESET 명령으로 해소 */
    ROBOT_FAULT,
    /** WAITING 30초 이상 */
    LONG_WAIT,
    /** 틱 불변식 검사 실패 (정상이면 0건) */
    RULE_VIOLATION
}
