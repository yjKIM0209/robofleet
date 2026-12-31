package com.robofleet.sim.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.sim.map.WarehouseMap;
import com.robofleet.sim.map.WarehouseMapGenerator;
import com.robofleet.sim.protocol.RobotTelemetry;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 장애 시나리오 (설계서 9-3, 화면설계서 M03 · P01-3) */
class ScenarioTest {

    private static final WarehouseMap MAP = WarehouseMapGenerator.generate();

    /** 기본 규모로 10초 돌린 시뮬레이터 (주차 · 운행 로봇이 섞인 상태) */
    private static Simulator warmed(long seed) {
        Simulator sim = new Simulator(MAP, new SimConfig(1000, 100), seed);
        for (int k = 0; k < 100; k++) {
            sim.tick();
        }
        sim.drainAlarmEvents();
        return sim;
    }

    /** k틱 돌리며 생긴 알람 이벤트 (틱 번호는 주입 뒤 몇 번째 틱인지) */
    private record Seen(int k, AlarmEvent event) {}

    private static List<Seen> run(Simulator sim, int ticks) {
        List<Seen> seen = new ArrayList<>();
        for (int k = 1; k <= ticks; k++) {
            sim.tick();
            for (AlarmEvent e : sim.drainAlarmEvents()) {
                seen.add(new Seen(k, e));
            }
        }
        return seen;
    }

    private static int firstTick(
            List<Seen> seen, AlarmType type, AlarmEvent.Kind kind, List<Integer> robots) {
        for (Seen s : seen) {
            SimAlarm a = s.event().alarm();
            if (a.type() == type && s.event().kind() == kind && a.related().containsAll(robots)) {
                return s.k();
            }
        }
        return -1;
    }

    @Test
    void 데드락은_통과_전용_열에_마주_세운_두_대로_3초_뒤_알람이_뜨고_3초_더_보인_뒤_풀린다() {
        for (long seed : new long[] {1, 2, 3}) {
            Simulator sim = warmed(seed);
            List<Integer> robots = sim.inject(Scenario.DEADLOCK);
            assertThat(robots).hasSize(2);
            RobotTelemetry a = sim.telemetry().get(robots.get(0));
            RobotTelemetry b = sim.telemetry().get(robots.get(1));
            assertThat(a.x()).isEqualTo(b.x());
            assertThat(MAP.passThroughColumns().contains((int) Math.floor(a.x()))).isTrue();
            assertThat(b.y() - a.y()).isEqualTo(1f); // a가 위, b가 아래 — 서로의 칸을 기다림

            List<Seen> seen = run(sim, 200);
            int raised = firstTick(seen, AlarmType.DEADLOCK, AlarmEvent.Kind.RAISED, robots);
            int cleared = firstTick(seen, AlarmType.DEADLOCK, AlarmEvent.Kind.CLEARED, robots);
            assertThat(raised).isGreaterThanOrEqualTo(30);
            assertThat(raised).isLessThanOrEqualTo(41);
            assertThat(cleared).isGreaterThanOrEqualTo(Simulator.SCENARIO_HOLD_TICKS);
            assertThat(cleared).isLessThanOrEqualTo(150);
            assertThat(sim.violationTotal()).isEqualTo(0L);
        }
    }

    @Test
    void 배터리_급감은_운행_로봇_3대를_20퍼센트_아래로_떨어뜨리고_한_대는_MAJOR까지_간_뒤_충전을_시작하면_풀린다() {
        Simulator sim = warmed(1);
        List<Integer> robots = sim.inject(Scenario.BATTERY_DRAIN);
        assertThat(robots).hasSize(3);
        List<Seen> seen = run(sim, 3_000);
        for (int robot : robots) {
            assertThat(
                            firstTick(
                                    seen,
                                    AlarmType.LOW_BATTERY,
                                    AlarmEvent.Kind.RAISED,
                                    List.of(robot)))
                    .isGreaterThan(0);
            // 충전을 시작하면 해소 (충전소까지 가는 시간 포함)
            assertThat(
                            firstTick(
                                    seen,
                                    AlarmType.LOW_BATTERY,
                                    AlarmEvent.Kind.CLEARED,
                                    List.of(robot)))
                    .isGreaterThan(0);
        }
        int major = robots.get(2);
        boolean wentMajor = false;
        for (Seen s : seen) {
            SimAlarm alarm = s.event().alarm();
            if (alarm.robot() == major
                    && alarm.type() == AlarmType.LOW_BATTERY
                    && s.event().kind() == AlarmEvent.Kind.UPDATED
                    && alarm.severity() == AlarmSeverity.MAJOR) {
                wentMajor = true;
            }
        }
        assertThat(wentMajor).isTrue();
        assertThat(sim.violationTotal()).isEqualTo(0L);
    }

    @Test
    void 로봇_장애는_운행_로봇_한_대를_그_자리에_멈추고_고장_부위와_함께_CRITICAL로_남는다() {
        Simulator sim = warmed(2);
        List<Integer> robots = sim.inject(Scenario.ROBOT_FAULT);
        assertThat(robots).hasSize(1);
        int robot = robots.get(0);
        RobotTelemetry before = sim.telemetry().get(robot);
        List<Seen> seen = run(sim, 300);
        RobotTelemetry after = sim.telemetry().get(robot);
        assertThat(after.status()).isEqualTo(RobotStatus.ERROR.code);
        assertThat(after.x()).isEqualTo(before.x());
        assertThat(after.y()).isEqualTo(before.y());
        assertThat(firstTick(seen, AlarmType.ROBOT_FAULT, AlarmEvent.Kind.RAISED, robots))
                .isEqualTo(1);
        assertThat(firstTick(seen, AlarmType.ROBOT_FAULT, AlarmEvent.Kind.CLEARED, robots))
                .isEqualTo(-1);
        SimAlarm fault =
                sim.activeAlarms().stream()
                        .filter(a -> a.type() == AlarmType.ROBOT_FAULT)
                        .findFirst()
                        .orElseThrow();
        assertThat(fault.severity()).isEqualTo(AlarmSeverity.CRITICAL);
        assertThat(FaultComponent.valueOf((String) fault.detail().get("component"))).isNotNull();
        assertThat(sim.violationTotal()).isEqualTo(0L);
    }

    @Test
    void API_경로_이름으로_시나리오를_찾는다() {
        assertThat(Scenario.of("deadlock").orElseThrow()).isEqualTo(Scenario.DEADLOCK);
        assertThat(Scenario.of("battery-drain").orElseThrow()).isEqualTo(Scenario.BATTERY_DRAIN);
        assertThat(Scenario.of("robot-fault").orElseThrow()).isEqualTo(Scenario.ROBOT_FAULT);
        assertThat(Scenario.of("BATTERY_DRAIN").isPresent()).isFalse();
    }
}
