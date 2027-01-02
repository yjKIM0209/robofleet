package com.robofleet.sim.engine;

import com.robofleet.sim.SimConstants;
import com.robofleet.sim.map.MapNode;
import com.robofleet.sim.map.NodeType;
import com.robofleet.sim.map.Station;
import com.robofleet.sim.map.WarehouseMap;
import com.robofleet.sim.protocol.RobotTelemetry;
import com.robofleet.sim.protocol.TelemetryFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.SplittableRandom;
import java.util.function.IntPredicate;
import java.util.stream.IntStream;

/**
 * 창고 로봇 시뮬레이터 (설계서 6장 · 9-2). 화면설계서 프로토타입 시뮬레이터({@code sim_b.js})를 고정 100ms 틱으로 옮긴 것입니다.
 *
 * <ul>
 *   <li>노드 예약: 다음 칸을 차지해야 움직이고, 한 칸에 로봇 1대.
 *   <li>미션: 빈 로봇 → 피킹 스테이션(선반 밑 지름길 가능) → 싣기 → 하역 스테이션(통로만) → 내리기.
 *   <li>동시 운행 상한: 미션 중인 로봇이 {@link SimConfig#maxActive()}보다 적을 때만 새 미션을 배정합니다.
 *   <li>주차: 일이 없으면 가장 가까운 빈 선반 칸(통과 전용 열 제외) 아래로 갑니다. 배터리가 낮으면 충전소로 갑니다.
 *   <li>막힘: 1초 넘게 막히면 WAITING, 2.5초 넘으면 막힌 칸을 피해 경로를 다시 계산합니다 (3초에 한 번).
 *   <li>장애 시나리오: {@link #inject}로 데드락 · 배터리 급감 · 로봇 장애를 넣습니다 (시연용, 별도 난수).
 *   <li>원격 명령: {@link #rejectReason}로 보낼 수 있는지 보고 {@link #execute}로 실행합니다 (일시정지 · 재개 · 복귀 · 리셋).
 * </ul>
 *
 * <p>결정적입니다: 같은 맵 · 설정 · 시드면 같은 결과입니다. 시스템 시계를 읽지 않고, 난수는 시드 고정 {@link SplittableRandom} 하나만 쓰며,
 * 로봇은 항상 번호 순서로 처리합니다. 틱 스레드 하나에서만 호출해야 합니다.
 */
public final class Simulator implements FleetSimulation {

    /** 한 틱 길이(초) */
    static final double DT = SimConstants.TICK_MILLIS / 1000.0;

    /** 주행 속도 (m/s, 모델 AMR-S200 최고 속도) */
    static final double SPEED_MPS = 1.5;

    /** 적재 · 하역 시간 (2.5초) */
    static final int DWELL_TICKS = 25;

    /** 이만큼 넘게 막히면 WAITING (1초) */
    static final int WAITING_AFTER_TICKS = 10;

    /** 이만큼 넘게 막히면 우회 경로 계산 (2.5초) */
    static final int REPLAN_AFTER_TICKS = 25;

    /** 우회 경로 계산 간격 (3초) */
    static final int REPLAN_COOLDOWN_TICKS = 30;

    /** 배차 주기 (0.5초) */
    static final int DISPATCH_EVERY_TICKS = 5;

    /** 배차 한 번에 새로 내주는 미션 수 */
    static final int DISPATCH_BATCH = 6;

    /** 시작할 때 충전 중 · 스테이션 작업 중으로 두는 대수 (프로토타입과 같음) */
    static final int INITIAL_CHARGING = 16;

    static final int INITIAL_AT_STATION = 6;

    static final double CHARGE_PER_SEC = 0.6;
    static final double DRAIN_MOVING_PER_SEC = 0.04;
    static final double DRAIN_WORKING_PER_SEC = 0.02;
    static final double DRAIN_IDLE_PER_SEC = 0.002;

    /** 이보다 낮으면 일을 마치고 충전하러 감 (설계서 6-6) */
    static final double CHARGE_BELOW = 25;

    /** 이 이상이어야 새 미션을 받음 */
    static final double ASSIGN_MIN = 30;

    /** 피킹하러 가던 빈 로봇이 이보다 낮아지면 미션을 그만두고 충전하러 감 */
    static final double ABORT_BELOW = 20;

    /** 충전을 마치는 배터리 */
    static final double CHARGED = 90;

    /**
     * 데드락 시나리오 로봇이 우회 경로를 다시 계산하기까지 (6초): 3초 뒤 DEADLOCK 알람이 뜨고, 3초 더 보인 뒤 풀립니다 (화면설계서 M03 "자동 해소
     * 모드에서는 3초 뒤 우회 경로로 해소").
     */
    static final int SCENARIO_HOLD_TICKS = 60;

    /** 배터리 급감 시나리오의 소모 속도 (%/초) */
    static final double DRAIN_BOOST_PER_SEC = 8;

