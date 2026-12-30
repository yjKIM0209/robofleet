package com.robofleet.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/** Flyway V1 스키마(설계서 10장)가 실제 PostgreSQL에 적용되는지 확인합니다. 각 테스트는 끝나면 되돌립니다. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class SchemaMigrationTest {

    private static final Path MAP_JSON =
            Path.of("..", "..", "protocol", "maps", "warehouse-v1.json");

    @Autowired private JdbcTemplate jdbc;

    @Test
    void Flyway_V1이_적용되어_테이블이_모두_있다() {
        List<String> tables =
                jdbc.queryForList(
                        "select table_name from information_schema.tables"
                                + " where table_schema = 'public'"
                                + " and table_name <> 'flyway_schema_history'"
                                + " order by table_name",
                        String.class);
        assertThat(tables)
                .containsExactly(
                        "alarms",
                        "mission_events",
                        "missions",
                        "robot_commands",
                        "robots",
                        "users",
                        "warehouse_maps");
        Integer applied =
                jdbc.queryForObject(
                        "select count(*) from flyway_schema_history where version = '1' and"
                                + " success",
                        Integer.class);
        assertThat(applied).isEqualTo(1);
    }

    @Test
    void 맵_JSON을_jsonb로_저장하고_읽는다() throws IOException {
        String graph = Files.readString(MAP_JSON, StandardCharsets.UTF_8);
        jdbc.update(
                "insert into warehouse_maps (name, version, graph) values (?, ?, ?::jsonb)",
                "test-map",
                1,
                graph);
        Integer nodes =
                jdbc.queryForObject(
                        "select jsonb_array_length(graph -> 'nodes') from warehouse_maps"
                                + " where name = 'test-map'",
                        Integer.class);
        assertThat(nodes).isEqualTo(2_400);
    }

    @Test
    void 개별_명령에는_로봇이_있어야_한다() {
        String sql =
                "insert into robot_commands (id, idempotency_key, target, robot_id, type, status)"
                        + " values (gen_random_uuid(), 'k-robot', 'ROBOT', null,"
                        + " 'PAUSE', 'REQUESTED')";
        assertThatThrownBy(() -> jdbc.update(sql))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void 사용자_역할은_정해진_값만_받는다() {
        assertThatThrownBy(
                        () ->
                                jdbc.update(
                                        "insert into users (username, password_hash, role)"
                                                + " values ('tester', 'x', 'ROOT')"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
