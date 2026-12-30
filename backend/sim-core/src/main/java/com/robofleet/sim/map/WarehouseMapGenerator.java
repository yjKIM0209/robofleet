package com.robofleet.sim.map;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;

/**
 * 기본 창고 맵(60m × 40m, 1m 격자)을 만듭니다. 설계서 6-1 · 6-5.
 *
 * <p>화면설계서 프로토타입 시뮬레이터({@code sim_b.js})의 맵 규칙을 그대로 옮긴 것입니다. 레이아웃에는 난수가 없어서 언제 만들어도 결과가 같습니다(결정적).
 * 결과는 {@code protocol/maps/warehouse-v1.json}과 같아야 하며, 테스트가 이를 확인합니다.
 *
 * <ul>
 *   <li>외곽 2칸은 반시계 방향 순환로 (화면 기준: 위쪽은 왼쪽으로, 왼쪽은 아래로, 아래쪽은 오른쪽으로, 오른쪽은 위로)
 *   <li>안쪽은 3줄마다 가로 통로(줄마다 방향 교대), 세로 통로 7개(열마다 방향 교대), 나머지는 선반 칸
 *   <li>선반 칸끼리 · 선반 칸과 이웃 칸 사이는 양방향 {@link EdgeKind#UNDER_RACK} (빈 로봇만)
 *   <li>선반 열 6개는 통과 전용(주차 금지)
 *   <li>피킹 P1~P15(왼쪽 끝 열), 하역 D1~D15(오른쪽 끝 열), 충전소 C1~C40(맨 위 · 맨 아래 줄)은 포켓 칸
 * </ul>
 */
public final class WarehouseMapGenerator {

    public static final int WIDTH = 60;
    public static final int HEIGHT = 40;
    public static final String NAME = "warehouse-60x40";

    /** 외곽 순환로 폭(칸). */
    static final int RING = 2;

    /** 세로 통로 열. 방향은 첫 열부터 위 · 아래 · 위 … 순서로 번갈아 정합니다. */
    static final int[] AISLE_COLUMNS = {2, 12, 22, 32, 42, 52, 57};

    /** 통과 전용 선반 열 (주차 금지, 선반 밑 지름길로 남김). */
    static final int[] PASS_THROUGH_COLUMNS = {7, 17, 27, 37, 47, 55};

    static final int STATION_COUNT_PER_SIDE = 15;
    static final int CHARGER_COUNT_PER_SIDE = 20;
    static final int ZONE_SIZE = 10;

    private WarehouseMapGenerator() {}

    /** 기본 창고 맵을 만듭니다. */
    public static WarehouseMap generate() {
        Layout layout = new Layout();
        return new WarehouseMap(
                1,
                NAME,
                WIDTH,
                HEIGHT,
                layout.nodes(),
                layout.edges(),
                layout.stations,
                layout.chargers,
                zones(),
                toList(AISLE_COLUMNS),
                toList(PASS_THROUGH_COLUMNS));
    }

    private static List<Zone> zones() {
        List<Zone> zones = new ArrayList<>();
        for (int zx = 0; zx < WIDTH / ZONE_SIZE; zx++) {
            for (int zy = 0; zy < HEIGHT / ZONE_SIZE; zy++) {
                String code = String.valueOf((char) ('A' + zx)) + (zy + 1);
                zones.add(new Zone(code, zx * ZONE_SIZE, zy * ZONE_SIZE, ZONE_SIZE, ZONE_SIZE));
            }
        }
        return zones;
    }

    private static List<Integer> toList(int[] values) {
        List<Integer> list = new ArrayList<>(values.length);
        for (int v : values) {
            list.add(v);
        }
        return list;
    }

    /** 칸 종류 · 통로 방향 표. 프로토타입의 CT · RDIR · CDIR · SHORT 배열과 같습니다. */
    private static final class Layout {
        final NodeType[] type = new NodeType[WIDTH * HEIGHT];

        /** 가로 통로 줄의 진행 방향 (+1 오른쪽, -1 왼쪽, 0 = 가로 통로 아님). */
        final int[] rowDir = new int[HEIGHT];

        /** 세로 통로 열의 진행 방향 (+1 아래, -1 위, 0 = 세로 통로 아님). */
        final int[] colDir = new int[WIDTH];

        final boolean[] passThrough = new boolean[WIDTH];
        final List<Station> stations = new ArrayList<>();
        final List<Station> chargers = new ArrayList<>();