    /** 배터리 급감 시나리오가 떨어뜨리는 값 (20% 미만 MINOR, 마지막은 10% 미만 MAJOR) */
    static final double[] DRAIN_TARGETS = {16, 12, 7};

    /** 데드락 시나리오 자리를 가까운 후보 몇 곳 중에서 고름 */
    static final int DEADLOCK_SITE_CHOICES = 5;

    /** 시나리오 고르기용 난수의 시드를 본 시드와 다르게 (본 난수 흐름은 건드리지 않음) */
    private static final long SCENARIO_SEED_SALT = 0x5CE7A1105EEDL;

    private final SimConfig config;
    private final WarehouseMap map;
    private final TrafficRules rules;
    private final PathFinder paths;
    private final RuleChecker checker;
    private final AlarmMonitor alarms = new AlarmMonitor();
    private final SplittableRandom random;

    /** 시나리오에서 로봇 · 자리를 고를 때만 씁니다. 시나리오를 넣지 않은 실행은 이 난수가 없던 때와 똑같이 움직입니다 */
    private final SplittableRandom scenarioRandom;

    private final Robot[] robots;

    /** 칸 → 그 칸(또는 다음 칸으로 예약)을 차지한 로봇, 없으면 -1 */
    private final int[] occupant;

    /** 칸 → 그 칸을 목적지로 예약한 로봇(주차 · 충전), 없으면 -1 */
    private final int[] reservedBy;

    /** 이번 틱에 멈춘 로봇이 있는 칸 (경로 탐색에서 장애물) */
    private final boolean[] blocked;

    /** 로봇 → 처리 중인 원격 명령이 있음 (텔레메트리 flags bit2, 서버 명령 중계가 표시) */
    private final boolean[] commandPending;

    /**
     * 자동 데드락 해소 (설계서 9-3). 끄면 DEADLOCK 알람(3초 넘게 이어진 순환)에 든 로봇은 우회 경로를 계산하지 않아 운영자 명령으로 풀어야 합니다
     * (시연). 3초 전의 일시 정체는 두 모드 모두 2.5초 우회로 풉니다.
     */
    private boolean autoResolveDeadlock = true;

    private final int[] picks;
    private final int[] drops;

    private long tick;
    private long nextDispatchTick;
    private long completedMissions;
    private long violationTotal;
    private long missionWaitTicks;
    private RuleChecker.Result lastCheck;

    public Simulator(WarehouseMap map, SimConfig config, long seed) {
        this.config = config;
        this.map = map;
        int n = map.nodes().size();
        this.rules = new TrafficRules(map);
        this.paths = new PathFinder(rules, n);
        this.checker = new RuleChecker(rules, n);
        this.random = new SplittableRandom(seed);
        this.scenarioRandom = new SplittableRandom(seed ^ SCENARIO_SEED_SALT);
        this.occupant = new int[n];
        this.reservedBy = new int[n];
        this.blocked = new boolean[n];
        this.commandPending = new boolean[config.robotCount()];
        Arrays.fill(occupant, -1);
        Arrays.fill(reservedBy, -1);
        this.picks = stationCells(map, NodeType.STATION_PICK);
        this.drops = stationCells(map, NodeType.STATION_DROP);
        this.robots = new Robot[config.robotCount()];
        for (int i = 0; i < robots.length; i++) {
            robots[i] = new Robot(i);
            robots[i].battery = 40 + random.nextDouble() * 55;
        }
        place();
        this.lastCheck = checker.check(0, robots, running(), config.maxActive());
    }

    /** 한 틱(100ms) 진행합니다. 순서: 막힌 칸 표시 → 로봇마다 이동 · 작업 → 배차(0.5초마다) → 규칙 검사. */
    @Override
    public void tick() {
        tick++;
        Arrays.fill(blocked, false);
        for (Robot o : robots) {
            if (o.cell >= 0 && o.status.blocksTraffic()) {
                blocked[o.cell] = true;
                if (o.next >= 0) {
                    blocked[o.next] = true;
                }
            }
        }
        for (Robot o : robots) {
            step(o);
        }
        if (tick >= nextDispatchTick) {
            nextDispatchTick = tick + DISPATCH_EVERY_TICKS;
            dispatch();
        }
        lastCheck = checker.check(tick, robots, running(), config.maxActive());
        violationTotal += lastCheck.count();
        alarms.update(tick, robots, lastCheck);
    }

