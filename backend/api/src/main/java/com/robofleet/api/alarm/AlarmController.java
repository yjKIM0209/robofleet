package com.robofleet.api.alarm;

import com.robofleet.sim.engine.AlarmSeverity;
import com.robofleet.sim.engine.AlarmType;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** 알람 API (protocol/openapi-v1.yaml {@code alarms}). 확인(ack)의 OPERATOR 권한 검사는 로그인 기능에서 붙입니다. */
@RestController
@RequestMapping("/api/v1/alarms")
@Tag(name = "alarms")
public class AlarmController {

    /** 정렬할 수 있는 필드 */
    static final Set<String> SORTABLE = Set.of("raisedAt", "severity");

    private final AlarmService alarms;

    public AlarmController(AlarmService alarms) {
        this.alarms = alarms;
    }

    @GetMapping
    @Operation(
            operationId = "listAlarms",
            summary = "알람 목록 · 이력 (보관 30일). 알람 콘솔은 status=ACTIVE&status=ACKED로 부릅니다",
            description =
                    "기간(from)이 없으면 최근 24시간입니다. 단, 열린 알람만(status가 ACTIVE · ACKED뿐) 찾으면 시작 시각 없이 모두"
                            + " 돌려줍니다 — 알람 콘솔이 하루 넘게 켜져 있는 알람을 놓치지 않게.")
    public AlarmPage list(
            @RequestParam(required = false) List<AlarmStatus> status,
            @RequestParam(required = false) List<AlarmSeverity> severity,
            @RequestParam(required = false) List<AlarmType> type,
            @RequestParam(required = false) @Pattern(regexp = "^AMR-[0-9]{4}$") String robotCode,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
                    Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
                    Instant to,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(500) int size,
            @RequestParam(required = false) List<String> sort) {
        return alarms.list(
                new AlarmService.AlarmQuery(
                        status, severity, type, robotCode, from, to, page, size, parseSort(sort)));
    }

    @GetMapping("/{alarmId}")
    @Operation(operationId = "getAlarm", summary = "알람 상세")
    public Alarm get(@PathVariable long alarmId) {
        return alarms.get(alarmId);
    }

    @PostMapping("/{alarmId}/ack")
    @Operation(operationId = "ackAlarm", summary = "알람 확인 (ACTIVE → ACKED). 이미 확인 · 해소된 알람이면 409")
    public Alarm ack(@PathVariable long alarmId) {
        return alarms.ack(alarmId);
    }

    /** {@code sort=raisedAt,desc&sort=severity} → Sort. 없으면 심각도 → 최신순, 모르는 필드면 400 */
    static Sort parseSort(List<String> values) {
        if (values == null || values.isEmpty()) {
            return AlarmService.defaultSort();
        }
        List<Sort.Order> orders = new ArrayList<>();
        for (String value : values) {
            String[] parts = value.split(",");
            String field = parts[0].trim();
            if (!SORTABLE.contains(field)) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "정렬할 수 없는 필드: " + field + " (raisedAt · severity)");
            }
            boolean desc = parts.length > 1 && parts[1].trim().equalsIgnoreCase("desc");
            orders.add(desc ? Sort.Order.desc(field) : Sort.Order.asc(field));
        }
        return Sort.by(orders);
    }
}
