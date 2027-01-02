package com.robofleet.sim.engine;

import java.util.List;

/**
 * 로봇 한 대의 지금 상태 (로봇 상세 화면용). 틱 스레드가 만들어 다른 스레드에 넘기는 값이라 바뀌지 않습니다.
 *
 * @param index 텔레메트리 robotIndex
 * @param status 상태
 * @param task 하는 일 (PICK · DROP · PARK · CHARGE, 없으면 null)
 * @param parked 선반 아래 주차 위치에 서 있음
 * @param loaded 짐 있음
 * @param goalNode 목적지 칸 (없으면 -1)
 * @param route 지금 칸부터 목적지까지 지날 칸 (이동 중인 다음 칸 포함, 없으면 빈 목록)
 * @param fault 장애 부위 (ERROR가 아니면 null)
 */
public record RobotView(
        int index,
        RobotStatus status,
        String task,
        boolean parked,
        boolean loaded,
        int goalNode,
        List<Integer> route,
        FaultComponent fault) {

    public RobotView {
        route = List.copyOf(route);
    }
}