    /**
     * 현재 스냅샷 (로봇 번호 순서 = 텔레메트리 robotIndex). flags bit0 = 짐 있음, bit1 = 켜져 있는 알람에 걸린 로봇 (관련 로봇 포함).
     */
    @Override
    public List<RobotTelemetry> telemetry() {
        boolean[] alarmed = new boolean[robots.length];
        for (SimAlarm alarm : alarms.active()) {
            for (int robot : alarm.related()) {
                alarmed[robot] = true;
            }
        }
        List<RobotTelemetry> out = new ArrayList<>(robots.length);
        for (Robot o : robots) {
            int battery = (int) Math.max(0, Math.min(100, Math.floor(o.battery)));
            int flags =
                    (o.loaded ? TelemetryFormat.FLAG_LOADED : 0)
                            | (alarmed[o.index] ? TelemetryFormat.FLAG_ALARM : 0)
                            | (commandPending[o.index] ? TelemetryFormat.FLAG_COMMAND : 0);
            out.add(
                    new RobotTelemetry(
                            o.index,
                            (float) o.x,
                            (float) o.y,
                            o.heading,
                            battery,
                            o.status.code,
                            flags));
        }
        return out;
    }

    @Override
    public long tickCount() {
        return tick;
    }

    public boolean autoResolveDeadlock() {
        return autoResolveDeadlock;
    }

    /** 자동 데드락 해소를 켜고 끕니다 (틱 스레드에서) */
    public void setAutoResolveDeadlock(boolean on) {
        this.autoResolveDeadlock = on;
    }

    public SimConfig config() {
        return config;
    }

    @Override
    public int robotCount() {
        return robots.length;
    }

    /** 운행 중(미션 수행 중) 로봇 수 */
    public int running() {
        int k = 0;
        for (Robot o : robots) {
            if (o.task.isMission()
                    && o.status != RobotStatus.ERROR
                    && o.status != RobotStatus.OFFLINE) {
                k++;
            }
        }
        return k;
    }

    /** 선반 아래 주차해 쉬는 로봇 수 */
    public int parkedCount() {
        int k = 0;
        for (Robot o : robots) {
            if (o.parked && o.status == RobotStatus.IDLE) {
                k++;
            }
        }
        return k;
    }

    /** 시작부터 완료한 미션 수 (하역까지 끝난 것) */
    public long completedMissions() {
        return completedMissions;
    }

    /** 마지막 틱의 규칙 검사 결과 */
    public RuleChecker.Result lastRuleCheck() {
        return lastCheck;
    }

    /** 시작부터 누적한 규칙 위반 수 (정상이면 0) */
    public long violationTotal() {
        return violationTotal;
    }

    /** 지난 호출 이후 생긴 알람 변화(발생 · 변경 · 해소). 틱 스레드가 틱마다 꺼내 서버로 넘깁니다. */
    @Override
    public List<AlarmEvent> drainAlarmEvents() {
        return alarms.drain();
    }

    /** 지금 켜져 있는 알람 (발생 순서) */
    public List<SimAlarm> activeAlarms() {
        return alarms.active();
    }

    /** 시작부터 누적한, 미션 중인 로봇이 막혀서 기다린 틱 수 (로봇 수 × 틱). 운영 시나리오의 평균 대기 시간에 씁니다. */
    public long missionWaitTicks() {
        return missionWaitTicks;
    }

    // ───────── 배치 ─────────

    /** 시작 배치: 상한만큼 운행(통로 위, 절반은 짐 있음) · 충전 16 · 스테이션 작업 6 · 나머지는 선반 아래 주차. */
    private void place() {
        int n = robots.length;
        int[] order = shuffle(range(n));
        int[] parks = shuffle(cells(rules::isParkable));
        int[] aisles = shuffle(cells(k -> rules.type(k) == NodeType.AISLE && !perimeter(k)));
        int[] chargers = shuffle(map.chargers().stream().mapToInt(Station::node).toArray());
        int[] stations = shuffle(map.stations().stream().mapToInt(Station::node).toArray());

        int atStation =
                Math.min(
                        Math.min(INITIAL_AT_STATION, stations.length),
                        Math.min(n, config.maxActive()));
        int runners =
                Math.min(config.maxActive() - atStation, Math.min(n - atStation, aisles.length));
        int charging =
                Math.min(INITIAL_CHARGING, Math.min(chargers.length, n - atStation - runners));

        int next = 0;
        int aisle = 0;
        for (int k = 0; k < runners; k++) {
            Robot o = robots[order[next++]];
            put(o, aisles[aisle++]);
            o.loaded = random.nextDouble() < 0.5;
            if (!assign(o, o.loaded)) {
                o.loaded = false;
            }
        }
        for (int k = 0; k < charging; k++) {
            Robot o = robots[order[next++]];
            put(o, chargers[k]);
            o.status = RobotStatus.CHARGING;
            o.battery = 30 + random.nextDouble() * 40;
        }
        for (int k = 0; k < atStation; k++) {
            Robot o = robots[order[next++]];
            int cell = stations[k];
            put(o, cell);
            boolean pick = rules.type(cell) == NodeType.STATION_PICK;
            o.status = RobotStatus.LOADING;
            o.dwellTicks = (int) Math.round((0.5 + random.nextDouble() * 2.5) / DT);
            o.loading = pick;
            o.loaded = !pick;
            o.task = pick ? Task.PICK : Task.DROP;
            o.goal = cell;
            o.dropTarget = pick ? drops[random.nextInt(drops.length)] : cell;
        }
        int park = 0;
        while (next < n) {
            Robot o = robots[order[next++]];
            if (park < parks.length) {
                put(o, parks[park++]);
                o.parked = true;
            } else {
                while (aisle < aisles.length && occupant[aisles[aisle]] >= 0) {
                    aisle++;
                }
                if (aisle >= aisles.length) {
                    throw new IllegalArgumentException("맵에 로봇을 놓을 칸이 부족합니다: " + n + "대");
                }
                put(o, aisles[aisle++]);
            }
            o.status = RobotStatus.IDLE;
        }
    }

