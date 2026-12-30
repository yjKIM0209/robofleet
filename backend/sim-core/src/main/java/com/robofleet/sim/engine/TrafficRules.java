package com.robofleet.sim.engine;

import com.robofleet.sim.map.EdgeKind;
import com.robofleet.sim.map.MapEdge;
import com.robofleet.sim.map.NodeType;
import com.robofleet.sim.map.WarehouseMap;

/**
 * 통행 규칙 (설계서 6-5). 경로 탐색과 규칙 검사가 이 클래스 하나만 씁니다 (docs/guide/backend-sim.md 4장).
 *
 * <ul>
 *   <li>엣지 방향: 일방통행 엣지는 from → to로만 지납니다.
 *   <li>짐 실은 로봇은 선반 칸에 들어가지 않습니다 (빈 로봇만 선반 밑을 지남).
 *   <li>포켓 칸(스테이션 · 충전소)은 목적지일 때만 들어갑니다 — 이 판단은 목적지를 아는 {@link PathFinder}가 합니다.
 * </ul>
 */
public final class TrafficRules {

    private final int width;
    private final NodeType[] type;
    private final boolean[] parkable;

    /** 칸마다 갈 수 있는 이웃 (위 · 아래 · 왼쪽 · 오른쪽 순서, 방향 반영) */
    private final int[][] neighbors;

    public TrafficRules(WarehouseMap map) {
        int n = map.nodes().size();
        this.width = map.width();
        this.type = new NodeType[n];
        this.parkable = new boolean[n];
        for (int i = 0; i < n; i++) {
            type[i] = map.node(i).type();
            parkable[i] = map.node(i).parkable();
        }
        // 방향별 통행 가능 표시: bit0 위, bit1 아래, bit2 왼쪽, bit3 오른쪽
        int[] pass = new int[n];
        for (MapEdge e : map.edges()) {
            pass[e.from()] |= dirBit(e.from(), e.to());
            if (!e.oneway()) {
                pass[e.to()] |= dirBit(e.to(), e.from());
            }
            if (e.kind() == EdgeKind.UNDER_RACK
                    && type[e.from()] != NodeType.RACK
                    && type[e.to()] != NodeType.RACK) {
                throw new IllegalArgumentException("선반 칸에 닿지 않는 UNDER_RACK 엣지: " + e);
            }
        }
        this.neighbors = new int[n][];
        int[] deltas = {-width, width, -1, 1};
        for (int u = 0; u < n; u++) {
            int count = Integer.bitCount(pass[u]);
            int[] out = new int[count];
            int k = 0;
            for (int d = 0; d < 4; d++) {
                if ((pass[u] & (1 << d)) != 0) {
                    out[k++] = u + deltas[d];
                }
            }
            neighbors[u] = out;
        }
    }

    /** u에서 엣지 방향상 갈 수 있는 이웃 칸 (짐 · 포켓 조건은 따로 확인). */
    public int[] neighbors(int u) {
        return neighbors[u];
    }

    /** u → v 이동이 규칙상 가능한지 (엣지 방향 + 짐 실은 로봇의 선반 진입 금지). 포켓 진입은 목적지 여부로 따로 판단합니다. */
    public boolean canMove(int u, int v, boolean loaded) {
        if (loaded && type[v] == NodeType.RACK) {
            return false;
        }
        for (int w : neighbors[u]) {
            if (w == v) {
                return true;
            }
        }
        return false;
    }

    public boolean isRack(int v) {
        return type[v] == NodeType.RACK;
    }

    /** 주차할 수 있는 선반 칸 (통과 전용 열 제외) */
    public boolean isParkable(int v) {
        return type[v] == NodeType.RACK && parkable[v];
    }

    public boolean isPocket(int v) {
        return type[v].isPocket();
    }

    public NodeType type(int v) {
        return type[v];
    }

    private int dirBit(int from, int to) {
        int d = to - from;
        if (d == -width) {
            return 1;
        }
        if (d == width) {
            return 1 << 1;
        }
        if (d == -1) {
            return 1 << 2;
        }
        if (d == 1) {
            return 1 << 3;
        }
        throw new IllegalArgumentException("이웃하지 않은 칸을 잇는 엣지: " + from + " -> " + to);
    }
}
