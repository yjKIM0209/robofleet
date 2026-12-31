package com.robofleet.sim.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.sim.map.WarehouseMap;
import com.robofleet.sim.map.WarehouseMapGenerator;
import com.robofleet.sim.protocol.RobotTelemetry;
import com.robofleet.sim.protocol.TelemetryEncoder;
import java.nio.ByteBuffer;
import java.util.List;
import org.junit.jupiter.api.Test;

class StressSimulatorTest {

    private static final WarehouseMap MAP = WarehouseMapGenerator.generate();

    private static byte[] frame(StressSimulator sim) {
        ByteBuffer buf = TelemetryEncoder.encode(sim.tickCount(), 0, sim.telemetry());
        byte[] out = new byte[buf.remaining()];
        buf.get(out);
        return out;
    }

    @Test
    void 모든_로봇이_빈_채로_움직이고_틱마다_최대_0_15m씩_맵_안에서_간다() {
        StressSimulator sim = new StressSimulator(MAP, 1000, 1);
        List<RobotTelemetry> before = sim.telemetry();
        int fullSteps = 0;
        int steps = 0;
        for (int k = 0; k < 50; k++) {
            sim.tick();
            List<RobotTelemetry> after = sim.telemetry();
            for (int i = 0; i < after.size(); i++) {
                RobotTelemetry a = before.get(i);
                RobotTelemetry b = after.get(i);
                // 목적지에 닿아 되돌아가는 틱만 0.15m보다 덜 움직인 것으로 보입니다
                double moved = Math.abs(b.x() - a.x()) + Math.abs(b.y() - a.y());
                assertThat(moved <= 0.15 + 1e-4).isTrue();
                if (Math.abs(moved - 0.15) < 1e-4) {
                    fullSteps++;
                }
                steps++;
                assertThat(b.status()).isEqualTo(RobotStatus.MOVING.code);
                assertThat(b.flags()).isEqualTo(0);
                assertThat(b.x() >= 0 && b.x() <= MAP.width()).isTrue();
                assertThat(b.y() >= 0 && b.y() <= MAP.height()).isTrue();
            }
            before = after;
        }
        assertThat(fullSteps > steps * 0.99).isTrue();
    }

    @Test
    void 맵_칸보다_많은_5000대도_만들고_같은_시드면_같은_프레임() {
        StressSimulator a = new StressSimulator(MAP, StressSimulator.MAX_ROBOTS, 9);
        StressSimulator b = new StressSimulator(MAP, StressSimulator.MAX_ROBOTS, 9);
        StressSimulator c = new StressSimulator(MAP, StressSimulator.MAX_ROBOTS, 10);
        for (int k = 0; k < 30; k++) {
            a.tick();
            b.tick();
            c.tick();
        }
        assertThat(a.robotCount()).isEqualTo(5000);
        assertThat(frame(a)).isEqualTo(frame(b));
        assertThat(frame(a)).isNotEqualTo(frame(c));
    }

    @Test
    void 로봇_수가_범위를_벗어나면_거부한다() {
        boolean rejected = false;
        try {
            new StressSimulator(MAP, StressSimulator.MAX_ROBOTS + 1, 1);
        } catch (IllegalArgumentException e) {
            rejected = true;
        }
        assertThat(rejected).isTrue();
    }
}
