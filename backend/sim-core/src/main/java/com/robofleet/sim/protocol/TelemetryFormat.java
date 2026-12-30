package com.robofleet.sim.protocol;

/** 텔레메트리 바이너리 v1 상수. 명세: {@code protocol/telemetry-v1.md} (설계서 7-2). */
public final class TelemetryFormat {

    /** "RF" (리틀 엔디언으로 0x46, 0x52). */
    public static final int MAGIC = 0x5246;

    public static final int VERSION = 1;

    /** 메시지 종류: 텔레메트리 스냅샷. */
    public static final int TYPE_SNAPSHOT = 1;

    public static final int HEADER_BYTES = 20;
    public static final int ROBOT_BYTES = 16;

    /** 한 프레임에 담을 수 있는 최대 로봇 수 (count는 u16). */
    public static final int MAX_ROBOTS = 0xFFFF;

    /** heading 저장 배율: rad × 10,000을 i16으로 저장합니다. */
    public static final double HEADING_SCALE = 10_000.0;

    /** flags bit0: 짐을 싣고 있음. */
    public static final int FLAG_LOADED = 1;

    /** flags bit1: 이 로봇에 활성 알람이 있음. */
    public static final int FLAG_ALARM = 1 << 1;

    /** flags bit2: 이 로봇에 처리 중인 명령이 있음. */
    public static final int FLAG_COMMAND = 1 << 2;

    /** 정의된 flags 비트 전체. 나머지 비트는 0이어야 합니다. */
    public static final int FLAG_MASK = FLAG_LOADED | FLAG_ALARM | FLAG_COMMAND;

    /** 로봇 상태 코드 최댓값 (0 IDLE ~ 7 OFFLINE, 설계서 6-2). */
    public static final int MAX_STATUS = 7;

    private TelemetryFormat() {}

    /** 로봇 수에 따른 한 프레임의 크기(바이트). */
    public static int frameBytes(int robotCount) {
        return HEADER_BYTES + ROBOT_BYTES * robotCount;
    }
}
