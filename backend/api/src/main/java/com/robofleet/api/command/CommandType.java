package com.robofleet.api.command;

/**
 * 명령 종류 (설계서 6-4). 개별 로봇 4종은 sim-core {@code RobotCommand}와 이름이 같고, 전체 정지 · 재개는 관리자 패널 작업에서 씁니다.
 */
public enum CommandType {
    PAUSE,
    RESUME,
    RETURN_HOME,
    RESET,
    EMERGENCY_STOP_ALL,
    RESUME_ALL
}
