package com.robofleet.sim.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.sim.map.WarehouseMap;
import com.robofleet.sim.map.WarehouseMapGenerator;
import com.robofleet.sim.protocol.RobotTelemetry;
import com.robofleet.sim.protocol.TelemetryFormat;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/** 원격 명령 (설계서 6-4) · 수동 데드락 해소 (9-3) */
class CommandTest {

    private static final WarehouseMap MAP = WarehouseMapGenerator.generate();

    private static Simulator warmed(long seed) {
        Simulator sim = new Simulator(MAP, new SimConfig(1000, 100), seed);
        for (int k = 0; k < 100; k++) {
            sim.tick();
        }
        sim.drainAlarmEvents();
        return sim;
    }

    private static void run(Simulator sim, int ticks) {
        for (int k = 0; k < ticks; k++) {
            sim.tick();
        }
    }

    /** 짐 없이 미션(피킹)하러 움직이는 로봇 하나 */
    private static int movingEmpty(Simulator sim) {
        for (int i = 0; i < sim.robotCount(); i++) {
            RobotView v = sim.view(i);
            if (v.status() == RobotStatus.MOVING && "PICK".equals(v.task()) && !v.loaded()) {
                return i;
            }
        }
        throw new AssertionError("피킹하러 가는 로봇이 없습니다");
    }

    private static RobotTelemetry at(Simulator sim, int robot) {
        return sim.telemetry().get(robot);
    }

    @Test
    void 일시정지하면_그_자리에_멈추고_재개하면_하던_일로_돌아간다() {
        Simulator sim = warmed(1);
        int robot = movingEmpty(sim);
        assertThat(sim.execute(robot, RobotCommand.PAUSE)).isEqualTo(Optional.empty());
        RobotTelemetry paused = at(sim, robot);
        run(sim, 50);
        RobotTelemetry later = at(sim, robot);
        assertThat(later.status()).isEqualTo(RobotStatus.PAUSED.code);
        assertThat(later.x()).isEqualTo(paused.x());
        assertThat(later.y()).isEqualTo(paused.y());
        assertThat(sim.rejectReason(robot, RobotCommand.PAUSE).isPresent()).isTrue();

        assertThat(sim.execute(robot, RobotCommand.RESUME)).isEqualTo(Optional.empty());
        assertThat(sim.view(robot).task()).isEqualTo("PICK");
        run(sim, 30);
        RobotTelemetry moved = at(sim, robot);
        assertThat(moved.x() != later.x() || moved.y() != later.y()).isTrue();
        assertThat(sim.rejectReason(robot, RobotCommand.RESUME).orElseThrow())
                .isEqualTo("일시정지 상태가 아닙니다");
        assertThat(sim.violationTotal()).isEqualTo(0L);
    }

    @Test
    void 복귀하면_미션을_그만두고_가까운_선반_아래에_주차한다() {
        Simulator sim = warmed(1);
        int robot = movingEmpty(sim);
        assertThat(sim.execute(robot, RobotCommand.RETURN_HOME)).isEqualTo(Optional.empty());
        RobotView going = sim.view(robot);
        assertThat(going.task()).isEqualTo("PARK");
        assertThat(going.route().isEmpty()).isFalse();
        assertThat(going.route().get(going.route().size() - 1)).isEqualTo(going.goalNode());
        int k = 0;
        while (!sim.view(robot).parked() && k++ < 600) {
            sim.tick();
        }
        RobotView parked = sim.view(robot);
        assertThat(parked.parked()).isTrue();
        assertThat(parked.status()).isEqualTo(RobotStatus.IDLE);
        RobotTelemetry spot = at(sim, robot);
        int cell = (int) Math.floor(spot.y()) * MAP.width() + (int) Math.floor(spot.x());
        assertThat(MAP.node(cell).parkable()).isTrue(); // 통과 전용 열이 아닌 선반 칸
        assertThat(sim.violationTotal()).isEqualTo(0L);
    }

