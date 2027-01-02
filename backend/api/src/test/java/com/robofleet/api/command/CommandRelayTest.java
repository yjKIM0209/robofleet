package com.robofleet.api.command;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.sim.engine.RobotCommand;
import com.robofleet.sim.engine.RobotStatus;
import com.robofleet.sim.engine.RobotView;
import com.robofleet.sim.engine.Scenario;
import com.robofleet.sim.engine.SimConfig;
import com.robofleet.sim.engine.Simulator;
import com.robofleet.sim.map.WarehouseMapGenerator;
import com.robofleet.sim.protocol.TelemetryFormat;
import java.time.Instant;
import java.util.List;
import java.util.SplittableRandom;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** 명령 중계 상태 전이 (설계서 6-4) */
class CommandRelayTest {

    private static final Instant NOW = Instant.parse("2027-01-15T00:00:00Z");

    private final Simulator sim =
            new Simulator(WarehouseMapGenerator.generate(), new SimConfig(1000, 100), 1);

    private static CommandRelay relay(double failureRate, int ackSteps) {
        return new CommandRelay(new SplittableRandom(7), failureRate, ackSteps, ackSteps);
    }

    private int moving() {
        for (int i = 0; i < sim.robotCount(); i++) {
            RobotView v = sim.view(i);
            if (v.status() == RobotStatus.MOVING && !v.loaded()) {
                return i;
            }
        }
        throw new AssertionError("움직이는 빈 로봇이 없습니다");
    }

    private static List<CommandStatus> statuses(List<CommandEvent> events) {
        return events.stream().map(CommandEvent::status).toList();
    }

    private boolean flagged(int robot) {
        return (sim.telemetry().get(robot).flags() & TelemetryFormat.FLAG_COMMAND) != 0;
    }

    @Test
    void 보내고_수신_확인_뒤_실행해_완료한다() {
        CommandRelay relay = relay(0, 2);
        int robot = moving();
        UUID id = UUID.randomUUID();
        relay.submit(id, robot, RobotCommand.PAUSE);
        assertThat(statuses(relay.step(sim, NOW))).isEqualTo(List.of(CommandStatus.SENT));
        assertThat(flagged(robot)).isTrue();
        assertThat(relay.step(sim, NOW)).isEmpty(); // 응답 지연 200ms
        assertThat(statuses(relay.step(sim, NOW))).isEqualTo(List.of(CommandStatus.ACKED));
        List<CommandEvent> done = relay.step(sim, NOW);
        assertThat(statuses(done)).isEqualTo(List.of(CommandStatus.DONE));
        assertThat(done.get(0).id()).isEqualTo(id);
        assertThat(sim.view(robot).status()).isEqualTo(RobotStatus.PAUSED);
        assertThat(flagged(robot)).isFalse();
    }

    @Test
    void 지금_상태로_할_수_없으면_바로_거부한다() {
        CommandRelay relay = relay(0, 1);
        relay.submit(UUID.randomUUID(), moving(), RobotCommand.RESUME);
        List<CommandEvent> events = relay.step(sim, NOW);
        assertThat(statuses(events)).isEqualTo(List.of(CommandStatus.REJECTED));
        assertThat(events.get(0).reason()).isEqualTo("일시정지 상태가 아닙니다");

        relay.submit(UUID.randomUUID(), 3, RobotCommand.PAUSE);
        List<CommandEvent> stress = relay.step(null, NOW);
        assertThat(stress.get(0).reason()).isEqualTo(CommandRelay.STRESS_REFUSAL);
    }

    @Test
    void 통신_오류면_실패하고_수신_확인이_5초_안에_없으면_시간_초과다() {
        CommandRelay broken = relay(1.0, 1);
        int robot = moving();
        broken.submit(UUID.randomUUID(), robot, RobotCommand.PAUSE);
        broken.step(sim, NOW);
        List<CommandEvent> failed = broken.step(sim, NOW);
        assertThat(statuses(failed)).isEqualTo(List.of(CommandStatus.FAILED));
        assertThat(failed.get(0).reason()).isEqualTo(CommandRelay.LINK_FAILURE);
        assertThat(sim.view(robot).status()).isEqualTo(RobotStatus.MOVING); // 실행 안 됨

        CommandRelay silent = relay(0, 80);
        silent.submit(UUID.randomUUID(), robot, RobotCommand.PAUSE);
        silent.step(sim, NOW);
        List<CommandEvent> last = List.of();
        for (int k = 0; k < CommandRelay.TIMEOUT_STEPS; k++) {
            last = silent.step(sim, NOW);
        }
        assertThat(statuses(last)).isEqualTo(List.of(CommandStatus.TIMEOUT));
        assertThat(flagged(robot)).isFalse();
    }

    @Test
    void 보낸_뒤_상태가_바뀌어_할_수_없게_되면_실행_단계에서_실패한다() {
        CommandRelay relay = relay(0, 1);
        int robot = sim.inject(Scenario.ROBOT_FAULT).get(0);
        relay.submit(UUID.randomUUID(), robot, RobotCommand.RESET);
        relay.step(sim, NOW); // SENT
        sim.execute(robot, RobotCommand.RESET); // 그 사이 누군가 먼저 복구
        relay.step(sim, NOW); // ACKED
        List<CommandEvent> events = relay.step(sim, NOW);
        assertThat(statuses(events)).isEqualTo(List.of(CommandStatus.FAILED));
        assertThat(events.get(0).reason()).isEqualTo("장애 상태가 아닙니다");
    }
}
