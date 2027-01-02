package com.robofleet.api.sim;

import com.robofleet.api.command.CommandEvent;
import com.robofleet.api.command.CommandRelay;
import com.robofleet.api.realtime.SessionRegistry;
import com.robofleet.api.realtime.TelemetryBroadcaster;
import com.robofleet.sim.SimConstants;
import com.robofleet.sim.engine.AlarmEvent;
import com.robofleet.sim.engine.FleetSimulation;
import com.robofleet.sim.engine.RobotView;
import com.robofleet.sim.engine.RuleChecker;
import com.robofleet.sim.engine.Scenario;
import com.robofleet.sim.engine.SimConfig;
import com.robofleet.sim.engine.Simulator;
import com.robofleet.sim.engine.StressSimulator;
import com.robofleet.sim.map.WarehouseMap;
import com.robofleet.sim.map.WarehouseMapGenerator;
import com.robofleet.sim.protocol.TelemetryEncoder;
import io.micrometer.core.instrument.FunctionCounter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.nio.ByteBuffer;
import java.time.Clock;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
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
 *   <li>틱마다: 시뮬레이터 한 틱 → 스냅샷 한 번 인코딩 → 방송(세션 대기열에 넣기만 함) → 알람 변화를 {@link SimEventListener}에 넘김(대기열에
 *       넣기만 함) → 지표.
 *   <li>접속자가 0명이면 틱을 건너뜁니다 (시뮬레이터 시간도 멈춤). 첫 세션이 붙으면 이어서 돕니다.
 *   <li>장애 시나리오 · 로봇 상태 읽기({@link #inject} · {@link #inspect})는 다른 스레드가 대기열에 넣고, 틱 스레드가 다음 틱 앞에서
 *       처리합니다 (접속자가 없어 틱을 건너뛸 때도). 원격 명령은 {@link CommandRelay}가 같은 자리에서 한 단계씩 진행합니다.
 *   <li>{@code robofleet.sim.stress-mode=true}면 운영 시뮬레이터 대신 부하 측정 모델({@link StressSimulator})을
 *       돌립니다. 이때는 규칙 검사 · 미션 지표가 없습니다.
 * </ul>
 */
@Component
public final class SimulationRunner implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(SimulationRunner.class);

    /** 틱 예산 (설계서 9-2: 1,000대 기준 10ms) */
    private static final long BUDGET_NANOS = TimeUnit.MILLISECONDS.toNanos(10);

    /** 같은 경고를 다시 찍기까지 (ms) */
    private static final long WARN_EVERY_MS = 10_000;

    /** 틱 · 스냅샷을 만드는 쪽 (운영 시나리오 또는 부하 측정 모드) */
    private final FleetSimulation fleet;

    /** 운영 시나리오일 때만 (부하 측정 모드면 null): 규칙 검사 · 운행 · 주차 · 미션 지표 */
    private final Simulator operation;

    private final boolean stressMode;
    private final SimProperties props;
    private final SessionRegistry sessions;
    private final TelemetryBroadcaster broadcaster;
    private final List<SimEventListener> listeners;
    private final Clock clock;
    private final boolean publicDemo;
    private final Timer tickTimer;

    private volatile Stats stats = new Stats(0, 0, 0, 0);
    private volatile ScheduledExecutorService executor;
    private long nextSlowWarnMs;
    private long nextViolationWarnMs;

    /** 다른 스레드(지표)가 읽는 틱 결과 요약 */
    private record Stats(int active, int parked, long completed, long violations) {}

    static final String STRESS_REFUSAL = "부하 측정 모드에서는 할 수 없습니다 (통행 규칙 · 알람을 끈 모델이라 운영 시뮬레이터가 없음)";

    /** 다른 스레드가 맡긴, 틱 스레드에서 시뮬레이터로 할 일 */
    private final ConcurrentLinkedQueue<Runnable> tasks = new ConcurrentLinkedQueue<>();

    private final CommandRelay relay;

    public SimulationRunner(
            SimProperties props,
            SessionRegistry sessions,
            TelemetryBroadcaster broadcaster,
            List<SimEventListener> listeners,
            CommandRelay relay,
            Clock clock,
            MeterRegistry meters,
            @Value("${robofleet.public-demo:false}") boolean publicDemo) {
        this.props = props;
        this.sessions = sessions;
        this.broadcaster = broadcaster;
        this.listeners = List.copyOf(listeners);
        this.relay = relay;
        this.clock = clock;
        this.publicDemo = publicDemo;
        WarehouseMap map = WarehouseMapGenerator.generate();
        if (props.stressMode() && publicDemo) {
            log.warn("공개 데모 서버에서는 부하 측정 모드를 쓰지 않습니다 (설계서 13-3) — 운영 시나리오로 시작합니다");
        }
        this.stressMode = props.stressMode() && !publicDemo;
        if (stressMode) {
            this.operation = null;
            this.fleet = new StressSimulator(map, props.robotCount(), props.seed());
        } else {
            this.operation =
                    new Simulator(
                            map,
                            new SimConfig(props.robotCount(), props.maxActive()),
                            props.seed());
            operation.setAutoResolveDeadlock(props.autoResolveDeadlock());
            this.fleet = operation;
        }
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
                props.autoResolveDeadlock(),
                stressMode,
                false,
                null,
                publicDemo,
                null);
    }

    /**
     * 장애 시나리오를 넣습니다 (설계서 9-3). 틱 스레드가 넣은 결과(영향받은 로봇 번호, 자리가 없으면 빈 목록)로 끝나는 future를 돌려줍니다. 부하 측정 모드면
     * {@link IllegalStateException}으로 바로 실패합니다.
     */
    public CompletableFuture<List<Integer>> inject(Scenario scenario) {
        return onTickThread(
                sim -> {
                    List<Integer> robots = sim.inject(scenario);
                    log.info("장애 시나리오 {} → 로봇 {}", scenario.id, robots);
                    return robots;
                });
    }

    /** 로봇 한 대의 지금 상태 (로봇 상세). 부하 측정 모드면 {@link IllegalStateException}으로 바로 실패합니다. */
    public CompletableFuture<RobotView> inspect(int robot) {
        return onTickThread(sim -> sim.view(robot));
    }

    /** 시뮬레이터로 할 일을 틱 스레드에 맡깁니다. 다음 틱 앞에서(접속자가 없어 틱을 건너뛸 때도) 실행하고 결과를 future로 돌려줍니다. */
    private <T> CompletableFuture<T> onTickThread(Function<Simulator, T> work) {
        if (operation == null) {
            return CompletableFuture.failedFuture(new IllegalStateException(STRESS_REFUSAL));
        }
        CompletableFuture<T> result = new CompletableFuture<>();
        tasks.add(
                () -> {
                    try {
                        result.complete(work.apply(operation));
                    } catch (RuntimeException e) {
                        result.completeExceptionally(e);
                    }
                });
        return result;
    }

    /** 틱 한 번. 스케줄러가 100ms마다 부릅니다 (테스트에서는 직접). 접속자가 없으면 건너뛰고 false. */
    public boolean tickOnce() {
        Runnable task;
        while ((task = tasks.poll()) != null) {
            task.run();
        }
        List<CommandEvent> commands = relay.step(operation, clock.instant());
        if (!commands.isEmpty()) {
            for (SimEventListener listener : listeners) {
                listener.onCommandEvents(commands);
            }
        }
        if (props.pauseWhenIdle() && sessions.isEmpty()) {
            return false;
        }
        long start = System.nanoTime();
        fleet.tick();
        ByteBuffer frame =
                TelemetryEncoder.encode(fleet.tickCount(), clock.millis(), fleet.telemetry());
        broadcaster.broadcast(frame, fleet.tickCount());
        List<AlarmEvent> alarms = fleet.drainAlarmEvents();
        if (!alarms.isEmpty()) {
            for (SimEventListener listener : listeners) {
                listener.onAlarmEvents(alarms);
            }
        }
        stats =
                operation == null
                        ? new Stats(fleet.robotCount(), 0, 0, 0)
                        : new Stats(
                                operation.running(),
                                operation.parkedCount(),
                                operation.completedMissions(),
                                operation.violationTotal());
        long took = System.nanoTime() - start;
        tickTimer.record(took, TimeUnit.NANOSECONDS);
        warnIfNeeded(took);
        return true;
    }

    public long tickCount() {
        return fleet.tickCount();
    }

    /** 부하 측정 모드인지 (설정이 켜져 있어도 공개 데모 서버면 false) */
    public boolean stressMode() {
        return stressMode;
    }

    private void warnIfNeeded(long tookNanos) {
        long now = clock.millis();
        if (tookNanos > BUDGET_NANOS && now >= nextSlowWarnMs) {
            nextSlowWarnMs = now + WARN_EVERY_MS;
            log.warn(
                    "틱 {} 처리 {}ms — 예산 10ms 초과",
                    fleet.tickCount(),
                    TimeUnit.NANOSECONDS.toMillis(tookNanos));
        }
        // 부하 측정 모드는 규칙을 끈 모델이라 검사하지 않습니다 (설계서 9-2)
        if (operation != null && now >= nextViolationWarnMs) {
            RuleChecker.Result check = operation.lastRuleCheck();
            if (!check.ok()) {
                nextViolationWarnMs = now + WARN_EVERY_MS;
                log.warn("규칙 위반 {}건 (틱 {}): {}", check.count(), check.tick(), check.samples());
            }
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
                "시뮬레이터 시작: 로봇 {}대 · 운행 상한 {} · 시드 {} · {}Hz{}",
                props.robotCount(),
                props.maxActive(),
                props.seed(),
                SimConstants.TICK_HZ,
                stressMode ? " · 부하 측정 모드(규칙 · 상한 끔, 전부 이동)" : "");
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