    @Test
    void 짐을_실은_로봇은_복귀를_거부하고_장애가_아니면_리셋을_거부한다() {
        Simulator sim = warmed(1);
        int loaded = -1;
        for (int i = 0; i < sim.robotCount() && loaded < 0; i++) {
            if (sim.view(i).loaded()) {
                loaded = i;
            }
        }
        assertThat(sim.rejectReason(loaded, RobotCommand.RETURN_HOME).orElseThrow())
                .isEqualTo("짐을 실은 로봇은 선반 아래로 갈 수 없습니다. 하역한 뒤 다시 시도하세요");
        assertThat(sim.rejectReason(loaded, RobotCommand.RESET).orElseThrow())
                .isEqualTo("장애 상태가 아닙니다");
        assertThat(sim.rejectReason(-1, RobotCommand.PAUSE).orElseThrow()).isEqualTo("없는 로봇입니다");
    }

    @Test
    void 리셋하면_장애가_풀려_하던_일로_돌아가고_장애_알람이_해소된다() {
        Simulator sim = warmed(2);
        int robot = sim.inject(Scenario.ROBOT_FAULT).get(0);
        run(sim, 10);
        assertThat(sim.view(robot).fault()).isNotNull();
        assertThat(sim.rejectReason(robot, RobotCommand.PAUSE).orElseThrow())
                .isEqualTo("장애 상태입니다. 리셋을 먼저 하세요");
        sim.drainAlarmEvents();

        assertThat(sim.execute(robot, RobotCommand.RESET)).isEqualTo(Optional.empty());
        sim.tick();
        assertThat(sim.view(robot).fault()).isNull();
        assertThat(sim.view(robot).status()).isEqualTo(RobotStatus.MOVING);
        boolean cleared =
                sim.drainAlarmEvents().stream()
                        .anyMatch(
                                e ->
                                        e.kind() == AlarmEvent.Kind.CLEARED
                                                && e.alarm().type() == AlarmType.ROBOT_FAULT
                                                && e.alarm().robot() == robot);
        assertThat(cleared).isTrue();
    }

    @Test
    void 처리_중인_명령은_텔레메트리_flags_bit2로_보인다() {
        Simulator sim = warmed(1);
        sim.markCommand(7, true);
        assertThat(at(sim, 7).flags() & TelemetryFormat.FLAG_COMMAND)
                .isEqualTo(TelemetryFormat.FLAG_COMMAND);
        sim.markCommand(7, false);
        assertThat(at(sim, 7).flags() & TelemetryFormat.FLAG_COMMAND).isEqualTo(0);
    }

    @Test
    void 수동_해소_모드에서는_데드락이_남아_있다가_한_대를_복귀시키면_풀린다() {
        Simulator sim = warmed(1);
        sim.setAutoResolveDeadlock(false);
        List<Integer> pair = sim.inject(Scenario.DEADLOCK);
        run(sim, 300); // 자동 모드라면 6초 안에 풀렸을 시간의 5배
        assertThat(hasDeadlock(sim, pair)).isTrue();

        assertThat(sim.execute(pair.get(0), RobotCommand.RETURN_HOME)).isEqualTo(Optional.empty());
        int k = 0;
        while (hasDeadlock(sim, pair) && k++ < 100) {
            sim.tick();
        }
        assertThat(hasDeadlock(sim, pair)).isFalse();
        assertThat(k).isLessThanOrEqualTo(20); // 다음 데드락 검사(1초 간격)에서 해소
        assertThat(sim.violationTotal()).isEqualTo(0L);
    }

    @Test
    void 수동_해소_모드도_3초_전의_일시_정체는_스스로_풀어_맵이_굳지_않는다() {
        Simulator auto = new Simulator(MAP, new SimConfig(1000, 150), 1);
        Simulator manual = new Simulator(MAP, new SimConfig(1000, 150), 1);
        manual.setAutoResolveDeadlock(false);
        run(auto, 3_000);
        run(manual, 3_000);
        assertThat(manual.completedMissions())
                .isGreaterThanOrEqualTo(auto.completedMissions() * 9 / 10);
        long open =
                manual.activeAlarms().stream().filter(a -> a.type() == AlarmType.DEADLOCK).count();
        assertThat(open).isLessThanOrEqualTo(1L);
    }

    private static boolean hasDeadlock(Simulator sim, List<Integer> pair) {
        return sim.activeAlarms().stream()
                .anyMatch(a -> a.type() == AlarmType.DEADLOCK && a.related().containsAll(pair));
    }
}
