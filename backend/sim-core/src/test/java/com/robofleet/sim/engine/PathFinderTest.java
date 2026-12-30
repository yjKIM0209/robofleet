package com.robofleet.sim.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.sim.map.NodeType;
import com.robofleet.sim.map.Station;
import com.robofleet.sim.map.WarehouseMap;
import com.robofleet.sim.map.WarehouseMapGenerator;
import java.util.List;
import org.junit.jupiter.api.Test;

class PathFinderTest {

    private final WarehouseMap map = WarehouseMapGenerator.generate();
    private final TrafficRules rules = new TrafficRules(map);
    private final PathFinder paths = new PathFinder(rules, map.nodes().size());
    private final boolean[] none = new boolean[map.nodes().size()];

    private List<Station> of(NodeType type) {
        return map.stations().stream().filter(s -> s.type() == type).toList();
    }

    /** 경로의 모든 걸음이 규칙에 맞고, 포켓 칸은 마지막(목적지)에만 있다 */
    private void assertLegal(int from, int[] route, boolean loaded) {
        int at = from;
        for (int i = 0; i < route.length; i++) {
            assertThat(rules.canMove(at, route[i], loaded)).as("%d -> %d", at, route[i]).isTrue();
            if (i < route.length - 1) {
                assertThat(rules.isPocket(route[i])).isFalse();
            }
            at = route[i];
        }
    }

    @Test
    void 짐_실은_로봇은_모든_피킹에서_모든_하역까지_선반_없이_간다() {
        for (Station p : of(NodeType.STATION_PICK)) {
            for (Station d : of(NodeType.STATION_DROP)) {
                int target = d.node();
                int[] route =
                        paths.find(p.node(), true, k -> k == target, k -> k == target, -1, none);
                assertThat(route).as("%s -> %s", p.code(), d.code()).isNotNull();
                assertThat(route[route.length - 1]).isEqualTo(target);
                assertLegal(p.node(), route, true);
                for (int cell : route) {
                    assertThat(rules.isRack(cell)).isFalse();
                }
            }
        }
    }

    @Test
    void 빈_로봇은_선반_밑_지름길로_더_짧거나_같게_간다() {
        int from = of(NodeType.STATION_DROP).get(7).node();
        int target = of(NodeType.STATION_PICK).get(7).node();
        int[] empty = paths.find(from, false, k -> k == target, k -> k == target, -1, none);
        int[] loaded = paths.find(from, true, k -> k == target, k -> k == target, -1, none);
        assertLegal(from, empty, false);
        assertThat(empty.length).isLessThanOrEqualTo(loaded.length);
    }

    @Test
    void 피할_칸과_멈춘_로봇_칸은_지나지_않고_가장_가까운_빈_선반을_찾는다() {
        int from = of(NodeType.STATION_PICK).get(3).node();
        int target = of(NodeType.STATION_DROP).get(3).node();
        int[] first = paths.find(from, true, k -> k == target, k -> k == target, -1, none);
        int avoid = first[first.length / 2];
        int[] detour = paths.find(from, true, k -> k == target, k -> k == target, avoid, none);
        for (int cell : detour) {
            assertThat(cell).isNotEqualTo(avoid);
        }
        boolean[] blocked = new boolean[map.nodes().size()];
        blocked[first[2]] = true;
        int[] around = paths.find(from, true, k -> k == target, k -> k == target, -1, blocked);
        for (int cell : around) {
            assertThat(cell).isNotEqualTo(first[2]);
        }
        int[] park = paths.find(from, false, rules::isParkable, k -> false, -1, none);
        assertThat(rules.isParkable(park[park.length - 1])).isTrue();
        assertLegal(from, park, false);
    }
}