        Layout() {
            Arrays.fill(type, NodeType.AISLE);
            for (int k = 0; k < AISLE_COLUMNS.length; k++) {
                colDir[AISLE_COLUMNS[k]] = k % 2 == 1 ? 1 : -1;
            }
            for (int c : PASS_THROUGH_COLUMNS) {
                passThrough[c] = true;
            }
            for (int r = RING; r < HEIGHT - RING; r++) {
                int rr = r - RING;
                boolean aisleRow = rr % 3 == 0;
                if (aisleRow) {
                    rowDir[r] = (rr / 3) % 2 == 1 ? 1 : -1;
                }
                for (int c = RING; c < WIDTH - RING; c++) {
                    if (!aisleRow && colDir[c] == 0) {
                        type[id(r, c)] = NodeType.RACK;
                    }
                }
            }
            List<Station> picks = new ArrayList<>();
            List<Station> drops = new ArrayList<>();
            for (int k = 0; k < STATION_COUNT_PER_SIDE; k++) {
                int r = 3 + (int) Math.round(k * 33.0 / 14.0);
                picks.add(new Station("P" + (k + 1), NodeType.STATION_PICK, id(r, 0)));
                drops.add(new Station("D" + (k + 1), NodeType.STATION_DROP, id(r, WIDTH - 1)));
            }
            List<Station> top = new ArrayList<>();
            List<Station> bottom = new ArrayList<>();
            for (int k = 0; k < CHARGER_COUNT_PER_SIDE; k++) {
                int c = 4 + (int) Math.round(k * 51.0 / 19.0);
                top.add(new Station("C" + (k + 1), NodeType.CHARGER, id(0, c)));
                bottom.add(
                        new Station(
                                "C" + (k + 1 + CHARGER_COUNT_PER_SIDE),
                                NodeType.CHARGER,
                                id(HEIGHT - 1, c)));
            }
            stations.addAll(picks);
            stations.addAll(drops);
            chargers.addAll(top);
            chargers.addAll(bottom);
            for (Station s : stations) {
                type[s.node()] = s.type();
            }
            for (Station s : chargers) {
                type[s.node()] = s.type();
            }
        }

        static int id(int r, int c) {
            return r * WIDTH + c;
        }

        static boolean onRing(int r, int c) {
            return r < RING || r >= HEIGHT - RING || c < RING || c >= WIDTH - RING;
        }

        /**
         * 빈 로봇이 칸 u에서 이웃 칸 v로 갈 수 있는지 (프로토타입 {@code allowed(u, v, false)}). 짐을 실은 로봇은 여기에 더해 선반 칸에
         * 들어갈 수 없습니다(= {@link EdgeKind#UNDER_RACK} 엣지 금지). 포켓 칸은 목적지일 때만 들어간다는 규칙은 배차 · 경로 계산이
         * 지킵니다.
         */
        boolean canMove(int u, int v) {
            if (type[u] == NodeType.RACK) {
                return true;
            }
            int r = u / WIDTH;
            int c = u % WIDTH;
            int dr = v / WIDTH - r;
            int dc = v % WIDTH - c;
            if (onRing(r, c)) {
                boolean side = c < RING || c >= WIDTH - RING;
                boolean topOrBottom = r < RING || r >= HEIGHT - RING;
                if (dc != 0 && !side && ((r < RING && dc > 0) || (r >= HEIGHT - RING && dc < 0))) {
                    return false;
                }
                return !(dr != 0
                        && !topOrBottom
                        && ((c < RING && dr < 0) || (c >= WIDTH - RING && dr > 0)));
            }
            if (dc != 0 && rowDir[r] != 0 && dc != rowDir[r]) {
                return false;
            }
            return !(dr != 0 && colDir[c] != 0 && dr != colDir[c]);
        }

        List<MapNode> nodes() {
            List<MapNode> nodes = new ArrayList<>(WIDTH * HEIGHT);
            for (int r = 0; r < HEIGHT; r++) {
                for (int c = 0; c < WIDTH; c++) {
                    NodeType t = type[id(r, c)];
                    boolean parkable = t == NodeType.RACK && !passThrough[c];
                    nodes.add(new MapNode(id(r, c), c + 0.5, r + 0.5, t, parkable));
                }
            }
            return nodes;
        }

        /** 이웃한 칸 쌍마다 엣지 하나 (양방향이면 oneway=false, 한 방향이면 그 방향으로 oneway=true). */
        List<MapEdge> edges() {
            List<MapEdge> edges = new ArrayList<>();
            for (int r = 0; r < HEIGHT; r++) {
                for (int c = 0; c < WIDTH; c++) {
                    int u = id(r, c);
                    if (c + 1 < WIDTH) {
                        addEdge(edges, u, id(r, c + 1));
                    }
                    if (r + 1 < HEIGHT) {
                        addEdge(edges, u, id(r + 1, c));
                    }
                }
            }
            edges.sort(Comparator.comparingInt(MapEdge::from).thenComparingInt(MapEdge::to));
            return edges;
        }

        private void addEdge(List<MapEdge> edges, int u, int v) {
            boolean forward = canMove(u, v);
            boolean backward = canMove(v, u);
            EdgeKind kind =
                    type[u] == NodeType.RACK || type[v] == NodeType.RACK
                            ? EdgeKind.UNDER_RACK
                            : EdgeKind.AISLE;
            if (forward && backward) {
                edges.add(new MapEdge(u, v, kind, false));
            } else if (forward) {
                edges.add(new MapEdge(u, v, kind, true));
            } else if (backward) {
                edges.add(new MapEdge(v, u, kind, true));
            }
        }
    }
}
