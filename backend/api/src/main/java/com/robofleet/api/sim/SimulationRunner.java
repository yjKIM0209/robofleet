package com.robofleet.api.sim;

import com.robofleet.api.realtime.SessionRegistry;
import com.robofleet.api.realtime.TelemetryBroadcaster;
import com.robofleet.sim.SimConstants;
import com.robofleet.sim.engine.RuleChecker;
import com.robofleet.sim.engine.SimConfig;
import com.robofleet.sim.engine.Simulator;
import com.robofleet.sim.map.WarehouseMapGenerator;
import com.robofleet.sim.protocol.TelemetryEncoder;
import io.micrometer.core.instrument.FunctionCounter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.nio.ByteBuffer;
import java.time.Clock;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

/**
 * 스케줄러와 sim-core를 잇는 유일한 곳 (설계서 9-2).
 *
 * <ul>
 *   <li>전용 스레드 하나({@code sim-tick})가 100ms마다 틱을 돌립니다. 시뮬레이터 상태는 이 스레드만 바꿉니다.
 *   <li>틱마다: 시뮬레이터 한 틱 → 스냅샷 한 번 인코딩 → 방송(세션 대기열에 넣기만 함) → 지표.
 *   <li>접속자가 0명이면 틱을 건너뜁니다 (시뮬레이터 시간도 멈춤). 첫 세션이 붙으면 이어서 돕니다.
 * </ul>
 */
@Component
public final class SimulationRunner implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(SimulationRunner.class);

    /** 틱 예산 (설계서 9-2: 1,000대 기준 10ms) */
    private static final long BUDGET_NANOS = TimeUnit.MILLISECONDS.toNanos(10);

    /** 같은 경고를 다시 찍기까지 (ms) */
    private static final long WARN_EVERY_MS = 10_000;

    private final Simulator simulator;
    private final SimProperties props;
    private final SessionRegistry sessions;
    private final TelemetryBroadcaster broadcaster;
    private final Clock clock;
    private final boolean publicDemo;
    private final Timer tickTimer;

    private volatile Stats stats = new Stats(0, 0, 0, 0);
    private volatile ScheduledExecutorService executor;
    private long nextSlowWarnMs;
    private long nextViolationWarnMs;

    /** 다른 스레드(지표)가 읽는 틱 결과 요약 */
    private record Stats(int active, int parked, long completed, long violations) {}

    public SimulationRunner(
            SimProperties props,
            SessionRegistry sessions,
            TelemetryBroadcaster broadcaster,
            Clock clock,
            MeterRegistry meters,
            @Value("${robofleet.public-demo:false}") boolean publicDemo) {
        this.props = props;
        this.sessions = sessions;
        this.broadcaster = broadcaster;
        this.clock = clock;
        this.publicDemo = publicDemo;
        this.simulator =
                new Simulator(
                        WarehouseMapGenerator.generate(),
                        new SimConfig(props.robotCount(), props.maxActive()),
                        props.seed());
        this.tickTimer = Timer.builder("robofleet.tick.duration").register(meters);
        Gauge.builder("robofleet.sim.active", this, r -> r.stats.active()).register(meters);
        Gauge.builder("robofleet.sim.parked", this, r -> r.stats.parked()).register(meters);
        FunctionCounter.builder("robofleet.missions.completed", this, r -> r.stats.completed())
                .register(meters);
        FunctionCounter.builder("robofleet.sim.rule.violations", this, r -> r.stats.violations())
                .register(meters);
    }

    /** 시뮬레이터 상태 (HELLO · SIM_STATE). 설정 값만 읽으므로 어느 스레드에서 불러도 됩니다. */
    public SimState state() {
        return new SimState(
                props.robotCount(),
                props.maxActive(),
                1.0,
                true,
                false,
                false,
                null,
                publicDemo,
                null);
    }

    /** 틱 한 번. 스케줄러가 100ms마다 부릅니다 (테스트에서는 직접). 접속자가 없으면 건너뛰고 false. */
    public boolean tickOnce() {
        if (props.pauseWhenIdle() && sessions.isEmpty()) {
            return false;
        }
        long start = System.nanoTime();
        simulator.tick();
        ByteBuffer frame =
                TelemetryEncoder.encode(
                        simulator.tickCount(), clock.millis(), simulator.telemetry());
        broadcaster.broadcast(frame, simulator.tickCount());
        stats =
                new Stats(
                        simulator.running(),
                        simulator.parkedCount(),
                        simulator.completedMissions(),
                        simulator.violationTotal());
        long took = System.nanoTime() - start;
        tickTimer.record(took, TimeUnit.NANOSECONDS);
        warnIfNeeded(took, simulator.lastRuleCheck());
        return true;
    }

    public long tickCount() {
        return simulator.tickCount();
    }

    private void warnIfNeeded(long tookNanos, RuleChecker.Result check) {
        long now = clock.millis();
        if (tookNanos > BUDGET_NANOS && now >= nextSlowWarnMs) {
            nextSlowWarnMs = now + WARN_EVERY_MS;
            log.warn(
                    "틱 {} 처리 {}ms — 예산 10ms 초과",
                    simulator.tickCount(),
                    TimeUnit.NANOSECONDS.toMillis(tookNanos));
        }
        if (!check.ok() && now >= nextViolationWarnMs) {
            nextViolationWarnMs = now + WARN_EVERY_MS;
            log.warn("규칙 위반 {}건 (틱 {}): {}", check.count(), check.tick(), check.samples());
        }
    }

    private void safeTick() {
        try {
            tickOnce();
        } catch (RuntimeException e) {
            // 예외가 밖으로 나가면 스케줄러가 이후 틱을 모두 취소하므로 여기서 기록하고 다음 틱을 기다립니다
            log.error("틱 처리 실패", e);
        }
    }

    @Override
    public void start() {
        ScheduledExecutorService ex =
                Executors.newSingleThreadScheduledExecutor(
                        r -> Thread.ofPlatform().name("sim-tick").daemon().unstarted(r));
        ex.scheduleAtFixedRate(this::safeTick, 0, SimConstants.TICK_MILLIS, TimeUnit.MILLISECONDS);
        executor = ex;
        log.info(
                "시뮬레이터 시작: 로봇 {}대 · 운행 상한 {} · 시드 {} · {}Hz",
                props.robotCount(),
                props.maxActive(),
                props.seed(),
                SimConstants.TICK_HZ);
    }

    @Override
    public void stop() {
        ScheduledExecutorService ex = executor;
        executor = null;
        if (ex != null) {
            ex.shutdownNow();
        }
    }

    @Override
    public boolean isRunning() {
        return executor != null;
    }
}
