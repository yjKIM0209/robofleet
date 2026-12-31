package com.robofleet.sim.engine;

import com.robofleet.sim.protocol.RobotTelemetry;
import java.util.List;

/**
 * 틱마다 로봇 스냅샷을 만드는 시뮬레이션. 서버 틱 루프는 이 타입만 봅니다.
 *
 * <ul>
 *   <li>{@link Simulator}: 운영 시나리오 — 통행 규칙 · 운행 상한 · 주차 · 충전 · 규칙 검사 (설계서 6장)
 *   <li>{@link StressSimulator}: 부하 측정 모드 — 규칙을 끄고 모든 로봇을 움직이는 단순 이동 모델 (설계서 9-2 · 11-1)
 * </ul>
 */
public interface FleetSimulation {

    /** 한 틱(100ms) 진행합니다. */
    void tick();

    /** 지금까지 진행한 틱 수 */
    long tickCount();

    /** 로봇 수 (텔레메트리 robotIndex 0 ~ robotCount-1) */
    int robotCount();

    /** 현재 스냅샷 (로봇 번호 순서) */
    List<RobotTelemetry> telemetry();

    /** 지난 호출 이후 생긴 알람 변화. 알람을 감지하지 않는 모델(부하 측정 모드)은 항상 빈 목록입니다. */
    default List<AlarmEvent> drainAlarmEvents() {
        return List.of();
    }
}
