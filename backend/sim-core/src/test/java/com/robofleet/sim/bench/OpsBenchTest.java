package com.robofleet.sim.bench;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class OpsBenchTest {

    @Test
    void 중앙값() {
        assertThat(OpsBench.median(new double[] {3, 1, 2})).isEqualTo(2.0);
        assertThat(OpsBench.median(new double[] {4, 1, 3, 2})).isEqualTo(2.5);
    }

    @Test
    void 요약_CSV는_상한별_중앙값과_상한_10_기준_효율을_쓴다() {
        List<OpsBench.Run> runs = new java.util.ArrayList<>();
        for (int cap : OpsBench.CAPS) {
            for (long seed : OpsBench.SEEDS) {
                // 상한 10은 1대당 0.5건/분, 나머지는 1대당 0.4건/분 → 효율 80%
                double perRobot = cap == OpsBench.BASELINE_CAP ? 0.5 : 0.4;
                runs.add(new OpsBench.Run(cap, seed, 0, perRobot * cap, cap, 1.0, 0, 0));
            }
        }
        String csv = OpsBench.summaryCsv(runs);
        assertThat(csv.startsWith("cap,throughput_per_min,mean_running,efficiency_pct,")).isTrue();
        assertThat(csv.contains("\n10,5.0,10.0,100,1.0,0\n")).isTrue();
        assertThat(csv.contains("\n100,40.0,100.0,80,1.0,0\n")).isTrue();
        assertThat(csv.contains("\r")).isFalse();
    }
}
