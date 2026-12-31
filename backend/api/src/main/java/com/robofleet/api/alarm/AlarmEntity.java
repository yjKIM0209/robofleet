package com.robofleet.api.alarm;

import com.robofleet.sim.engine.AlarmSeverity;
import com.robofleet.sim.engine.AlarmType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * {@code alarms} 행 (V1__init.sql). 응답으로 내보내지 않고 {@link Alarm}으로 바꿉니다. {@code detail}은 JSON 문자열 그대로
 * 두고 서비스가 읽고 씁니다 (관련 로봇 코드 {@code relatedRobots}도 여기에).
 */
@Entity
@Table(name = "alarms")
public class AlarmEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "robot_id", nullable = false)
    private long robotId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private AlarmType type;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private AlarmSeverity severity;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private AlarmStatus status;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private String detail;

    @Column(name = "raised_at", nullable = false)
    private Instant raisedAt;

    @Column(name = "acked_by")
    private Long ackedBy;

    @Column(name = "acked_at")
    private Instant ackedAt;

    @Column(name = "cleared_at")
    private Instant clearedAt;

    protected AlarmEntity() {}

    public AlarmEntity(
            long robotId, AlarmType type, AlarmSeverity severity, String detail, Instant raisedAt) {
        this.robotId = robotId;
        this.type = type;
        this.severity = severity;
        this.status = AlarmStatus.ACTIVE;
        this.detail = detail;
        this.raisedAt = raisedAt;
    }

    public Long getId() {
        return id;
    }

    public long getRobotId() {
        return robotId;
    }

    public AlarmType getType() {
        return type;
    }

    public AlarmSeverity getSeverity() {
        return severity;
    }

    public AlarmStatus getStatus() {
        return status;
    }

    public String getDetail() {
        return detail;
    }

    public Instant getRaisedAt() {
        return raisedAt;
    }

    public Long getAckedBy() {
        return ackedBy;
    }

    public Instant getAckedAt() {
        return ackedAt;
    }

    public Instant getClearedAt() {
        return clearedAt;
    }
}
