package com.robofleet.sim.engine;

/** 개별 로봇 명령 (설계서 6-4). 이름은 API {@code RobotCommandType}과 같습니다. */
public enum RobotCommand {
    /** 그 자리에 멈춤 (적재 · 충전도 멈춤) */
    PAUSE,
    /** 일시정지 전 하던 일로 돌아감 */
    RESUME,
    /** 하던 일을 그만두고 가까운 선반 아래 빈 칸에 주차 (빈 로봇만) */
    RETURN_HOME,
    /** 장애(ERROR)에서 복구해 하던 일로 돌아감 */
    RESET
}