    private void put(Robot o, int cell) {
        if (o.cell >= 0 && occupant[o.cell] == o.index) {
            occupant[o.cell] = -1;
        }
        if (o.next >= 0 && occupant[o.next] == o.index) {
            occupant[o.next] = -1;
        }
        o.next = -1;
        o.progress = 0;
        o.cell = cell;
        occupant[cell] = o.index;
        MapNode node = map.node(cell);
        o.x = node.x();
        o.y = node.y();
    }

    // ───────── 틱 안의 로봇 처리 ─────────

    private void step(Robot o) {
        if (o.drainTarget >= 0) {
            o.battery = Math.max(o.drainTarget, o.battery - DRAIN_BOOST_PER_SEC * DT);
            if (o.battery <= o.drainTarget) {
                o.drainTarget = -1;
            }
        }
        switch (o.status) {
            case ERROR, OFFLINE, PAUSED -> {}
            case CHARGING -> {
                o.battery = Math.min(100, o.battery + CHARGE_PER_SEC * DT);
                if (o.battery >= CHARGED) {
                    o.task = Task.NONE;
                    if (!goPark(o)) {
                        o.status = RobotStatus.CHARGING;
                    }
                }
            }
            case LOADING -> {
                o.dwellTicks--;
                o.battery -= DRAIN_WORKING_PER_SEC * DT;
                if (o.dwellTicks <= 0) {
                    afterDwell(o);
                }
            }
            case IDLE -> o.battery = Math.max(0, o.battery - DRAIN_IDLE_PER_SEC * DT);
            case MOVING, WAITING -> move(o);
        }
    }

    private void move(Robot o) {
        if (o.next >= 0) {
            o.progress += SPEED_MPS * DT;
            o.battery = Math.max(0, o.battery - DRAIN_MOVING_PER_SEC * DT);
            if (o.progress >= 1) {
                if (occupant[o.cell] == o.index) {
                    occupant[o.cell] = -1;
                }
                o.cell = o.next;
                o.next = -1;
                o.progress = 0;
                if (o.remaining() > 0 && o.nextOnRoute() == o.cell) {
                    o.routePos++;
                }
            }
            updatePosition(o);
            return;
        }
        if (o.remaining() > 0) {
            int v = o.nextOnRoute();
            int holder = occupant[v];
            if (holder < 0 && !blocked[v]) {
                occupant[v] = o.index;
                o.next = v;
                o.progress = 0;
                MapNode from = map.node(o.cell);
                MapNode to = map.node(v);
                o.heading = Math.atan2(to.y() - from.y(), to.x() - from.x());
                o.status = RobotStatus.MOVING;
                o.waitTicks = 0;
                o.blockedBy = -1;
            } else {
                o.waitTicks++;
                o.blockedBy = holder;
                if (o.task.isMission()) {
                    missionWaitTicks++;
                }
                if (o.waitTicks > WAITING_AFTER_TICKS) {
                    o.status = RobotStatus.WAITING;
                }
                if (o.waitTicks > REPLAN_AFTER_TICKS
                        && tick > o.replanAfterTick
                        && (autoResolveDeadlock || !alarms.inDeadlock(o.index))) {
                    o.replanAfterTick = tick + REPLAN_COOLDOWN_TICKS;
                    replan(o, v);
                }
            }
            return;
        }
        if (o.goal >= 0 && o.cell != o.goal) {
            // 경로를 못 찾은 채 남은 로봇 (예: 짐을 실은 직후 길이 막힘): 3초마다 다시 찾는다
            o.waitTicks++;
            if (o.task.isMission()) {
                missionWaitTicks++;
            }
            if (o.waitTicks > WAITING_AFTER_TICKS) {
                o.status = RobotStatus.WAITING;
            }
            if (tick > o.replanAfterTick) {
                o.replanAfterTick = tick + REPLAN_COOLDOWN_TICKS;
                replan(o, -1);
            }
            return;
        }
        arrive(o);
    }

    private void updatePosition(Robot o) {
        MapNode from = map.node(o.cell);
        if (o.next < 0) {
            o.x = from.x();
            o.y = from.y();
            return;
        }
        MapNode to = map.node(o.next);
        o.x = from.x() + (to.x() - from.x()) * o.progress;
        o.y = from.y() + (to.y() - from.y()) * o.progress;
    }

