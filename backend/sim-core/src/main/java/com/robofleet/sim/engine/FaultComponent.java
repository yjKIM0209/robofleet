package com.robofleet.sim.engine;

/** 로봇 장애 부위 (설계서 6-3 ROBOT_FAULT). 이름은 API {@code FaultComponent}와 같습니다. */
public enum FaultComponent {
    LIDAR,
    DRIVE_L,
    DRIVE_R,
    BUMPER,
    BATTERY
}
