package com.robofleet.api.command;

import com.robofleet.api.realtime.EventPublisher;
import com.robofleet.api.robot.FleetDirectory;
import com.robofleet.api.robot.RobotCodes;
import com.robofleet.api.sim.SimEventListener;
import com.robofleet.sim.engine.RobotCommand;
import jakarta.persistence.criteria.Predicate;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

/**
 * 원격 명령 접수 · 저장 · 알림 (설계서 6-4 · 7-1 · 7-2).
 *
 * <ul>
 *   <li>접수(HTTP 스레드): 같은 Idempotency-Key면 처음 명령을 돌려주고, 같은 로봇에 처리 중인 명령이 있으면 REJECTED로 기록합니다 (큐 없음 ·
 *       화면설계서 M02-2). 아니면 REQUESTED로 저장 · 알리고 {@link CommandRelay}에 넘깁니다.
 *   <li>진행(틱 스레드 → 대기열): 중계가 낸 상태 변화를 전용 스레드({@code command-writer})가 조건부 UPDATE로 반영하고, 커밋한 뒤
 *       {@code COMMAND_UPDATED}를 발행합니다. 틱 스레드는 DB를 기다리지 않습니다.
 *   <li>서버가 다시 시작하면 이전 실행에서 끝나지 않은 명령은 FAILED로 닫습니다.
 * </ul>
 *
 * <p>요청자(OPERATOR) 기록 · 권한 검사는 로그인 기능에서 붙입니다.
 */
@Service
public class CommandService implements SimEventListener, SmartLifecycle {

    static final int QUEUE_LIMIT = 10_000;

    /** 목록 기본 조회 기간 (설계서 7-1: 이력 기본 24시간) */
    static final Duration DEFAULT_RANGE = Duration.ofHours(24);

    static final String BUSY = "처리 중인 명령이 있습니다. 끝난 뒤 다시 시도하세요";
    static final String RESTARTED = "서버가 다시 시작되어 중단되었습니다";

    private static final Logger log = LoggerFactory.getLogger(CommandService.class);

    private final CommandRepository repository;
    private final FleetDirectory fleet;
    private final CommandRelay relay;
    private final EventPublisher events;
    private final Clock clock;
    private final TransactionTemplate tx;
    private final BlockingQueue<CommandEvent> queue = new LinkedBlockingQueue<>(QUEUE_LIMIT);

    /** 로봇 번호 → 처리 중인 명령 id. 접수 스레드가 넣고, 끝 이벤트를 받은 틱 스레드가 뺍니다 */
    private final ConcurrentHashMap<Integer, UUID> pending = new ConcurrentHashMap<>();

    private volatile Thread writer;

    public CommandService(
            CommandRepository repository,
            FleetDirectory fleet,
            CommandRelay relay,
            EventPublisher events,
            Clock clock,
            TransactionTemplate tx) {
        this.repository = repository;
        this.fleet = fleet;
        this.relay = relay;
        this.events = events;
        this.clock = clock;
        this.tx = tx;
    }

    // ───────── 접수 ─────────