    private void arrive(Robot o) {
        switch (o.task) {
            case PICK -> startDwell(o, true);
            case DROP -> startDwell(o, false);
            case PARK -> {
                o.status = RobotStatus.IDLE;
                o.parked = true;
                releaseGoal(o);
                o.task = Task.NONE;
                o.goal = -1;
            }
            case CHARGE -> {
                o.status = RobotStatus.CHARGING;
                releaseGoal(o);
            }
            case NONE -> o.status = RobotStatus.IDLE;
        }
    }

    private void startDwell(Robot o, boolean loading) {
        o.status = RobotStatus.LOADING;
        o.dwellTicks = DWELL_TICKS;
        o.loading = loading;
    }

    /** 싣기가 끝나면 하역 스테이션으로, 내리기가 끝나면 미션 완료 → 충전 · 다음 미션 · 주차 중 하나. */
    private void afterDwell(Robot o) {
        if (o.loading) {
            o.loaded = true;
            final int drop = o.dropTarget >= 0 ? o.dropTarget : drops[random.nextInt(drops.length)];
            o.task = Task.DROP;
            o.goal = drop;
            o.setRoute(paths.find(origin(o), true, k -> k == drop, k -> k == drop, -1, blocked));
            o.status = RobotStatus.MOVING;
            o.waitTicks = 0;
            return;
        }
        o.loaded = false;
        o.task = Task.NONE;
        o.goal = -1;
        completedMissions++;
        if (o.battery < CHARGE_BELOW && goCharge(o)) {
            return;
        }
        if (running() < config.maxActive() && o.battery >= ASSIGN_MIN && assign(o, false)) {
            return;
        }
        goPark(o);
    }

    // ───────── 원격 명령 ─────────

    /**
     * 이 로봇에 지금 명령을 보낼 수 있는지 (설계서 6-4 "권한 · 상태 검증"). 보낼 수 없으면 화면에 보일 이유, 보낼 수 있으면 빈 값입니다. 틱 스레드에서만
     * 부릅니다.
     */
    public Optional<String> rejectReason(int robot, RobotCommand command) {
        if (robot < 0 || robot >= robots.length) {
            return Optional.of("없는 로봇입니다");
        }
        Robot o = robots[robot];
        if (o.status == RobotStatus.OFFLINE) {
            return Optional.of("통신이 끊긴 로봇입니다");
        }
        return switch (command) {
            case PAUSE ->
                    o.status == RobotStatus.ERROR
                            ? Optional.of("장애 상태입니다. 리셋을 먼저 하세요")
                            : o.status == RobotStatus.PAUSED
                                    ? Optional.of("이미 일시정지 상태입니다")
                                    : Optional.empty();
            case RESUME ->
                    o.status == RobotStatus.PAUSED
                            ? Optional.empty()
                            : Optional.of("일시정지 상태가 아닙니다");
            case RETURN_HOME -> {
                if (o.status == RobotStatus.ERROR) {
                    yield Optional.of("장애 상태입니다. 리셋을 먼저 하세요");
                }
                if (o.loaded) {
                    yield Optional.of("짐을 실은 로봇은 선반 아래로 갈 수 없습니다. 하역한 뒤 다시 시도하세요");
                }
                RobotStatus now = o.status == RobotStatus.PAUSED ? o.pausedFrom : o.status;
                yield now == RobotStatus.LOADING
                        ? Optional.of("적재 · 하역 중입니다. 끝난 뒤 다시 시도하세요")
                        : Optional.empty();
            }
            case RESET ->
                    o.status == RobotStatus.ERROR ? Optional.empty() : Optional.of("장애 상태가 아닙니다");
        };
    }

    /**
     * 명령을 실행합니다 (로봇이 명령을 받은 순간). 실패하면 이유, 성공하면 빈 값입니다. 보낸 뒤 상태가 바뀌었을 수 있어 {@link #rejectReason}를 다시
     * 봅니다. 틱 스레드에서 틱 사이에만 부릅니다.
     */
    public Optional<String> execute(int robot, RobotCommand command) {
        Optional<String> refused = rejectReason(robot, command);
        if (refused.isPresent()) {
            return refused;
        }
        Robot o = robots[robot];
        switch (command) {
            case PAUSE -> {
                o.pausedFrom = o.status;
                o.status = RobotStatus.PAUSED;
            }
            case RESUME -> {
                RobotStatus back = o.pausedFrom == null ? RobotStatus.IDLE : o.pausedFrom;
                o.pausedFrom = null;
                o.status = back == RobotStatus.WAITING ? RobotStatus.MOVING : back;
                o.waitTicks = 0;
            }
            case RETURN_HOME -> {
                return returnHome(o);
            }
            case RESET -> {
                o.fault = null;
                o.status = hasWayToGo(o) ? RobotStatus.MOVING : RobotStatus.IDLE;
                o.waitTicks = 0;
                o.blockedBy = -1;
            }
        }
        return Optional.empty();
    }

