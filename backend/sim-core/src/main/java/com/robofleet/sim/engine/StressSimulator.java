package com.robofleet.sim.engine;

import com.robofleet.sim.SimConstants;
import com.robofleet.sim.map.MapNode;
import com.robofleet.sim.map.WarehouseMap;
import com.robofleet.sim.protocol.RobotTelemetry;
import java.util.ArrayList;
import java.util.List;
import java.util.SplittableRandom;

/**
 * 부하 측정 모드의 단순 이동 모델 (설계서 9-2 · 11-1). 렌더링 부하만 만들기 위한 것이라 통행 규칙 · 충돌 · 운행 상한을 모두 무시합니다.
 *
 * <ul>
 *   <li>모든 로봇이 항상 움직입니다 ({@code MOVING}). 무작위 칸을 목적지로 잡아 격자를 따라(가로 먼저, 그다음 세로) 1.5m/s로 가고, 닿으면 다음
 *       목적지를 잡습니다.
 *   <li>겹침을 허용하므로 맵 칸(약 2,400개)보다 많은 로봇도 만들 수 있습니다 (최대 {@link #MAX_ROBOTS}).
 *   <li>모두 빈 로봇(flags 0)입니다. 선반 칸을 지나가도 규칙 위반이 아니며, 이 모드에서는 규칙 검사를 하지 않습니다.
 *   <li>결정적입니다: 같은 맵 · 로봇 수 · 시드면 같은 움직임 (녹화 · 벤치마크 재현).
 * </ul>
 */
public final class StressSimulator implements FleetSimulation {

    /** 벤치마크 최대 로봇 수 (설계서 11-1: 100 ~ 5,000) */
    public static final int MAX_ROBOTS = 5000;

    private static final double STEP = Simulator.SPEED_MPS * SimConstants.TICK_MILLIS / 1000.0;
    private static final double EPSILON = 1e-9;

    private final WarehouseMap map;
    private final SplittableRandom random;
    private final double[] x;
    private final double[] y;
    private final double[] heading;
    private final double[] battery;
    private final int[] target;
    private long tick;

    public StressSimulator(WarehouseMap map, int robotCount, long seed) {
        if (robotCount < 1 || robotCount > MAX_ROBOTS) {
            throw new IllegalArgumentException(
                    "부하 측정 모드 로봇 수는 1 ~ " + MAX_ROBOTS + "대입니다: " + robotCount);
        }
        this.map = map;
        this.random = new SplittableRandom(seed);
        this.x = new double[robotCount];
        this.y = new double[robotCount];
        this.heading = new double[robotCount];
        this.battery = new double[robotCount];
        this.target = new int[robotCount];
        for (int i = 0; i < robotCount; i++) {
            MapNode start = randomNode();
            x[i] = start.x();
            y[i] = start.y();
            battery[i] = 40 + random.nextDouble() * 55;
            target[i] = randomNode().id();
        }
    }

    @Override
    public void tick() {
        tick++;
        for (int i = 0; i < x.length; i++) {
            step(i);
        }
    }

    @Override
    public long tickCount() {
        return tick;
    }

    @Override
    public int robotCount() {
        return x.length;
    }

    @Override
    public List<RobotTelemetry> telemetry() {
        List<RobotTelemetry> out = new ArrayList<>(x.length);
        for (int i = 0; i < x.length; i++) {
            out.add(
                    new RobotTelemetry(
                            i,
                            (float) x[i],
                            (float) y[i],
                            heading[i],
                            (int) battery[i],
                            RobotStatus.MOVING.code,
                            0));
        }
        return out;
    }

    /** 가로 먼저, 그다음 세로로 한 틱만큼 갑니다. 목적지에 닿으면 새 목적지를 잡습니다. */
    private void step(int i) {
        MapNode goal = map.node(target[i]);
        double left = STEP;
        while (left > EPSILON) {
            double dx = goal.x() - x[i];
            double dy = goal.y() - y[i];
            if (Math.abs(dx) <= EPSILON && Math.abs(dy) <= EPSILON) {
                target[i] = randomNode().id();
                goal = map.node(target[i]);
                continue;
            }
            if (Math.abs(dx) > EPSILON) {
                double move = Math.min(left, Math.abs(dx));
                x[i] += Math.signum(dx) * move;
                heading[i] = dx > 0 ? 0 : Math.PI;
                left -= move;
            } else {
                double move = Math.min(left, Math.abs(dy));
                y[i] += Math.signum(dy) * move;
                heading[i] = dy > 0 ? Math.PI / 2 : -Math.PI / 2;
                left -= move;
            }
        }
        // 화면 장식용 배터리: 천천히 줄다가 20%가 되면 다시 채움
        battery[i] -= 0.02 * SimConstants.TICK_MILLIS / 1000.0;
        if (battery[i] < 20) {
            battery[i] = 95;
        }
    }

    private MapNode randomNode() {
        return map.nodes().get(random.nextInt(map.nodes().size()));
    }
}