    /**
     * 개별 로봇 명령을 접수합니다. 없는 로봇이면 404, Idempotency-Key가 없거나 UUID가 아니면 400, 같은 키로 다른 명령이면 409.
     *
     * @return 접수한 명령 (REQUESTED, 또는 바로 거부한 REJECTED)
     */
    public Command request(String robotCode, RobotCommand type, String idempotencyKey) {
        String key = idempotencyKey(idempotencyKey);
        int robot = RobotCodes.index(robotCode);
        if (robot < 0 || robot >= fleet.robotCount()) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND, "로봇(" + robotCode + ")을 찾을 수 없습니다");
        }
        CommandType commandType = CommandType.valueOf(type.name());
        Optional<CommandEntity> earlier = tx.execute(s -> repository.findByIdempotencyKey(key));
        if (earlier.isPresent()) {
            return replay(earlier.get(), robot, commandType);
        }
        UUID id = UUID.randomUUID();
        Instant now = clock.instant();
        long robotId = fleet.robotId(robot);
        boolean free = pending.putIfAbsent(robot, id) == null;
        CommandEntity entity =
                free
                        ? CommandEntity.requested(id, key, robotId, commandType, now)
                        : CommandEntity.rejected(id, key, robotId, commandType, now, BUSY);
        CommandEntity saved;
        try {
            saved = tx.execute(s -> repository.saveAndFlush(entity));
        } catch (DataIntegrityViolationException sameKey) {
            // 같은 키로 동시에 두 번 들어옴: 먼저 저장된 쪽을 돌려줌
            if (free) {
                pending.remove(robot, id);
            }
            CommandEntity first =
                    tx.execute(s -> repository.findByIdempotencyKey(key)).orElseThrow();
            return replay(first, robot, commandType);
        }
        Command command = toDto(saved);
        events.publish("COMMAND_UPDATED", command);
        if (free) {
            relay.submit(id, robot, type);
        }
        return command;
    }

    private Command replay(CommandEntity earlier, int robot, CommandType type) {
        if (earlier.getRobotId() == null
                || earlier.getRobotId() != fleet.robotId(robot)
                || earlier.getType() != type) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "같은 Idempotency-Key로 다른 명령을 보냈습니다. 새 명령에는 새 키를 쓰세요");
        }
        return toDto(earlier);
    }

    private static String idempotencyKey(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Idempotency-Key 헤더가 필요합니다 (요청마다 새 UUID)");
        }
        try {
            return UUID.fromString(raw.trim()).toString();
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Idempotency-Key는 UUID여야 합니다: " + raw);
        }
    }

    // ───────── 진행 (틱 스레드 → 저장 스레드) ─────────

    /** 틱 스레드: 끝난 명령은 처리 중 표시를 풀고, 대기열에 넣기만 합니다. */
    @Override
    public void onCommandEvents(List<CommandEvent> batch) {
        for (CommandEvent event : batch) {
            if (event.status().isFinal()) {
                pending.remove(event.robot(), event.id());
            }
            if (!queue.offer(event)) {
                log.warn("명령 저장 대기열이 가득 차 이벤트를 버렸습니다: {}", event);
            }
        }
    }

    private void runWriter() {
        List<CommandEvent> batch = new ArrayList<>();
        while (!Thread.currentThread().isInterrupted()) {
            try {
                CommandEvent first = queue.poll(1, TimeUnit.SECONDS);
                if (first == null) {
                    continue;
                }
                batch.clear();
                batch.add(first);
                queue.drainTo(batch, 199);
                List<Command> changed = tx.execute(s -> store(batch));
                for (Command command : changed) {
                    events.publish("COMMAND_UPDATED", command);
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch (RuntimeException e) {
                log.error("명령 상태 저장 실패 ({}건)", batch.size(), e);
            }
        }
    }

    private List<Command> store(List<CommandEvent> batch) {
        List<Command> changed = new ArrayList<>();
        for (CommandEvent e : batch) {
            int rows =
                    switch (e.status()) {
                        case SENT -> repository.markSent(e.id(), e.at());
                        case ACKED -> repository.markAcked(e.id(), e.at());
                        case REQUESTED -> 0;
                        default -> repository.finish(e.id(), e.status(), e.at(), e.reason());
                    };
            if (rows > 0) {
                repository.findById(e.id()).map(this::toDto).ifPresent(changed::add);
            }
        }
        return changed;
    }

    // ───────── 조회 ─────────

    public Command get(UUID id) {
        return tx.execute(
                s ->
                        toDto(
                                repository
                                        .findById(id)
                                        .orElseThrow(
                                                () ->
                                                        new ResponseStatusException(
                                                                HttpStatus.NOT_FOUND,
                                                                "명령(" + id + ")을 찾을 수 없습니다"))));
    }

    /** 이 로봇의 처리 중인 명령 (없으면 빈 값) */
    public Optional<Command> pending(int robot) {
        long robotId = fleet.robotId(robot);
        return tx.execute(
                s ->
                        repository
                                .findFirstByRobotIdAndStatusInOrderByRequestedAtDesc(
                                        robotId, CommandStatus.OPEN)
                                .map(this::toDto));
    }

    /** 명령 이력. 기간이 없으면 최근 24시간, 최신순 */
    public CommandPage list(CommandQuery query) {
        Instant to = query.to() != null ? query.to() : clock.instant();
        Instant from = query.from() != null ? query.from() : to.minus(DEFAULT_RANGE);
        long robotId = query.robotCode() == null ? 0 : fleet.robotId(query.robotCode());
        if (robotId < 0) {
            return new CommandPage(List.of(), query.page(), query.size(), 0, 0);
        }
        Specification<CommandEntity> spec =
                (root, cq, cb) -> {
                    List<Predicate> where = new ArrayList<>();
                    where.add(cb.between(root.get("requestedAt"), from, to));
                    if (!query.statuses().isEmpty()) {
                        where.add(root.get("status").in(query.statuses()));
                    }
                    if (!query.types().isEmpty()) {
                        where.add(root.get("type").in(query.types()));
                    }
                    if (query.target() != null) {
                        where.add(cb.equal(root.get("target"), query.target()));
                    }
                    if (robotId > 0) {
                        where.add(cb.equal(root.get("robotId"), robotId));
                    }
                    return cb.and(where.toArray(Predicate[]::new));
                };
        Page<CommandEntity> page =
                tx.execute(
                        s ->
                                repository.findAll(
                                        spec,
                                        PageRequest.of(
                                                query.page(),
                                                query.size(),
                                                Sort.by(Sort.Order.desc("requestedAt")))));
        return new CommandPage(
                page.getContent().stream().map(this::toDto).toList(),
                page.getNumber(),
                page.getSize(),
                page.getTotalElements(),
                page.getTotalPages());
    }

    private Command toDto(CommandEntity e) {
        Integer latency =
                e.getAckedAt() == null
                        ? null
                        : (int) Duration.between(e.getRequestedAt(), e.getAckedAt()).toMillis();
        return new Command(
                e.getId(),
                e.getTarget(),
                e.getRobotId() == null ? null : fleet.code(e.getRobotId()),
                e.getType(),
                e.getStatus(),
                null,
                e.getRequestedAt(),
                e.getSentAt(),
                e.getAckedAt(),
                e.getCompletedAt(),
                latency,
                e.getFailureReason(),
                e.getIdempotencyKey());
    }

    // ───────── 저장 스레드 수명 ─────────

    @Override
    public void start() {
        // 접수를 받기 전에 정리해야 새 명령을 잘못 닫지 않음
        int closed = tx.execute(s -> repository.failAllOpen(clock.instant(), RESTARTED));
        if (closed > 0) {
            log.info("이전 실행에서 끝나지 않은 명령 {}건을 실패로 닫았습니다", closed);
        }
        Thread thread =
                Thread.ofPlatform().name("command-writer").daemon().unstarted(this::runWriter);
        writer = thread;
        thread.start();
    }

    @Override
    public void stop() {
        Thread thread = writer;
        writer = null;
        if (thread != null) {
            thread.interrupt();
        }
    }

    @Override
    public boolean isRunning() {
        return writer != null;
    }

    /** 명령 목록 조건 */
    public record CommandQuery(
            List<CommandStatus> statuses,
            List<CommandType> types,
            CommandTarget target,
            String robotCode,
            Instant from,
            Instant to,
            int page,
            int size) {

        public CommandQuery {
            statuses = statuses == null ? List.of() : List.copyOf(statuses);
            types = types == null ? List.of() : List.copyOf(types);
        }
    }
}