    /** 처리 중인 원격 명령 표시 (텔레메트리 flags bit2). 서버 명령 중계가 보낼 때 켜고 끝나면 끕니다 */
    public void markCommand(int robot, boolean pending) {
        if (robot >= 0 && robot < commandPending.length) {
            commandPending[robot] = pending;
        }
    }

    /** 로봇 상세용 지금 상태 (틱 스레드에서 만들어 넘김) */
    public RobotView view(int robot) {
        Robot o = robots[robot];
        List<Integer> route = new ArrayList<>();
        if (o.next >= 0) {
            route.add(o.next);
        }
        for (int k = o.routePos; k < o.route.length; k++) {
            if (route.isEmpty() || route.get(route.size() - 1) != o.route[k]) {
                route.add(o.route[k]);
            }
        }
        return new RobotView(
                o.index,
                o.status,
                o.task == Task.NONE ? null : o.task.name(),
                o.parked,
                o.loaded,
                o.goal,
                route,
                o.status == RobotStatus.ERROR ? o.fault : null);
    }

    /**
     * 복귀: 하던 일을 그만두고 가장 가까운 빈 선반 칸(통과 전용 열 제외)을 예약해 갑니다. 막고 있는 로봇이 있으면 그 칸을 피해 찾아, 데드락에서 빠져나옵니다. 이미
     * 주차해 쉬고 있으면 할 일이 없습니다.
     */
    private Optional<String> returnHome(Robot o) {
        RobotStatus now = o.status == RobotStatus.PAUSED ? o.pausedFrom : o.status;
        if (o.parked && now == RobotStatus.IDLE) {
            o.status = RobotStatus.IDLE;
            o.pausedFrom = null;
            return Optional.empty();
        }
        int avoid = o.blockedBy >= 0 ? robots[o.blockedBy].cell : -1;
        IntPredicate free =
                k -> rules.isParkable(k) && occupant[k] < 0 && reservedBy[k] < 0 && k != avoid;
        int[] route = paths.find(origin(o), false, free, k -> false, avoid, blocked);
        if (route == null) {
            return Optional.of("주차할 빈 자리까지 갈 길이 없습니다");
        }
        releaseGoal(o);
        o.parked = false;
        o.pausedFrom = null;
        reserveGoal(o, Task.PARK, route);
        o.blockedBy = -1;
        o.replanAfterTick = tick;
        return Optional.empty();
    }

    /** 갈 곳이 남아 있는지 (이동 중인 다음 칸 · 남은 경로 · 아직 닿지 않은 목적지) */
    private static boolean hasWayToGo(Robot o) {
        return o.next >= 0 || o.remaining() > 0 || (o.goal >= 0 && o.cell != o.goal);
    }

    // ───────── 장애 시나리오 ─────────

    /**
     * 장애 시나리오를 넣습니다 (설계서 9-3, 화면설계서 P01-3). 틱 스레드에서 틱 사이에만 부릅니다. 영향을 받은 로봇 번호(텔레메트리 robotIndex)를
     * 돌려주고, 지금 넣을 자리 · 로봇이 없으면 빈 목록입니다.
     */
    public List<Integer> inject(Scenario scenario) {
        return switch (scenario) {
            case DEADLOCK -> injectDeadlock();
            case BATTERY_DRAIN -> injectBatteryDrain();
            case ROBOT_FAULT -> injectFault();
        };
    }

    /**
     * 통과 전용 선반 열(양방향)의 위아래로 붙은 선반 칸 두 개에 빈 로봇 2대를 마주 보게 세웁니다. 위 로봇은 아래 통로로, 아래 로봇은 위 통로로 가려 해 서로의
     * 칸을 기다립니다. 로봇은 그 자리에서 가장 가까운 주차 로봇 2대를 옮겨 오고(옮기는 거리가 짧은 자리 몇 곳 중 하나), {@link
     * #SCENARIO_HOLD_TICKS} 동안 우회 경로를 계산하지 않습니다.
     */
    private List<Integer> injectDeadlock() {
        int w = map.width();
        record Site(int top, Robot a, Robot b, int cost) {}
        List<Site> sites = new ArrayList<>();
        for (int c : map.passThroughColumns()) {
            for (int r = 1; r + 2 < map.height(); r++) {
                int top = r * w + c;
                int bottom = top + w;
                boolean pair =
                        rules.isRack(top)
                                && rules.isRack(bottom)
                                && !rules.isRack(top - w)
                                && !rules.isRack(bottom + w);
                if (!pair || !free(top) || !free(bottom)) {
                    continue;
                }
                Robot a = null;
                Robot b = null;
                int da = Integer.MAX_VALUE;
                int db = Integer.MAX_VALUE;
                for (Robot o : robots) {
                    if (!spare(o)) {
                        continue;
                    }
                    int d = gridDistance(o.cell, top);
                    if (d < da) {
                        b = a;
                        db = da;
                        a = o;
                        da = d;
                    } else if (d < db) {
                        b = o;
                        db = d;
                    }
                }
                if (b != null) {
                    sites.add(new Site(top, a, b, da + db));
                }
            }
        }
        if (sites.isEmpty()) {
            return List.of();
        }
        sites.sort((x, y) -> Integer.compare(x.cost(), y.cost()));
        Site site =
                sites.get(scenarioRandom.nextInt(Math.min(DEADLOCK_SITE_CHOICES, sites.size())));
        int top = site.top();
        int bottom = top + w;
        face(site.a(), top, new int[] {bottom, bottom + w});
        face(site.b(), bottom, new int[] {top, top - w});
        return List.of(site.a().index, site.b().index);
    }

