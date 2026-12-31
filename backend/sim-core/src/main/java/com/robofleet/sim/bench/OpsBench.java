package com.robofleet.sim.bench;

import com.robofleet.sim.SimConstants;
import com.robofleet.sim.engine.SimConfig;
import com.robofleet.sim.engine.Simulator;
import com.robofleet.sim.map.WarehouseMap;
import com.robofleet.sim.map.WarehouseMapGenerator;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * 운영 시나리오 측정 (설계서 11-2): 1,000대 보유에서 운행 상한별 처리량 · 효율 · 대기 · 규칙 위반을 잽니다.
 *
 * <ul>
 *   <li>상한 {@link #CAPS}(설계서의 50 · 100 · 150에 기준 10과 200 · 300을 더함), 시드 1 · 2 · 3, 한 번에 11분 — 처음
 *       1분은 워밍업으로 빼고 10분을 잽니다. 결과는 시드 3개의 중앙값.
 *   <li>효율 = 운행 로봇 1대당 처리량 ÷ 혼잡이 없을 때(상한 10)의 1대당 처리량 (설계서 6-6).
 *   <li>시뮬레이터가 결정적이라 어느 PC에서 돌려도 같은 CSV가 나옵니다 (처리 시간은 화면에만 찍음).
 * </ul>
 *
 * <p>실행: {@code cd backend && ./gradlew :sim-core:opsBench} → {@code docs/bench/ops-runs.csv} ·
 * {@code docs/bench/ops-summary.csv}
 */
public final class OpsBench {

    /** 운행 상한. 10은 효율 기준(혼잡 없음), 200 · 300은 관리자 패널 범위(20 ~ 300)의 위쪽을 보려고 넣었습니다 */
    static final int[] CAPS = {10, 50, 100, 150, 200, 300};

    static final long[] SEEDS = {1, 2, 3};
    static final int ROBOTS = 1000;
    static final int WARMUP_TICKS = 60 * SimConstants.TICK_HZ;
    static final int MEASURE_TICKS = 600 * SimConstants.TICK_HZ;
    static final int BASELINE_CAP = 10;

    /** 한 번 돌린 결과 (워밍업 이후 10분) */
    record Run(
            int cap,
            long seed,
            long completed,
            double throughputPerMin,
            double meanRunning,
            double waitSecPerMission,
            long violations,
            double msPerTick) {}

    private OpsBench() {}

    public static void main(String[] args) throws IOException {
        Path outDir = Path.of(args.length > 0 ? args[0] : "docs/bench");
        WarehouseMap map = WarehouseMapGenerator.generate();
        List<Run> runs = new ArrayList<>();
        for (int cap : CAPS) {
            for (long seed : SEEDS) {
                Run run = run(map, cap, seed);
                runs.add(run);
                System.out.printf(
                        Locale.ROOT,
                        "cap=%d seed=%d throughput=%.1f/min running=%.1f wait=%.1fs violations=%d"
                                + " (%.3fms/tick)%n",
                        run.cap(),
                        run.seed(),
                        run.throughputPerMin(),
                        run.meanRunning(),
                        run.waitSecPerMission(),
                        run.violations(),
                        run.msPerTick());
            }
        }
        Files.createDirectories(outDir);
        Files.writeString(outDir.resolve("ops-runs.csv"), runsCsv(runs), StandardCharsets.UTF_8);
        Files.writeString(
                outDir.resolve("ops-summary.csv"), summaryCsv(runs), StandardCharsets.UTF_8);
        System.out.println("written: " + outDir.toAbsolutePath());
    }

    static Run run(WarehouseMap map, int cap, long seed) {
        Simulator sim = new Simulator(map, new SimConfig(ROBOTS, cap), seed);
        for (int k = 0; k < WARMUP_TICKS; k++) {
            sim.tick();
        }
        long completed0 = sim.completedMissions();
        long wait0 = sim.missionWaitTicks();
        long violations0 = sim.violationTotal();
        long runningSum = 0;
        long start = System.nanoTime();
        for (int k = 0; k < MEASURE_TICKS; k++) {
            sim.tick();
            runningSum += sim.running();
        }
        double msPerTick = (System.nanoTime() - start) / 1e6 / MEASURE_TICKS;
        long completed = sim.completedMissions() - completed0;
        double minutes = MEASURE_TICKS / (double) SimConstants.TICK_HZ / 60;
        double waitSec = (sim.missionWaitTicks() - wait0) / (double) SimConstants.TICK_HZ;
        return new Run(
                cap,
                seed,
                completed,
                completed / minutes,
                runningSum / (double) MEASURE_TICKS,
                completed == 0 ? 0 : waitSec / completed,
                sim.violationTotal() - violations0,
                msPerTick);
    }

    static String runsCsv(List<Run> runs) {
        StringBuilder csv =
                new StringBuilder(
                        "cap,seed,completed,throughput_per_min,mean_running,wait_sec_per_mission,violations\n");
        for (Run r : runs) {
            csv.append(
                    String.format(
                            Locale.ROOT,
                            "%d,%d,%d,%.1f,%.1f,%.1f,%d%n",
                            r.cap(),
                            r.seed(),
                            r.completed(),
                            r.throughputPerMin(),
                            r.meanRunning(),
                            r.waitSecPerMission(),
                            r.violations()));
        }
        return csv.toString().replace("\r\n", "\n");
    }

    static String summaryCsv(List<Run> runs) {
        double baseline =
                median(
                        runs.stream()
                                .filter(r -> r.cap() == BASELINE_CAP)
                                .mapToDouble(r -> r.throughputPerMin() / r.meanRunning())
                                .toArray());
        StringBuilder csv =
                new StringBuilder(
                        "cap,throughput_per_min,mean_running,efficiency_pct,wait_sec_per_mission,violations\n");
        for (int cap : CAPS) {
            List<Run> group = runs.stream().filter(r -> r.cap() == cap).toList();
            double throughput = median(group.stream().mapToDouble(Run::throughputPerMin).toArray());
            double running = median(group.stream().mapToDouble(Run::meanRunning).toArray());
            double efficiency = 100 * (throughput / running) / baseline;
            csv.append(
                    String.format(
                            Locale.ROOT,
                            "%d,%.1f,%.1f,%.0f,%.1f,%d%n",
                            cap,
                            throughput,
                            running,
                            efficiency,
                            median(group.stream().mapToDouble(Run::waitSecPerMission).toArray()),
                            group.stream().mapToLong(Run::violations).sum()));
        }
        return csv.toString().replace("\r\n", "\n");
    }

    static double median(double[] values) {
        double[] sorted = values.clone();
        Arrays.sort(sorted);
        int n = sorted.length;
        return n % 2 == 1 ? sorted[n / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
    }
}
