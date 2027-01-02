package com.robofleet.api.realtime;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.api.command.CommandRelay;
import com.robofleet.api.sim.SimEventListener;
import com.robofleet.api.sim.SimProperties;
import com.robofleet.api.sim.SimulationRunner;
import com.robofleet.sim.engine.AlarmEvent;
import com.robofleet.sim.engine.AlarmType;
import com.robofleet.sim.engine.Scenario;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.TextMessage;

/** 장애 시나리오가 틱 스레드를 거쳐 들어가는지 (설계서 9-2 "외부 명령은 큐로 넘겨 틱 스레드가 처리") */
class ScenarioInjectionTest {

    private final MutableClock clock = new MutableClock(1_000_000);
    private final SimpleMeterRegistry meters = new SimpleMeterRegistry();
    private final SessionRegistry sessions =
            new SessionRegistry(
                    new WsProperties(
                            20,
                            Duration.ofMinutes(30),
                            Duration.ofSeconds(15),
                            Duration.ofSeconds(1),
                            32,
                            List.of("http://localhost:[*]")),
                    clock,
                    meters);
    private final List<AlarmEvent> events = new ArrayList<>();

    private SimulationRunner runner(boolean stressMode) {
        return new SimulationRunner(
                new SimProperties(1, 1000, 100, true, stressMode, true),
                sessions,
                new TelemetryBroadcaster(sessions),
                List.of(
                        new SimEventListener() {
                            @Override
                            public void onAlarmEvents(List<AlarmEvent> batch) {
                                events.addAll(batch);
                            }
                        }),
                new CommandRelay(),
                clock,
                meters,
                false);
    }

    @Test
    void 접속자가_없어_틱을_건너뛸_때도_다음_틱_앞에서_넣고_결과를_돌려준다() throws Exception {
        SimulationRunner runner = runner(false);
        CompletableFuture<List<Integer>> result = runner.inject(Scenario.ROBOT_FAULT);
        assertThat(result.isDone()).isFalse(); // 요청 스레드는 시뮬레이터를 직접 바꾸지 않음
        assertThat(runner.tickOnce()).isFalse(); // 접속자 0명 → 틱은 건너뜀
        assertThat(result.get()).hasSize(1);

        // 접속자가 붙으면 첫 틱에서 알람이 나감
        FakeSession session = new FakeSession("s");
        sessions.open(session, new TextMessage("hello"));
        assertThat(runner.tickOnce()).isTrue();
        assertThat(events.stream().anyMatch(e -> e.alarm().type() == AlarmType.ROBOT_FAULT))
                .isTrue();
    }

    @Test
    void 부하_측정_모드에서는_바로_거절한다() throws Exception {
        CompletableFuture<List<Integer>> result = runner(true).inject(Scenario.DEADLOCK);
        assertThat(result.isCompletedExceptionally()).isTrue();
        try {
            result.get();
        } catch (ExecutionException e) {
            assertThat(e.getCause()).isInstanceOf(IllegalStateException.class);
        }
    }
}
