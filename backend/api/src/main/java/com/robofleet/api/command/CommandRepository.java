package com.robofleet.api.command;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** 명령 저장소. 상태 전이는 "앞 단계일 때만" 조건부 UPDATE 한 번으로 해 순서가 뒤바뀌거나 겹쳐도 되돌아가지 않습니다. */
public interface CommandRepository
        extends JpaRepository<CommandEntity, UUID>, JpaSpecificationExecutor<CommandEntity> {

    Optional<CommandEntity> findByIdempotencyKey(String idempotencyKey);

    Optional<CommandEntity> findFirstByRobotIdAndStatusInOrderByRequestedAtDesc(
            long robotId, Collection<CommandStatus> statuses);

    List<CommandEntity> findTop5ByRobotIdOrderByRequestedAtDesc(long robotId);

    /** REQUESTED → SENT */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(
            """
            update CommandEntity c
            set c.status = com.robofleet.api.command.CommandStatus.SENT, c.sentAt = :at
            where c.id = :id and c.status = com.robofleet.api.command.CommandStatus.REQUESTED
            """)
    int markSent(@Param("id") UUID id, @Param("at") Instant at);

    /** SENT → ACKED */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(
            """
            update CommandEntity c
            set c.status = com.robofleet.api.command.CommandStatus.ACKED, c.ackedAt = :at
            where c.id = :id and c.status = com.robofleet.api.command.CommandStatus.SENT
            """)
    int markAcked(@Param("id") UUID id, @Param("at") Instant at);

    /** 끝: REQUESTED · SENT · ACKED → DONE · FAILED · TIMEOUT · REJECTED */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(
            """
            update CommandEntity c
            set c.status = :status, c.completedAt = :at, c.failureReason = :reason
            where c.id = :id and c.status in (
                com.robofleet.api.command.CommandStatus.REQUESTED,
                com.robofleet.api.command.CommandStatus.SENT,
                com.robofleet.api.command.CommandStatus.ACKED)
            """)
    int finish(
            @Param("id") UUID id,
            @Param("status") CommandStatus status,
            @Param("at") Instant at,
            @Param("reason") String reason);

    /** 서버가 다시 시작하면 시뮬레이터도 새로 시작하므로, 이전 실행에서 끝나지 않은 명령은 실패로 닫습니다 */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(
            """
            update CommandEntity c
            set c.status = com.robofleet.api.command.CommandStatus.FAILED, c.completedAt = :at,
                c.failureReason = :reason
            where c.status in (
                com.robofleet.api.command.CommandStatus.REQUESTED,
                com.robofleet.api.command.CommandStatus.SENT,
                com.robofleet.api.command.CommandStatus.ACKED)
            """)
    int failAllOpen(@Param("at") Instant at, @Param("reason") String reason);
}
