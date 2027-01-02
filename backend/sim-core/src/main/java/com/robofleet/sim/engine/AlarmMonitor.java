package com.robofleet.sim.engine;

import com.robofleet.sim.SimConstants;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 알람 감지 (설계서 6-3 · 9-3). 틱마다 로봇 상태를 보고 "지금 참인 알람" 목록을 만든 뒤, 이전 목록과 비교해 발생 · 변경 · 해소 이벤트를 냅니다.
 *
 * <ul>
 *   <li>매 틱: 규칙 위반 · 배터리 부족 · 장기 대기 · 로봇 장애(장애 시나리오)
 *   <li>1초마다: 데드락(대기 그래프 순환이 3초 이상 지속) · 충돌 위험(두 로봇 중심 0.8m 미만)
 *   <li>같은 알람은 키({@link SimAlarm#key()})로 알아보고, 심각도가 바뀔 때만 변경 이벤트를 냅니다.
 * </ul>
 *
 * <p>결정적입니다: 로봇 번호 순서로만 훑고, 결과를 담는 맵은 넣은 순서를 지킵니다.
 */
final class AlarmMonitor {

    /** 데드락 · 충돌 위험 검사 간격 (1초) */
    static final int CHECK_EVERY_TICKS = 10;

    /** 이만큼 순환이 이어지면 데드락 (3초) */
    static final int DEADLOCK_TICKS = 30;

    /** 이만큼 WAITING이면 장기 대기 (30초) */
    static final int LONG_WAIT_TICKS = 300;

    static final double LOW_BATTERY = 20;
    static final double VERY_LOW_BATTERY = 10;
    static final double COLLISION_DISTANCE = 0.8;

    private final Map<String, SimAlarm> active = new LinkedHashMap<>();

    /** 순환 키 → 처음 본 틱 */
    private Map<String, Long> cycleSince = new LinkedHashMap<>();

    /** 마지막 데드락 검사에서 DEADLOCK 알람(3초 넘게 이어진 순환)에 들어 있던 로봇 */
    private boolean[] deadlocked = new boolean[0];

    private final List<AlarmEvent> events = new ArrayList<>();

    void update(long tick, Robot[] robots, RuleChecker.Result check) {
        sync(tick, AlarmType.RULE_VIOLATION, ruleViolations(robots, check));
        sync(tick, AlarmType.LOW_BATTERY, lowBattery(robots));
        sync(tick, AlarmType.LONG_WAIT, longWait(robots));
        sync(tick, AlarmType.ROBOT_FAULT, robotFaults(robots));
        if (tick % CHECK_EVERY_TICKS == 0) {
            sync(tick, AlarmType.DEADLOCK, deadlocks(tick, robots));
            sync(tick, AlarmType.COLLISION_RISK, collisionRisks(robots));
        }
    }

    /** 지난 호출 이후 생긴 이벤트를 꺼냅니다. */
    List<AlarmEvent> drain() {
        List<AlarmEvent> out = List.copyOf(events);
        events.clear();
        return out;
    }

    /**
     * 이 로봇이 지금 DEADLOCK 알람(3초 넘게 이어진 순환)에 들어 있는지 (1초마다 갱신). 수동 해소 모드에서 우회 계산을 막는 데 씁니다 — 3초 전의 일시
     * 정체는 자동 모드처럼 2.5초 우회로 풀리게 두어야 맵 전체가 굳지 않습니다.
     */
    boolean inDeadlock(int robot) {
        return robot < deadlocked.length && deadlocked[robot];
    }

    /** 지금 켜져 있는 알람 (발생 순서) */
    List<SimAlarm> active() {
        return List.copyOf(active.values());
    }

    /** {@code type} 알람을 {@code current}와 맞춥니다: 없어진 것은 해소, 새로 생긴 것은 발생, 심각도가 바뀐 것은 변경. */
    private void sync(long tick, AlarmType type, Map<String, SimAlarm> current) {
        Iterator<Map.Entry<String, SimAlarm>> it = active.entrySet().iterator();
        while (it.hasNext()) {
            SimAlarm old = it.next().getValue();
            if (old.type() == type && !current.containsKey(old.key())) {
                events.add(new AlarmEvent(AlarmEvent.Kind.CLEARED, old, tick));
                it.remove();
            }
        }
        for (SimAlarm alarm : current.values()) {
            SimAlarm old = active.get(alarm.key());
            if (old == null) {
                active.put(alarm.key(), alarm);
                events.add(new AlarmEvent(AlarmEvent.Kind.RAISED, alarm, tick));
            } else if (old.severity() != alarm.severity()) {
                active.put(alarm.key(), alarm);
                events.add(new AlarmEvent(AlarmEvent.Kind.UPDATED, alarm, tick));
            }
        }
    }

    private static Map<String, SimAlarm> ruleViolations(Robot[] robots, RuleChecker.Result check) {
        Map<String, SimAlarm> out = new LinkedHashMap<>();
        for (RuleChecker.Violation v : check.samples()) {
            if (v.robot() < 0) {
                continue; // 운행 상한 초과는 로봇 하나의 알람이 아님 (규칙 검사 결과 · 지표로만)
            }
            String key = "RULE_VIOLATION:" + v.robot() + ":" + v.rule();
            out.putIfAbsent(
                    key,
                    new SimAlarm(
                            key,
                            AlarmType.RULE_VIOLATION,
                            AlarmSeverity.MAJOR,
                            v.robot(),
                            List.of(v.robot()),
                            Map.of("rule", v.rule().name(), "nodeId", v.cell())));
        }
        return out;
    }

    private static Map<String, SimAlarm> lowBattery(Robot[] robots) {
        Map<String, SimAlarm> out = new LinkedHashMap<>();
        for (Robot o : robots) {
            if (o.battery >= LOW_BATTERY || o.status == RobotStatus.CHARGING) {
                continue; // 충전을 시작하면 해소
            }
            String key = "LOW_BATTERY:" + o.index;
            AlarmSeverity severity =
                    o.battery < VERY_LOW_BATTERY ? AlarmSeverity.MAJOR : AlarmSeverity.MINOR;
            out.put(
                    key,
                    new SimAlarm(
                            key,
                            AlarmType.LOW_BATTERY,
                            severity,
                            o.index,
                            List.of(o.index),
                            Map.of("battery", (int) Math.floor(Math.max(0, o.battery)))));
        }
        return out;
    }

    private static Map<String, SimAlarm> longWait(Robot[] robots) {
        Map<String, SimAlarm> out = new LinkedHashMap<>();
        for (Robot o : robots) {
            if (o.status != RobotStatus.WAITING || o.waitTicks < LONG_WAIT_TICKS) {
                continue; // 다시 움직이면 해소
            }
            String key = "LONG_WAIT:" + o.index;
            out.put(
                    key,
                    new SimAlarm(
                            key,
                            AlarmType.LONG_WAIT,
                            AlarmSeverity.MINOR,
                            o.index,
                            List.of(o.index),
                            Map.of(
                                    "waitSeconds",
                                    o.waitTicks / SimConstants.TICK_HZ,
                                    "nodeId",
                                    o.cell)));
        }
        return out;
    }

    /** 장애 시나리오로 멈춘 로봇 (CRITICAL, 고장 부위 포함). 장애 상태를 벗어나면(RESET) 해소 */
    private static Map<String, SimAlarm> robotFaults(Robot[] robots) {
        Map<String, SimAlarm> out = new LinkedHashMap<>();
        for (Robot o : robots) {
            if (o.status != RobotStatus.ERROR || o.fault == null) {
                continue;
            }
            String key = "ROBOT_FAULT:" + o.index;
            out.put(
                    key,
                    new SimAlarm(
                            key,
                            AlarmType.ROBOT_FAULT,
                            AlarmSeverity.CRITICAL,
                            o.index,
                            List.of(o.index),
                            Map.of("component", o.fault.name(), "nodeId", o.cell)));
        }
        return out;
    }

    /**
     * 대기 그래프(A가 B 때문에 막힘 → A→B)에서 순환을 찾습니다. 로봇마다 막은 로봇이 하나뿐이라 간선이 하나씩이고, 따라가다 다시 만나면 순환입니다. 같은 순환이
     * {@link #DEADLOCK_TICKS} 넘게 이어지면 데드락입니다.
     */
    private Map<String, SimAlarm> deadlocks(long tick, Robot[] robots) {
        int n = robots.length;
        int[] waitsFor = new int[n];
        Arrays.fill(waitsFor, -1);
        for (Robot o : robots) {
            boolean stuck =
                    o.waitTicks > 0
                            && o.next < 0
                            && o.blockedBy >= 0
                            && (o.status == RobotStatus.MOVING || o.status == RobotStatus.WAITING);
            if (stuck) {
                waitsFor[o.index] = o.blockedBy;
            }
        }
        byte[] state = new byte[n]; // 0 처음, 1 지금 따라가는 중, 2 끝
        boolean[] members = new boolean[n];
        Map<String, Long> seen = new LinkedHashMap<>();
        Map<String, SimAlarm> out = new LinkedHashMap<>();
        List<Integer> path = new ArrayList<>();
        for (int start = 0; start < n; start++) {
            if (state[start] != 0 || waitsFor[start] < 0) {
                continue;
            }
            path.clear();
            int j = start;
            while (j >= 0 && state[j] == 0) {
                state[j] = 1;
                path.add(j);
                j = waitsFor[j];
            }
            if (j >= 0 && state[j] == 1) {
                List<Integer> cycle = new ArrayList<>(path.subList(path.indexOf(j), path.size()));
                cycle.sort(null);
                StringBuilder key = new StringBuilder("DEADLOCK:");
                for (int k = 0; k < cycle.size(); k++) {
                    key.append(k == 0 ? "" : "-").append(cycle.get(k));
                }
                long since = cycleSince.getOrDefault(key.toString(), tick);
                seen.put(key.toString(), since);
                if (tick - since >= DEADLOCK_TICKS) {
                    for (int member : cycle) {
                        members[member] = true;
                    }
                    int first = cycle.get(0);
                    out.put(
                            key.toString(),
                            new SimAlarm(
                                    key.toString(),
                                    AlarmType.DEADLOCK,
                                    AlarmSeverity.CRITICAL,
                                    first,
                                    cycle,
                                    Map.of(
                                            "nodeId",
                                            robots[first].cell,
                                            "waitSeconds",
                                            (int) ((tick - since) / SimConstants.TICK_HZ))));
                }
            }
            for (int p : path) {
                state[p] = 2;
            }
        }
        cycleSince = seen;
        deadlocked = members;
        return out;
    }

    /** 1m 칸 단위로 나눠 주변 9칸만 비교합니다. 노드 예약이 지켜지면 0.8m 안으로 들어올 수 없습니다. */
    private static Map<String, SimAlarm> collisionRisks(Robot[] robots) {
        Map<Long, List<Integer>> buckets = new HashMap<>();
        Map<String, SimAlarm> out = new LinkedHashMap<>();
        for (Robot a : robots) {
            long bx = (long) Math.floor(a.x);
            long by = (long) Math.floor(a.y);
            for (long dx = -1; dx <= 1; dx++) {
                for (long dy = -1; dy <= 1; dy++) {
                    List<Integer> near = buckets.get(bucket(bx + dx, by + dy));
                    if (near == null) {
                        continue;
                    }
                    for (int bi : near) {
                        Robot b = robots[bi];
                        double d = Math.hypot(a.x - b.x, a.y - b.y);
                        if (d < COLLISION_DISTANCE) {
                            String key = "COLLISION_RISK:" + b.index + "-" + a.index;
                            out.put(
                                    key,
                                    new SimAlarm(
                                            key,
                                            AlarmType.COLLISION_RISK,
                                            AlarmSeverity.MAJOR,
                                            b.index,
                                            List.of(b.index, a.index),
                                            Map.of("distanceM", Math.round(d * 100) / 100.0)));
                        }
                    }
                }
            }
            buckets.computeIfAbsent(bucket(bx, by), k -> new ArrayList<>()).add(a.index);
        }
        return out;
    }

    private static long bucket(long x, long y) {
        return (x << 32) ^ (y & 0xffffffffL);
    }
}
