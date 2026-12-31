package com.robofleet.api.robot;

import com.robofleet.api.sim.SimProperties;
import com.robofleet.sim.map.MapJson;
import com.robofleet.sim.map.WarehouseMap;
import com.robofleet.sim.map.WarehouseMapGenerator;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 맵 · 로봇 시드와 로봇 번호 → DB id 대응 (설계서 10장). 알람 · 명령 · 미션 행은 {@code robots.id}를 참조하므로 시뮬레이터가 돌기 전에 행이
 * 있어야 합니다.
 *
 * <ul>
 *   <li>시작할 때 현재 맵(이름 · 버전)이 없으면 넣고, {@code AMR-0001}부터 설정한 로봇 수만큼 없는 로봇을 넣습니다. 지우지 않습니다(이력이 참조).
 *   <li>로봇 코드는 번호로 정해지므로({@link RobotCodes}) 번호 → id 표만 메모리에 둡니다.
 * </ul>
 */
@Service
public class FleetDirectory implements InitializingBean {

    /** 로봇 모델 (설계서 6장, 화면설계서 기체 정보) */
    static final String MODEL = "AMR-S200";

    private static final Logger log = LoggerFactory.getLogger(FleetDirectory.class);

    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final int robotCount;
    private volatile long[] idsByIndex = new long[0];
    private volatile Map<Long, String> codesById = Map.of();
    private volatile long mapId;

    public FleetDirectory(JdbcTemplate jdbc, TransactionTemplate tx, SimProperties sim) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.robotCount = sim.robotCount();
    }

    @Override
    public void afterPropertiesSet() {
        tx.executeWithoutResult(status -> seed(WarehouseMapGenerator.generate()));
    }

    private void seed(WarehouseMap map) {
        jdbc.update(
                "INSERT INTO warehouse_maps (name, version, graph) VALUES (?, ?, ?::jsonb)"
                        + " ON CONFLICT (name, version) DO NOTHING",
                map.name(),
                map.version(),
                MapJson.write(map));
        Long id =
                jdbc.queryForObject(
                        "SELECT id FROM warehouse_maps WHERE name = ? AND version = ?",
                        Long.class,
                        map.name(),
                        map.version());
        mapId = id == null ? 0 : id;
        Set<String> existing =
                new HashSet<>(jdbc.queryForList("SELECT code FROM robots", String.class));
        List<Object[]> missing = new ArrayList<>();
        for (int i = 0; i < robotCount; i++) {
            String code = RobotCodes.code(i);
            if (!existing.contains(code)) {
                missing.add(new Object[] {code, mapId, MODEL});
            }
        }
        jdbc.batchUpdate("INSERT INTO robots (code, map_id, model) VALUES (?, ?, ?)", missing);
        long[] ids = new long[robotCount];
        Map<Long, String> codes = new HashMap<>();
        jdbc.query(
                "SELECT id, code FROM robots",
                rs -> {
                    String code = rs.getString("code");
                    codes.put(rs.getLong("id"), code);
                    int index = RobotCodes.index(code);
                    if (index >= 0 && index < ids.length) {
                        ids[index] = rs.getLong("id");
                    }
                });
        idsByIndex = ids;
        codesById = Map.copyOf(codes);
        log.info(
                "맵 '{}' v{} · 로봇 {}대 준비 (새로 넣은 로봇 {}대)",
                map.name(),
                map.version(),
                robotCount,
                missing.size());
    }

    /** 로봇 번호 → robots.id */
    public long robotId(int index) {
        return idsByIndex[index];
    }

    /** robots.id → 로봇 코드 (지금 로봇 수 밖의 예전 로봇도 포함) */
    public String code(long robotId) {
        return codesById.getOrDefault(robotId, "?");
    }

    /** 로봇 코드 → robots.id, 없으면 -1 */
    public long robotId(String code) {
        int index = RobotCodes.index(code);
        long[] ids = idsByIndex;
        return index >= 0 && index < ids.length ? ids[index] : -1;
    }

    public long mapId() {
        return mapId;
    }

    public int robotCount() {
        return idsByIndex.length;
    }
}
