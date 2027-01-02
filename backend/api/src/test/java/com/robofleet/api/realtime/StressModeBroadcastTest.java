package com.robofleet.api.realtime;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.api.command.CommandRelay;
import com.robofleet.api.sim.SimProperties;
import com.robofleet.api.sim.SimulationRunner;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.TextMessage;

/** 부하 측정 모드(설계서 9-2): 틱 루프가 규칙을 끈 모델로 전부 이동하는 스냅샷을 방송합니다. */
class StressModeBroadcastTest {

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

    private SimulationRunner runner(int robots, boolean stressMode, boolean publicDemo) {
        return new SimulationRunner(
                new SimProperties(1, robots, 100, true, stressMode, true),
                sessions,
                new TelemetryBroadcaster(sessions),
                List.of(),
                new CommandRelay(),
                clock,
                meters,
                publicDemo);
    }

    @Test
    void 켜면_모든_로봇이_빈_채로_이동_중인_스냅샷을_보낸다() throws Exception {
        SimulationRunner runner = runner(2000, true, false);
        assertThat(runner.stressMode()).isTrue();
        assertThat(runner.state().stressMode()).isTrue();

        FakeSession session = new FakeSession("s");
        sessions.open(session, new TextMessage("hello"));
        session.next();
        assertThat(runner.tickOnce()).isTrue();

        ByteBuffer frame =
                ((BinaryMessage) session.next()).getPayload().order(ByteOrder.LITTLE_ENDIAN);
        int count = frame.getShort(16) & 0xFFFF;
        assertThat(count).isEqualTo(2000);
        for (int i = 0; i < count; i++) {
            int base = 20 + i * 16;
            assertThat(frame.get(base + 14)).isEqualTo((byte) 0); // flags: 빈 로봇
            assertThat(frame.get(base + 13)).isEqualTo((byte) 1); // status: MOVING
        }
    }

    @Test
    void 공개_데모_서버에서는_켜도_운영_시나리오로_돈다() {
        SimulationRunner runner = runner(1000, true, true);
        assertThat(runner.stressMode()).isFalse();
        assertThat(runner.state().stressMode()).isFalse();
        assertThat(runner.state().publicDemo()).isTrue();
    }
}
