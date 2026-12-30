package com.robofleet.sim.map;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class WarehouseMapGeneratorTest {

    private static final Path GOLDEN = Path.of("..", "..", "protocol", "maps", "warehouse-v1.json");

    private final WarehouseMap map = WarehouseMapGenerator.generate();

    @Test
    void 크기와_개수가_설계서와_같다() {
        assertThat(map.width()).isEqualTo(60);
        assertThat(map.height()).isEqualTo(40);
        assertThat(map.nodes()).hasSize(2_400);
        for (int i = 0; i < map.nodes().size(); i++) {
            assertThat(map.nodes().get(i).id()).isEqualTo(i);
        }
        assertThat(count(NodeType.STATION_PICK)).isEqualTo(15L);
        assertThat(count(NodeType.STATION_DROP)).isEqualTo(15L);
        assertThat(count(NodeType.CHARGER)).isEqualTo(40L);
        assertThat(map.stations()).hasSize(30);
        assertThat(map.chargers()).hasSize(40);
        assertThat(map.zones()).hasSize(24);
        assertThat(map.aisleColumns()).hasSize(7);
        assertThat(map.passThroughColumns()).hasSize(6);
        assertThat(count(NodeType.RACK)).isEqualTo(1_176L);
        assertThat(map.nodes().stream().filter(MapNode::parkable).count()).isEqualTo(1_032L);
    }

    @Test
    void 선반_칸에_닿는_엣지만_UNDER_RACK이다() {
        for (MapEdge e : map.edges()) {
            boolean touchesRack =
                    map.node(e.from()).type() == NodeType.RACK
                            || map.node(e.to()).type() == NodeType.RACK;
            assertThat(e.kind() == EdgeKind.UNDER_RACK).isEqualTo(touchesRack);
        }
    }

    @Test
    void 통과_전용_열의_선반은_주차할_수_없다() {
        for (int col : map.passThroughColumns()) {
            for (int row = 0; row < map.height(); row++) {
                MapNode n = map.node(map.idOf(row, col));
                if (n.type() == NodeType.RACK) {
                    assertThat(n.parkable()).isFalse();
                }
            }
        }
    }

    @Test
    void 외곽_순환로는_반시계_방향이다() {
        // 화면 기준(y 아래쪽 증가): 위쪽 줄은 왼쪽으로, 왼쪽 열은 아래로, 아래쪽 줄은 오른쪽으로, 오른쪽 열은 위로
        assertOneway(map.idOf(1, 21), map.idOf(1, 20));
        assertOneway(map.idOf(20, 1), map.idOf(21, 1));
        assertOneway(map.idOf(38, 20), map.idOf(38, 21));
        assertOneway(map.idOf(21, 58), map.idOf(20, 58));
    }

    @Test
    void 안쪽_통로는_일방통행이고_방향이_번갈아_바뀐다() {
        assertOneway(map.idOf(2, 31), map.idOf(2, 30)); // 첫 가로 통로: 왼쪽
        assertOneway(map.idOf(5, 30), map.idOf(5, 31)); // 둘째 가로 통로: 오른쪽
        assertOneway(map.idOf(4, 2), map.idOf(3, 2)); // 첫 세로 통로: 위
        assertOneway(map.idOf(3, 12), map.idOf(4, 12)); // 둘째 세로 통로: 아래
    }

    @Test
    void 빈_로봇은_어디서든_모든_스테이션_충전소_주차_칸에_갈_수_있다() {
        List<List<Integer>> out = adjacency(false);
        for (MapNode start : map.nodes()) {
            if (start.type().isPocket()) {
                continue;
            }
            boolean[] reached = reach(out, start.id());
            for (MapNode n : map.nodes()) {
                if (n.type().isPocket() || n.parkable()) {
                    assertThat(reached[n.id()])
                            .as("빈 로봇 %d → %d 도달 불가", start.id(), n.id())
                            .isTrue();
                }
            }
        }
    }

    @Test
    void 짐_실은_로봇은_선반_밑을_쓰지_않고_모든_피킹에서_모든_하역으로_갈_수_있다() {
        List<List<Integer>> out = adjacency(true);
        for (Station pick : map.stations()) {
            if (pick.type() != NodeType.STATION_PICK) {
                continue;
            }
            boolean[] reached = reach(out, pick.node());
            for (Station drop : map.stations()) {
                if (drop.type() == NodeType.STATION_DROP) {
                    assertThat(reached[drop.node()])
                            .as("짐 실은 로봇 %s → %s 도달 불가", pick.code(), drop.code())
                            .isTrue();
                }
            }
        }
    }

    @Test
    void 생성_결과가_골든_JSON과_같다() throws IOException {
        String golden = Files.readString(GOLDEN, StandardCharsets.UTF_8);
        assertThat(MapJson.write(map))
                .as("맵 규칙이 바뀌었으면 :sim-core:exportMap 으로 골든 파일을 다시 만드세요")
                .isEqualTo(golden);
    }

    private long count(NodeType type) {
        return map.nodes().stream().filter(n -> n.type() == type).count();
    }

    private void assertOneway(int from, int to) {
        MapEdge edge =
                map.edges().stream()
                        .filter(
                                e ->
                                        (e.from() == from && e.to() == to)
                                                || (e.from() == to && e.to() == from))
                        .findFirst()
                        .orElseThrow();
        assertThat(edge.oneway()).as("엣지 %d-%d는 일방통행이어야 함", from, to).isTrue();
        assertThat(edge.from()).as("엣지 %d-%d 방향", from, to).isEqualTo(from);
    }

    /** 엣지 → 진행 가능한 이웃 목록. 짐을 실었으면 선반 칸으로 들어갈 수 없습니다. */
    private List<List<Integer>> adjacency(boolean loaded) {
        List<List<Integer>> out = new ArrayList<>();
        for (int i = 0; i < map.nodes().size(); i++) {
            out.add(new ArrayList<>());
        }
        for (MapEdge e : map.edges()) {
            if (!(loaded && map.node(e.to()).type() == NodeType.RACK)) {
                out.get(e.from()).add(e.to());
            }
            if (!e.oneway() && !(loaded && map.node(e.from()).type() == NodeType.RACK)) {
                out.get(e.to()).add(e.from());
            }
        }
        return out;
    }

    /** 너비 우선 탐색. 포켓 칸(스테이션 · 충전소)은 목적지로만 도달하고 지나가지 않습니다. */
    private boolean[] reach(List<List<Integer>> out, int start) {
        boolean[] seen = new boolean[map.nodes().size()];
        ArrayDeque<Integer> queue = new ArrayDeque<>();
        seen[start] = true;
        queue.add(start);
        while (!queue.isEmpty()) {
            int u = queue.poll();
            if (u != start && map.node(u).type().isPocket()) {
                continue;
            }
            for (int v : out.get(u)) {
                if (!seen[v]) {
                    seen[v] = true;
                    queue.add(v);
                }
            }
        }
        return seen;
    }
}
