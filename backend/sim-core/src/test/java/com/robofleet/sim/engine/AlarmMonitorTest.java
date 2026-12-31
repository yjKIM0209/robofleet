package com.robofleet.sim.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.sim.map.WarehouseMap;
import com.robofleet.sim.map.WarehouseMapGenerator;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AlarmMonitorTest {

    private static final RuleChecker.Result OK = new RuleChecker.Result(0, 0, List.of());

    private final AlarmMonitor monitor = new AlarmMonitor();

    /** 칸 i(x = i + 0.5)에 서 있는 로봇 n대, 배터리 80 */
    private static Robot[] robots(int n) {
        Robot[] out = new Robot[n];
        for (int i = 0; i < n; i++) {
            out[i] = new Robot(i);
            out[i].cell = i * 3;
            out[i].x = i * 3 + 0.5;
            out[i].y = 0.5;
            out[i].battery = 80;
            out[i].status = RobotStatus.MOVING;
        }
        return out;
    }

    private static void waitFor(Robot o, int holder) {
        o.status = RobotStatus.WAITING;
        o.waitTicks = 15;
        o.blockedBy = holder;
    }

    private List<AlarmEvent> step(long tick, Robot[] robots) {
        monitor.update(tick, robots, OK);
        return monitor.drain();
    }

    @Test
    void 서로_막은_순환이_3초_이어지면_데드락이고_풀리면_해소된다() {
        Robot[] r = robots(5);
        waitFor(r[1], 3);
        waitFor(r[3], 1);
        waitFor(r[4], 1); // 순환에 막힌 로봇 — 순환에는 들지 않음
        assertThat(step(10, r)).hasSize(0);
        assertThat(step(20, r)).hasSize(0);
        assertThat(step(30, r)).hasSize(0);
        List<AlarmEvent> raised = step(40, r);
        assertThat(raised).hasSize(1);
        SimAlarm alarm = raised.get(0).alarm();
        assertThat(raised.get(0).kind()).isEqualTo(AlarmEvent.Kind.RAISED);
        assertThat(alarm.key()).isEqualTo("DEADLOCK:1-3");
        assertThat(alarm.severity()).isEqualTo(AlarmSeverity.CRITICAL);
        assertThat(alarm.robot()).isEqualTo(1);
        assertThat(alarm.related()).isEqualTo(List.of(1, 3));
        assertThat(alarm.detail()).isEqualTo(Map.of("nodeId", 3, "waitSeconds", 3));

        r[3].status = RobotStatus.MOVING; // 우회해서 움직임
        r[3].waitTicks = 0;
        List<AlarmEvent> cleared = step(50, r);
        assertThat(cleared).hasSize(1);
        assertThat(cleared.get(0).kind()).isEqualTo(AlarmEvent.Kind.CLEARED);
        assertThat(monitor.active()).hasSize(0);
    }

    @Test
    void 순환이_아닌_줄서기는_데드락이_아니고_세_대_순환도_찾는다() {
        Robot[] r = robots(6);
        waitFor(r[0], 1);
        waitFor(r[1], 2); // 0 → 1 → 2 (2는 움직이는 중): 줄서기
        waitFor(r[3], 4);
        waitFor(r[4], 5);
        waitFor(r[5], 3); // 3 → 4 → 5 → 3: 순환
        for (long t = 10; t <= 30; t += 10) {
            assertThat(step(t, r)).hasSize(0);
        }
        List<AlarmEvent> raised = step(40, r);
        assertThat(raised).hasSize(1);
        assertThat(raised.get(0).alarm().related()).isEqualTo(List.of(3, 4, 5));
    }

    @Test
    void 배터리_20_미만은_MINOR_10_미만은_MAJOR로_바뀌고_충전을_시작하면_해소된다() {
        Robot[] r = robots(2);
        r[0].battery = 15.5;
        List<AlarmEvent> raised = step(1, r);
        assertThat(raised).hasSize(1);
        assertThat(raised.get(0).alarm().severity()).isEqualTo(AlarmSeverity.MINOR);
        assertThat(raised.get(0).alarm().detail()).isEqualTo(Map.of("battery", 15));
        r[0].battery = 14;
        assertThat(step(2, r)).hasSize(0); // 값만 바뀌면 이벤트 없음
        r[0].battery = 9;
        List<AlarmEvent> updated = step(3, r);
        assertThat(updated.get(0).kind()).isEqualTo(AlarmEvent.Kind.UPDATED);
        assertThat(updated.get(0).alarm().severity()).isEqualTo(AlarmSeverity.MAJOR);
        r[0].status = RobotStatus.CHARGING;
        assertThat(step(4, r).get(0).kind()).isEqualTo(AlarmEvent.Kind.CLEARED);
    }

    @Test
    void WAITING_30초는_장기_대기이고_다시_움직이면_해소된다() {
        Robot[] r = robots(1);
        r[0].status = RobotStatus.WAITING;
        r[0].waitTicks = 299;
        assertThat(step(1, r)).hasSize(0);
        r[0].waitTicks = 300;
        List<AlarmEvent> raised = step(2, r);
        assertThat(raised.get(0).alarm().type()).isEqualTo(AlarmType.LONG_WAIT);
        assertThat(raised.get(0).alarm().detail())
                .isEqualTo(Map.of("waitSeconds", 30, "nodeId", 0));
        r[0].status = RobotStatus.MOVING;
        assertThat(step(3, r).get(0).kind()).isEqualTo(AlarmEvent.Kind.CLEARED);
    }

    @Test
    void 중심_거리_0_8m_미만은_충돌_위험이고_멀어지면_해소된다() {
        Robot[] r = robots(3);
        r[2].x = r[1].x + 0.5;
        List<AlarmEvent> raised = step(10, r);
        assertThat(raised).hasSize(1);
        assertThat(raised.get(0).alarm().related()).isEqualTo(List.of(1, 2));
        assertThat(raised.get(0).alarm().detail()).isEqualTo(Map.of("distanceM", 0.5));
        r[2].x = r[1].x + 1.0;
        assertThat(step(20, r).get(0).kind()).isEqualTo(AlarmEvent.Kind.CLEARED);
    }

    @Test
    void 규칙_위반은_로봇별로_알람이고_운행_상한_초과는_알람이_아니다() {
        Robot[] r = robots(3);
        RuleChecker.Result bad =
                new RuleChecker.Result(
                        5,
                        2,
                        List.of(
                                new RuleChecker.Violation(RuleChecker.Rule.LOADED_ON_RACK, 2, 77),
                                new RuleChecker.Violation(RuleChecker.Rule.OVER_CAPACITY, -1, -1)));
        monitor.update(5, r, bad);
        List<AlarmEvent> raised = monitor.drain();
        assertThat(raised).hasSize(1);
        assertThat(raised.get(0).alarm().key()).isEqualTo("RULE_VIOLATION:2:LOADED_ON_RACK");
        assertThat(raised.get(0).alarm().detail())
                .isEqualTo(Map.of("rule", "LOADED_ON_RACK", "nodeId", 77));
        monitor.update(6, r, OK);
        assertThat(monitor.drain().get(0).kind()).isEqualTo(AlarmEvent.Kind.CLEARED);
    }

    @Test
    void 정상_운영_10분은_규칙_위반_충돌_위험_없이_같은_시드면_같은_알람() {
        WarehouseMap map = WarehouseMapGenerator.generate();
        Simulator a = new Simulator(map, SimConfig.DEFAULT, 1);
        Simulator b = new Simulator(map, SimConfig.DEFAULT, 1);
        List<AlarmEvent> eventsA = new java.util.ArrayList<>();
        List<AlarmEvent> eventsB = new java.util.ArrayList<>();
        for (int k = 0; k < 6_000; k++) {
            a.tick();
            b.tick();
            eventsA.addAll(a.drainAlarmEvents());
            eventsB.addAll(b.drainAlarmEvents());
        }
        assertThat(eventsA).isEqualTo(eventsB);
        for (AlarmEvent e : eventsA) {
            assertThat(e.alarm().type() != AlarmType.RULE_VIOLATION).isTrue();
            assertThat(e.alarm().type() != AlarmType.COLLISION_RISK).isTrue();
        }
        // 자연 발생 데드락은 드물게만 (실측: 10분에 0 ~ 2건, 우회로 풀림)
        long deadlocks =
                eventsA.stream()
                        .filter(e -> e.kind() == AlarmEvent.Kind.RAISED)
                        .filter(e -> e.alarm().type() == AlarmType.DEADLOCK)
                        .count();
        assertThat(deadlocks <= 5).isTrue();
    }
}
