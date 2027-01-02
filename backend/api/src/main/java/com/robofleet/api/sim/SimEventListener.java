package com.robofleet.api.sim;

import com.robofleet.api.command.CommandEvent;
import com.robofleet.sim.engine.AlarmEvent;
import java.util.List;

/**
 * 틱 루프가 내는 시뮬레이터 이벤트를 받는 쪽 (알람 · 명령 저장 등). <b>틱 스레드에서 불리므로 DB · 네트워크를 기다리지 말고</b> 대기열에 넣기만 합니다
 * (backend-java 가이드 4장).
 */
public interface SimEventListener {

    /** 이번 틱에 생긴 알람 변화 (비어 있으면 부르지 않음) */
    default void onAlarmEvents(List<AlarmEvent> events) {}

    /** 이번 단계에 생긴 명령 상태 변화 (비어 있으면 부르지 않음) */
    default void onCommandEvents(List<CommandEvent> events) {}
}
