package com.robofleet.sim.engine;

/**
 * 알람 변화 하나. 서버는 틱마다 받아 DB에 저장하고 WebSocket으로 알립니다.
 *
 * @param kind 발생 · 변경(심각도가 바뀜) · 해소(조건이 사라짐)
 * @param alarm 변화 뒤의 알람 (해소면 해소 직전 값)
 * @param tick 감지한 틱
 */
public record AlarmEvent(Kind kind, SimAlarm alarm, long tick) {

    public enum Kind {
        RAISED,
        UPDATED,
        CLEARED
    }
}
