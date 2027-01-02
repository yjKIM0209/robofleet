package com.robofleet.api.alarm;

import com.robofleet.api.realtime.EventPublisher;
import com.robofleet.api.robot.FleetDirectory;
import com.robofleet.api.robot.RobotCodes;
import com.robofleet.api.sim.SimEventListener;
import com.robofleet.sim.engine.AlarmEvent;
import com.robofleet.sim.engine.AlarmSeverity;
import com.robofleet.sim.engine.AlarmType;
import com.robofleet.sim.engine.SimAlarm;
import jakarta.persistence.criteria.Predicate;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 알람 저장 · 알림 · 조회 · 확인 (설계서 6-3 · 7-2).
 *
 * <ul>
 *   <li>틱 스레드는 {@link #onAlarmEvents}로 대기열에 넣기만 합니다. 전용 스레드({@code alarm-writer})가 꺼내 묶어서 저장하고, 커밋한
 *       뒤 {@code ALARM_RAISED} · {@code ALARM_UPDATED}를 발행합니다.
 *   <li>시뮬레이터 키 → DB id 표는 저장 스레드만 씁니다. 서버가 다시 시작하면 이전 실행의 열린 알람은 모두 해소합니다.
 *   <li>확인(Ack)과 해소는 조건부 UPDATE라 동시에 일어나도 서로 덮어쓰지 않습니다.
 * </ul>
 */
@Service
public class AlarmService implements SimEventListener, SmartLifecycle {

    /** 저장 대기열 상한. 넘으면 버리고 경고 (정상이면 몇 건 수준) */
    static final int QUEUE_LIMIT = 10_000;

    /** 한 번에 묶어 저장하는 최대 건수 */
    static final int BATCH = 200;

    /** 목록 기본 조회 기간 (설계서 7-1: 이력 기본 24시간) */
    static final Duration DEFAULT_RANGE = Duration.ofHours(24);

    private static final Logger log = LoggerFactory.getLogger(AlarmService.class);
    private static final String RELATED = "relatedRobots";
    private static final TypeReference<LinkedHashMap<String, Object>> MAP =
            new TypeReference<>() {};

    private final AlarmRepository repository;
    private final FleetDirectory fleet;
    private final EventPublisher events;
    private final JsonMapper json;
    private final Clock clock;
    private final TransactionTemplate tx;
    private final BlockingQueue<AlarmEvent> queue = new LinkedBlockingQueue<>(QUEUE_LIMIT);

    /** 시뮬레이터 키 → alarms.id (저장 스레드만 씀) */
    private final Map<String, Long> openIds = new HashMap<>();

    private volatile Thread writer;
    private long droppedWarnAtMs;

    public AlarmService(
            AlarmRepository repository,
            FleetDirectory fleet,
            EventPublisher events,
            JsonMapper json,
            Clock clock,
            TransactionTemplate tx) {
        this.repository = repository;
        this.fleet = fleet;
        this.events = events;
        this.json = json;
        this.clock = clock;
        this.tx = tx;
    }

    // ───────── 시뮬레이터 → DB ─────────

    /** 틱 스레드: 대기열에 넣기만 합니다. */
    @Override
    public void onAlarmEvents(List<AlarmEvent> batch) {
        for (AlarmEvent event : batch) {
            if (!queue.offer(event)) {
                long now = clock.millis();
                if (now >= droppedWarnAtMs) {
                    droppedWarnAtMs = now + 10_000;
                    log.warn("알람 저장 대기열이 가득 차 이벤트를 버렸습니다 ({}건 대기)", queue.size());
                }
            }
        }
    }

    private void runWriter() {
        int cleared = tx.execute(status -> repository.clearAllOpen(clock.instant()));
        if (cleared > 0) {
            log.info("이전 실행에서 열려 있던 알람 {}건을 해소로 바꿨습니다", cleared);
        }
        List<AlarmEvent> batch = new ArrayList<>(BATCH);
        while (!Thread.currentThread().isInterrupted()) {
            try {
                AlarmEvent first = queue.poll(1, TimeUnit.SECONDS);
                if (first == null) {
                    continue;
                }
                batch.clear();
                batch.add(first);
                queue.drainTo(batch, BATCH - 1);
                List<Notice> notices = tx.execute(status -> store(batch));
                for (Notice notice : notices) {
                    events.publish(notice.type(), notice.alarm());
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch (RuntimeException e) {
                // 한 묶음이 실패해도 저장 스레드는 계속 돕니다 (그 묶음은 잃음)
                log.error("알람 저장 실패 ({}건)", batch.size(), e);
            }
        }
    }

    /** 저장한 뒤 보낼 WebSocket 이벤트 */
    private record Notice(String type, Alarm alarm) {}

    private List<Notice> store(List<AlarmEvent> batch) {
        List<Notice> notices = new ArrayList<>();
        Instant now = clock.instant();
        for (AlarmEvent event : batch) {
            SimAlarm alarm = event.alarm();
            switch (event.kind()) {
                case RAISED -> {
                    AlarmEntity saved =
                            repository.save(
                                    new AlarmEntity(
                                            fleet.robotId(alarm.robot()),
                                            alarm.type(),
                                            alarm.severity(),
                                            detailJson(alarm),
                                            now));
                    openIds.put(alarm.key(), saved.getId());
                    notices.add(new Notice("ALARM_RAISED", toDto(saved)));
                }
                case UPDATED -> {
                    Long id = openIds.get(alarm.key());
                    if (id != null
                            && repository.updateSeverity(id, alarm.severity(), detailJson(alarm))
                                    > 0) {
                        repository
                                .findById(id)
                                .ifPresent(e -> notices.add(new Notice("ALARM_UPDATED", toDto(e))));
                    }
                }
                case CLEARED -> {
                    Long id = openIds.remove(alarm.key());
                    if (id != null && repository.clear(id, now) > 0) {
                        repository
                                .findById(id)
                                .ifPresent(e -> notices.add(new Notice("ALARM_UPDATED", toDto(e))));
                    }
                }
            }
        }
        return notices;
    }

    private String detailJson(SimAlarm alarm) {
        Map<String, Object> detail = new LinkedHashMap<>();
        List<String> related = new ArrayList<>();
        for (int robot : alarm.related()) {
            related.add(RobotCodes.code(robot));
        }
        detail.put(RELATED, related);
        detail.putAll(alarm.detail());
        return json.writeValueAsString(detail);
    }

    // ───────── API ─────────

    /** 알람 확인: ACTIVE → ACKED. 없으면 404, 이미 확인 · 해소됐으면 409. */
    public Alarm ack(long id) {
        Alarm alarm =
                tx.execute(
                        status -> {
                            int changed = repository.ack(id, clock.instant(), null);
                            AlarmEntity entity =
                                    repository.findById(id).orElseThrow(() -> notFound(id));
                            if (changed == 0) {
                                throw new ResponseStatusException(
                                        HttpStatus.CONFLICT,
                                        "알람(id " + id + ")은 이미 " + entity.getStatus() + " 상태입니다");
                            }
                            return toDto(entity);
                        });
        events.publish("ALARM_UPDATED", alarm);
        return alarm;
    }

    /** 이 로봇의 최근 알람 (최신순, 해소된 것 포함) */
    public List<Alarm> recent(long robotId, int limit) {
        return tx.execute(
                status ->
                        repository
                                .findByRobotIdOrderByRaisedAtDescIdDesc(
                                        robotId, PageRequest.of(0, limit))
                                .stream()
                                .map(this::toDto)
                                .toList());
    }

    public Alarm get(long id) {
        return tx.execute(status -> toDto(repository.findById(id).orElseThrow(() -> notFound(id))));
    }

    /** 상태 필터가 열린 상태(ACTIVE · ACKED)만으로 되어 있는지 */
    static boolean openOnly(List<AlarmStatus> statuses) {
        return !statuses.isEmpty() && !statuses.contains(AlarmStatus.CLEARED);
    }

    /**
     * 알람 목록. 기간이 없으면 최근 24시간, 정렬이 없으면 심각도 → 최신순. 단, 열린 알람만(ACTIVE · ACKED) 찾을 때는 기간이 없으면 시작 시각을 두지
     * 않습니다 — 알람 콘솔이 하루 넘게 켜져 있는 알람을 놓치지 않게 (열린 알람은 많아야 수십 건).
     */
    public AlarmPage list(AlarmQuery query) {
        Instant to = query.to() != null ? query.to() : clock.instant();
        Instant from =
                query.from() != null
                        ? query.from()
                        : openOnly(query.statuses()) ? Instant.EPOCH : to.minus(DEFAULT_RANGE);
        long robotId = query.robotCode() == null ? 0 : fleet.robotId(query.robotCode());
        if (robotId < 0) {
            return new AlarmPage(List.of(), query.page(), query.size(), 0, 0);
        }
        Specification<AlarmEntity> spec =
                (root, cq, cb) -> {
                    List<Predicate> where = new ArrayList<>();
                    where.add(cb.between(root.get("raisedAt"), from, to));
                    if (!query.statuses().isEmpty()) {
                        where.add(root.get("status").in(query.statuses()));
                    }
                    if (!query.severities().isEmpty()) {
                        where.add(root.get("severity").in(query.severities()));
                    }
                    if (!query.types().isEmpty()) {
                        where.add(root.get("type").in(query.types()));
                    }
                    if (robotId > 0) {
                        where.add(cb.equal(root.get("robotId"), robotId));
                    }
                    return cb.and(where.toArray(Predicate[]::new));
                };
        Page<AlarmEntity> page =
                tx.execute(
                        status ->
                                repository.findAll(
                                        spec,
                                        PageRequest.of(query.page(), query.size(), query.sort())));
        return new AlarmPage(
                page.getContent().stream().map(this::toDto).toList(),
                page.getNumber(),
                page.getSize(),
                page.getTotalElements(),
                page.getTotalPages());
    }

    /** 기본 정렬: 심각도(CRITICAL → MINOR) → 최신순. 심각도 이름 순서가 곧 심각한 순서입니다 */
    static Sort defaultSort() {
        return Sort.by(Sort.Order.asc("severity"), Sort.Order.desc("raisedAt"));
    }

    private Alarm toDto(AlarmEntity e) {
        Map<String, Object> detail =
                e.getDetail() == null ? new LinkedHashMap<>() : json.readValue(e.getDetail(), MAP);
        Object relatedValue = detail.remove(RELATED);
        List<String> related = new ArrayList<>();
        if (relatedValue instanceof List<?> list) {
            for (Object code : list) {
                related.add(String.valueOf(code));
            }
        }
        String code = fleet.code(e.getRobotId());
        if (related.isEmpty()) {
            related.add(code);
        }
        return new Alarm(
                e.getId(),
                e.getType(),
                e.getSeverity(),
                e.getStatus(),
                code,
                related,
                detail,
                e.getRaisedAt(),
                null,
                e.getAckedAt(),
                e.getClearedAt());
    }

    private static ResponseStatusException notFound(long id) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "알람(id " + id + ")을 찾을 수 없습니다");
    }

    // ───────── 저장 스레드 수명 ─────────

    @Override
    public void start() {
        Thread thread =
                Thread.ofPlatform().name("alarm-writer").daemon().unstarted(this::runWriter);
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

    /** 알람 목록 조건 */
    public record AlarmQuery(
            List<AlarmStatus> statuses,
            List<AlarmSeverity> severities,
            List<AlarmType> types,
            String robotCode,
            Instant from,
            Instant to,
            int page,
            int size,
            Sort sort) {

        public AlarmQuery {
            statuses = statuses == null ? List.of() : List.copyOf(statuses);
            severities = severities == null ? List.of() : List.copyOf(severities);
            types = types == null ? List.of() : List.copyOf(types);
        }
    }
}
