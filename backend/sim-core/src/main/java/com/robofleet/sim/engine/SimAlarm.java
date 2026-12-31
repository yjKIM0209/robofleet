package com.robofleet.sim.engine;

import java.util.List;
import java.util.Map;

/**
 * 시뮬레이터가 감지한 알람 하나.
 *
 * @param key 같은 알람을 알아보는 이름 (예: {@code LOW_BATTERY:12}, {@code DEADLOCK:3-17}). 서버는 이 키로 DB 행을 찾습니다
 * @param robot 대표 로봇 번호 (0부터, 텔레메트리 robotIndex)
 * @param related 관련 로봇 번호 — 데드락 · 충돌 위험이면 2대 이상, 첫 번째가 {@code robot}
 * @param detail 유형별 부가 정보 (battery · waitSeconds · distanceM · rule · nodeId). API {@code
 *     AlarmDetail}과 같은 키
 */
public record SimAlarm(
        String key,
        AlarmType type,
        AlarmSeverity severity,
        int robot,
        List<Integer> related,
        Map<String, Object> detail) {

    public SimAlarm {
        related = List.copyOf(related);
        detail = Map.copyOf(detail);
    }
}