    /** 로봇을 cell에 세우고 route 첫 칸을 바라보게 합니다 (목적지 = route 끝, 닿으면 다시 주차하러 감). */
    private void face(Robot o, int cell, int[] route) {
        releaseGoal(o);
        o.parked = false;
        put(o, cell);
        MapNode from = map.node(cell);
        MapNode to = map.node(route[0]);
        o.heading = Math.atan2(to.y() - from.y(), to.x() - from.x());
        o.task = Task.NONE;
        o.goal = route[route.length - 1];
        o.setRoute(route);
        o.status = RobotStatus.MOVING;
        o.waitTicks = 0;
        o.blockedBy = -1;
        o.replanAfterTick = tick + SCENARIO_HOLD_TICKS;
    }

    /** 운행 중인 로봇 최대 3대의 배터리를 빠르게 떨어뜨립니다 ({@link #DRAIN_TARGETS}). */
    private List<Integer> injectBatteryDrain() {
        List<Robot> pool = new ArrayList<>();
        for (Robot o : robots) {
            if (o.status == RobotStatus.MOVING
                    && o.task.isMission()
                    && o.battery >= ASSIGN_MIN
                    && o.drainTarget < 0
                    && o.fault == null) {
                pool.add(o);
            }
        }
        List<Integer> hit = new ArrayList<>();
        for (int k = 0; k < DRAIN_TARGETS.length && !pool.isEmpty(); k++) {
            Robot o = pool.remove(scenarioRandom.nextInt(pool.size()));
            o.drainTarget = DRAIN_TARGETS[k];
            hit.add(o.index);
        }
        return hit;
    }

    /** 운행 중인 로봇 1대를 그 자리에서 장애(ERROR)로 멈춥니다. 고장 부위는 무작위. RESET 명령 전까지 장애물로 남습니다. */
    private List<Integer> injectFault() {
        List<Robot> pool = new ArrayList<>();
        for (Robot o : robots) {
            if (o.status == RobotStatus.MOVING && o.task.isMission() && o.fault == null) {
                pool.add(o);
            }
        }
        if (pool.isEmpty()) {
            return List.of();
        }
        Robot o = pool.get(scenarioRandom.nextInt(pool.size()));
        FaultComponent[] parts = FaultComponent.values();
        o.fault = parts[scenarioRandom.nextInt(parts.length)];
        o.status = RobotStatus.ERROR;
        o.waitTicks = 0;
        o.blockedBy = -1;
        return List.of(o.index);
    }

    /** 데드락 시나리오에 데려올 수 있는 로봇: 선반 아래 주차해 쉬는 빈 로봇 (배터리 넉넉) */
    private static boolean spare(Robot o) {
        return o.status == RobotStatus.IDLE
                && o.parked
                && !o.loaded
                && o.task == Task.NONE
                && o.battery >= ASSIGN_MIN
                && o.fault == null;
    }

    /** 아무도 서 있지 않고 · 예약하지 않은 칸 */
    private boolean free(int cell) {
        return occupant[cell] < 0 && reservedBy[cell] < 0;
    }

    private int gridDistance(int a, int b) {
        int w = map.width();
        return Math.abs(a / w - b / w) + Math.abs(a % w - b % w);
    }

    // ───────── 배차 · 목적지 ─────────

    /** 0.5초마다: 배터리 낮은 로봇 충전 → 상한까지 새 미션(한 번에 최대 6) → 주차 위치가 아닌 쉬는 로봇 주차. */
    private void dispatch() {
        int run = running();
        for (Robot o : robots) {
            if (o.status == RobotStatus.IDLE && o.battery < CHARGE_BELOW && !o.loaded) {
                goCharge(o);
            }
        }
        for (Robot o : robots) {
            if (o.task == Task.PICK && o.battery < ABORT_BELOW && o.status == RobotStatus.MOVING) {
                if (goCharge(o)) {
                    run--;
                }
            }
        }
        if (run < config.maxActive()) {
            List<Robot> idle = new ArrayList<>();
            for (Robot o : robots) {
                if (o.status == RobotStatus.IDLE && o.battery >= ASSIGN_MIN && !o.loaded) {
                    idle.add(o);
                }
            }
            int quota = Math.min(config.maxActive() - run, DISPATCH_BATCH);
            for (int k = 0; k < quota && !idle.isEmpty(); k++) {
                assign(idle.remove(random.nextInt(idle.size())), false);
            }
        }
        for (Robot o : robots) {
            if (o.status == RobotStatus.IDLE && !o.parked && o.task == Task.NONE && !o.loaded) {
                goPark(o);
            }
        }
    }

