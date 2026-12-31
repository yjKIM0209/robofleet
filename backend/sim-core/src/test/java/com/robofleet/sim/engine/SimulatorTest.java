package com.robofleet.sim.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.sim.map.WarehouseMap;
import com.robofleet.sim.map.WarehouseMapGenerator;
import com.robofleet.sim.protocol.RobotTelemetry;
import com.robofleet.sim.protocol.TelemetryEncoder;
import com.robofleet.sim.protocol.TelemetryFormat;
import java.nio.ByteBuffer;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class SimulatorTest {

    private static final WarehouseMap MAP = WarehouseMapGenerator.generate();

    /** 10분 = 6,000틱 (설계서 6-7 속성 테스트) */
    private static final int TEN_MINUTES = 6_000;

    private static byte[] frame(Simulator sim) {
        ByteBuffer buf = TelemetryEncoder.encode(sim.tickCount(), 0, sim.telemetry());
        byte[] out = new byte[buf.remaining()];
        buf.get(out);
        return out;
    }

    @Test
    void 시작_배치는_상한을_지키고_규칙_위반이_없다() {
        Simulator sim = new Simulator(MAP, SimConfig.DEFAULT, 7);
        assertThat(sim.robotCount()).isEqualTo(1000);
        assertThat(sim.running()).isLessThanOrEqualTo(100);
        assertThat(sim.running()).isGreaterThan(80);
        assertThat(sim.lastRuleCheck().ok()).isTrue();
        List<RobotTelemetry> t = sim.telemetry();
        long charging = t.stream().filter(r -> r.status() == RobotStatus.CHARGING.code).count();
        assertThat(charging).isEqualTo(16L);
        assertThat(sim.parkedCount()).isGreaterThan(850);
    }

    @Test
    void 같은_시드면_같은_프레임_다른_시드면_다른_프레임() {
        Simulator a = new Simulator(MAP, SimConfig.DEFAULT, 42);
        Simulator b = new Simulator(MAP, SimConfig.DEFAULT, 42);
        Simulator c = new Simulator(MAP, SimConfig.DEFAULT, 43);
        for (int k = 0; k < 300; k++) {
            a.tick();
            b.tick();
            c.tick();
        }
        assertThat(frame(a)).isEqualTo(frame(b));
        assertThat(frame(a)).isNotEqualTo(frame(c));
    }

    @Test
    void 무작위_시드_10분_동안_규칙_위반_0건_상한_준수_미션_진행() {
        for (long seed : new long[] {1, 2, 3}) {
            Simulator sim = new Simulator(MAP, SimConfig.DEFAULT, seed);
            int maxRunning = 0;
            long start = System.nanoTime();
            for (int k = 0; k < TEN_MINUTES; k++) {
                sim.tick();
                maxRunning = Math.max(maxRunning, sim.running());
                if (!sim.lastRuleCheck().ok()) {
                    throw new AssertionError(
                            "시드 " + seed + " 틱 " + sim.tickCount() + " 위반: " + sim.lastRuleCheck());
                }
            }
            double msPerTick = (System.nanoTime() - start) / 1e6 / TEN_MINUTES;
            System.out.printf(
                    "seed=%d completed=%d (%.1f/min) maxRunning=%d parked=%d %.2fms/tick%n",
                    seed,
                    sim.completedMissions(),
                    sim.completedMissions() / 10.0,
                    maxRunning,
                    sim.parkedCount(),
                    msPerTick);
            assertThat(sim.violationTotal()).isEqualTo(0L);
            assertThat(maxRunning).isLessThanOrEqualTo(100);
            assertThat(sim.completedMissions()).isGreaterThan(100L);
            // 틱 예산 10ms (설계서 9-2). CI 머신 편차를 감안해 2배까지 허용
            assertThat(msPerTick).isLessThan(20.0);
        }
    }

    @Test
    void 작은_규모도_규칙을_지킨다() {
        Simulator sim = new Simulator(MAP, new SimConfig(50, 10), 11);
        for (int k = 0; k < 2_000; k++) {
            sim.tick();
            assertThat(sim.running()).isLessThanOrEqualTo(10);
        }
        assertThat(sim.violationTotal()).isEqualTo(0L);
        assertThat(sim.completedMissions()).isGreaterThan(0L);
    }

    @Test
    void 켜져_있는_알람의_관련_로봇만_flags_bit1이_켜진다() {
        // 시드 2 · 상한 150은 3분 안에 데드락이 생겼다가 우회로 풀립니다 (실측)
        Simulator sim = new Simulator(MAP, new SimConfig(1000, 150), 2);
        int alarmedTicks = 0;
        for (int k = 0; k < 3_000; k++) {
            sim.tick();
            Set<Integer> expected = new HashSet<>();
            for (SimAlarm alarm : sim.activeAlarms()) {
                expected.addAll(alarm.related());
            }
            Set<Integer> flagged = new HashSet<>();
            for (RobotTelemetry t : sim.telemetry()) {
                if ((t.flags() & TelemetryFormat.FLAG_ALARM) != 0) {
                    flagged.add(t.robotIndex());
                }
            }
            assertThat(flagged).isEqualTo(expected);
            if (!expected.isEmpty()) {
                alarmedTicks++;
            }
        }
        assertThat(alarmedTicks).isGreaterThan(0);
    }
}
