package com.robofleet.api.alarm;

import com.robofleet.sim.engine.AlarmSeverity;
import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * 알람 저장소. 상태를 바꾸는 쿼리는 조건부 UPDATE 한 번으로 합니다 — 저장 스레드(해소)와 운영자 확인(HTTP)이 같은 행을 동시에 바꿔도 서로의 값을 덮어쓰지
 * 않게.
 */
public interface AlarmRepository
        extends JpaRepository<AlarmEntity, Long>, JpaSpecificationExecutor<AlarmEntity> {

    /** 로봇 상세의 최근 알람 (최신순) */
    List<AlarmEntity> findByRobotIdOrderByRaisedAtDescIdDesc(long robotId, Pageable page);

    /** 확인: ACTIVE일 때만 ACKED로. 바뀐 행 수(0이면 이미 확인 · 해소됐거나 없음) */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(
            """
            update AlarmEntity a
            set a.status = com.robofleet.api.alarm.AlarmStatus.ACKED, a.ackedAt = :now, a.ackedBy = :userId
            where a.id = :id and a.status = com.robofleet.api.alarm.AlarmStatus.ACTIVE
            """)
    int ack(@Param("id") long id, @Param("now") Instant now, @Param("userId") Long userId);

    /** 해소: 아직 해소되지 않았을 때만. 확인 정보(acked_*)는 그대로 둡니다 */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(
            """
            update AlarmEntity a
            set a.status = com.robofleet.api.alarm.AlarmStatus.CLEARED, a.clearedAt = :now
            where a.id = :id and a.status <> com.robofleet.api.alarm.AlarmStatus.CLEARED
            """)
    int clear(@Param("id") long id, @Param("now") Instant now);

    /** 심각도 변경 (배터리 10% 미만 → MAJOR 등) */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(
            """
            update AlarmEntity a
            set a.severity = :severity, a.detail = :detail
            where a.id = :id and a.status <> com.robofleet.api.alarm.AlarmStatus.CLEARED
            """)
    int updateSeverity(
            @Param("id") long id,
            @Param("severity") AlarmSeverity severity,
            @Param("detail") String detail);

    /** 서버가 다시 시작하면 시뮬레이터도 새로 시작하므로, 이전 실행에서 열린 알람은 모두 해소합니다 */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(
            """
            update AlarmEntity a
            set a.status = com.robofleet.api.alarm.AlarmStatus.CLEARED, a.clearedAt = :now
            where a.status <> com.robofleet.api.alarm.AlarmStatus.CLEARED
            """)
    int clearAllOpen(@Param("now") Instant now);
}