    /** 새 미션: 빈 로봇이면 무작위 피킹 스테이션으로, 짐이 있으면 하역 스테이션으로. 경로가 없으면 false. */
    private boolean assign(Robot o, boolean loaded) {
        int pick = picks[random.nextInt(picks.length)];
        int drop = drops[random.nextInt(drops.length)];
        o.parked = false;
        releaseGoal(o);
        final int target = loaded ? drop : pick;
        int[] route =
                paths.find(origin(o), loaded, k -> k == target, k -> k == target, -1, blocked);
        if (route == null) {
            return false;
        }
        o.task = loaded ? Task.DROP : Task.PICK;
        o.goal = target;
        o.dropTarget = drop;
        o.setRoute(route);
        o.status = RobotStatus.MOVING;
        o.waitTicks = 0;
        return true;
    }

    /** 가장 가까운 빈 선반 칸(통과 전용 열 제외)을 예약하고 그리로 갑니다. 짐이 있으면 못 감. */
    private boolean goPark(Robot o) {
        if (o.loaded) {
            o.status = RobotStatus.IDLE;
            return false;
        }
        releaseGoal(o);
        IntPredicate free = k -> rules.isParkable(k) && occupant[k] < 0 && reservedBy[k] < 0;
        int[] route = paths.find(origin(o), false, free, k -> false, -1, blocked);
        if (route == null) {
            o.status = RobotStatus.IDLE;
            o.task = Task.NONE;
            return false;
        }
        reserveGoal(o, Task.PARK, route);
        return true;
    }

    /** 가장 가까운 빈 충전소를 예약하고 그리로 갑니다. 짐이 있으면 못 감. */
    private boolean goCharge(Robot o) {
        if (o.loaded) {
            return false;
        }
        releaseGoal(o);
        IntPredicate free =
                k -> rules.type(k) == NodeType.CHARGER && occupant[k] < 0 && reservedBy[k] < 0;
        int[] route = paths.find(origin(o), false, free, free, -1, blocked);
        if (route == null) {
            return false;
        }
        o.parked = false;
        reserveGoal(o, Task.CHARGE, route);
        return true;
    }

    private void reserveGoal(Robot o, Task task, int[] route) {
        int goal = route[route.length - 1];
        reservedBy[goal] = o.index;
        o.task = task;
        o.goal = goal;
        o.setRoute(route);
        o.status = RobotStatus.MOVING;
        o.waitTicks = 0;
    }

    private void releaseGoal(Robot o) {
        if (o.goal >= 0 && reservedBy[o.goal] == o.index) {
            reservedBy[o.goal] = -1;
        }
    }

    /** 막힌 칸(avoid)을 피해 같은 목적지로 다시 경로를 계산합니다. */
    private void replan(Robot o, int avoid) {
        final int goal = o.goal;
        if (goal < 0) {
            return;
        }
        int[] route =
                o.task == Task.PARK
                        ? paths.find(origin(o), false, k -> k == goal, k -> false, avoid, blocked)
                        : paths.find(
                                origin(o),
                                o.loaded,
                                k -> k == goal,
                                k -> k == goal,
                                avoid,
                                blocked);
        if (route != null) {
            o.setRoute(route);
        }
    }

    // ───────── 도움 ─────────

    /** 경로 계산 출발점. 칸 사이를 지나는 중이면 이미 예약한 다음 칸에서 출발해, 그 칸에 닿은 뒤 새 경로로 바로 이어진다. */
    private static int origin(Robot o) {
        return o.next >= 0 ? o.next : o.cell;
    }

    private boolean perimeter(int cell) {
        int row = cell / map.width();
        int col = cell % map.width();
        return row < 2 || row >= map.height() - 2 || col < 2 || col >= map.width() - 2;
    }

    private int[] cells(IntPredicate test) {
        return IntStream.range(0, map.nodes().size()).filter(test).toArray();
    }

    private static int[] range(int n) {
        return IntStream.range(0, n).toArray();
    }

    private int[] shuffle(int[] a) {
        for (int i = a.length - 1; i > 0; i--) {
            int j = random.nextInt(i + 1);
            int t = a[i];
            a[i] = a[j];
            a[j] = t;
        }
        return a;
    }

    private static int[] stationCells(WarehouseMap map, NodeType type) {
        return map.stations().stream()
                .filter(s -> s.type() == type)
                .mapToInt(Station::node)
                .toArray();
    }
}
