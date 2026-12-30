package com.robofleet.sim.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.robofleet.sim.map.EdgeKind;
import com.robofleet.sim.map.MapEdge;
import com.robofleet.sim.map.NodeType;
import com.robofleet.sim.map.WarehouseMap;
import com.robofleet.sim.map.WarehouseMapGenerator;
import org.junit.jupiter.api.Test;

class TrafficRulesTest {

    private final WarehouseMap map = WarehouseMapGenerator.generate();
    private final TrafficRules rules = new TrafficRules(map);

    @Test
    void 일방통행_엣지는_정방향으로만_지난다() {
        MapEdge oneway =
                map.edges().stream()
                        .filter(e -> e.oneway() && e.kind() == EdgeKind.AISLE)
                        .findFirst()
                        .orElseThrow();
        assertThat(rules.canMove(oneway.from(), oneway.to(), false)).isTrue();
        assertThat(rules.canMove(oneway.to(), oneway.from(), false)).isFalse();
    }

    @Test
    void 짐_실은_로봇은_선반_칸에_못_들어가고_빈_로봇은_지난다() {
        MapEdge under =
                map.edges().stream()
                        .filter(e -> e.kind() == EdgeKind.UNDER_RACK)
                        .filter(e -> map.node(e.to()).type() == NodeType.RACK)
                        .filter(e -> map.node(e.from()).type() == NodeType.AISLE)
                        .findFirst()
                        .orElseThrow();
        assertThat(rules.canMove(under.from(), under.to(), false)).isTrue();
        assertThat(rules.canMove(under.from(), under.to(), true)).isFalse();
        assertThat(rules.canMove(under.to(), under.from(), false)).isTrue();
    }

    @Test
    void 이웃은_맞닿은_칸뿐이고_주차_가능_칸은_통과_전용_열이_아니다() {
        for (int u = 0; u < map.nodes().size(); u++) {
            for (int v : rules.neighbors(u)) {
                double d =
                        Math.abs(map.node(u).x() - map.node(v).x())
                                + Math.abs(map.node(u).y() - map.node(v).y());
                assertThat(d).isEqualTo(1.0);
            }
            if (rules.isParkable(u)) {
                assertThat(map.passThroughColumns().contains(u % map.width())).isFalse();
            }
        }
    }
}
