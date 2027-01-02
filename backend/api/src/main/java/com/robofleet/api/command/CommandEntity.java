package com.robofleet.api.command;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** {@code robot_commands} 행 (V1 · V2). 응답으로 내보내지 않고 {@link Command}로 바꿉니다. */
@Entity
@Table(name = "robot_commands")
public class CommandEntity {

    @Id private UUID id;

    @Column(name = "idempotency_key", nullable = false, unique = true, length = 64)
    private String idempotencyKey;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 8)
    private CommandTarget target;

    @Column(name = "robot_id")
    private Long robotId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    private CommandType type;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private CommandStatus status;

    @Column(name = "requested_by")
    private Long requestedBy;

    @Column(name = "requested_at", nullable = false)
    private Instant requestedAt;

    @Column(name = "sent_at")
    private Instant sentAt;

    @Column(name = "acked_at")
    private Instant ackedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "failure_reason", length = 200)
    private String failureReason;

    protected CommandEntity() {}

    private CommandEntity(
            UUID id,
            String idempotencyKey,
            long robotId,
            CommandType type,
            CommandStatus status,
            Instant requestedAt) {
        this.id = id;
        this.idempotencyKey = idempotencyKey;
        this.target = CommandTarget.ROBOT;
        this.robotId = robotId;
        this.type = type;
        this.status = status;
        this.requestedAt = requestedAt;
    }

    /** 접수한 개별 로봇 명령 */
    static CommandEntity requested(
            UUID id, String key, long robotId, CommandType type, Instant now) {
        return new CommandEntity(id, key, robotId, type, CommandStatus.REQUESTED, now);
    }

    /** 접수하자마자 거부한 개별 로봇 명령 (이력에는 남김) */
    static CommandEntity rejected(
            UUID id, String key, long robotId, CommandType type, Instant now, String reason) {
        CommandEntity e = new CommandEntity(id, key, robotId, type, CommandStatus.REJECTED, now);
        e.completedAt = now;
        e.failureReason = reason;
        return e;
    }

    public UUID getId() {
        return id;
    }

    public String getIdempotencyKey() {
        return idempotencyKey;
    }

    public CommandTarget getTarget() {
        return target;
    }

    public Long getRobotId() {
        return robotId;
    }

    public CommandType getType() {
        return type;
    }

    public CommandStatus getStatus() {
        return status;
    }

    public Long getRequestedBy() {
        return requestedBy;
    }

    public Instant getRequestedAt() {
        return requestedAt;
    }

    public Instant getSentAt() {
        return sentAt;
    }

    public Instant getAckedAt() {
        return ackedAt;
    }

    public Instant getCompletedAt() {
        return completedAt;
    }

    public String getFailureReason() {
        return failureReason;
    }
}
