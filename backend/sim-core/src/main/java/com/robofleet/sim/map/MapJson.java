package com.robofleet.sim.map;

import java.util.List;
import java.util.Locale;

/**
 * {@link WarehouseMap}을 맵 JSON v1({@code protocol/map-v1.md})로 씁니다.
 *
 * <p>{@code sim-core}는 외부 라이브러리를 쓰지 않으므로 직접 씁니다. 출력은 항상 같은 순서 · 같은 형식(줄바꿈 LF, 노드 · 엣지 한 줄에 하나)이라 골든
 * 파일과 바이트 단위로 비교할 수 있습니다.
 */
public final class MapJson {

    private MapJson() {}

    public static String write(WarehouseMap map) {
        StringBuilder sb = new StringBuilder(400_000);
        sb.append("{\n");
        sb.append("  \"version\": ").append(map.version()).append(",\n");
        sb.append("  \"name\": ").append(str(map.name())).append(",\n");
        sb.append("  \"width\": ").append(map.width()).append(",\n");
        sb.append("  \"height\": ").append(map.height()).append(",\n");
        sb.append("  \"cellSize\": 1.0,\n");
        sb.append("  \"edgeDefaults\": { \"length\": 1.0 },\n");
        sb.append("  \"aisleColumns\": ").append(ints(map.aisleColumns())).append(",\n");
        sb.append("  \"passThroughColumns\": ")
                .append(ints(map.passThroughColumns()))
                .append(",\n");
        appendArray(sb, "zones", map.zones(), MapJson::zone);
        sb.append(",\n");
        appendArray(sb, "stations", map.stations(), MapJson::station);
        sb.append(",\n");
        appendArray(sb, "chargers", map.chargers(), MapJson::station);
        sb.append(",\n");
        appendArray(sb, "nodes", map.nodes(), MapJson::node);
        sb.append(",\n");
        appendArray(sb, "edges", map.edges(), MapJson::edge);
        sb.append("\n}\n");
        return sb.toString();
    }

    private interface Item<T> {
        String json(T value);
    }

    private static <T> void appendArray(StringBuilder sb, String key, List<T> items, Item<T> item) {
        sb.append("  ").append(str(key)).append(": [\n");
        for (int i = 0; i < items.size(); i++) {
            sb.append("    ").append(item.json(items.get(i)));
            sb.append(i + 1 < items.size() ? ",\n" : "\n");
        }
        sb.append("  ]");
    }

    private static String zone(Zone z) {
        return String.format(
                Locale.ROOT,
                "{ \"code\": %s, \"x\": %d, \"y\": %d, \"width\": %d, \"height\": %d }",
                str(z.code()),
                z.x(),
                z.y(),
                z.width(),
                z.height());
    }

    private static String station(Station s) {
        return String.format(
                Locale.ROOT,
                "{ \"code\": %s, \"type\": %s, \"node\": %d }",
                str(s.code()),
                str(s.type().name()),
                s.node());
    }

    private static String node(MapNode n) {
        String base =
                String.format(
                        Locale.ROOT,
                        "{ \"id\": %d, \"x\": %s, \"y\": %s, \"type\": %s",
                        n.id(),
                        num(n.x()),
                        num(n.y()),
                        str(n.type().name()));
        if (n.type() == NodeType.RACK) {
            return base + ", \"parkable\": " + n.parkable() + " }";
        }
        return base + " }";
    }

    private static String edge(MapEdge e) {
        return String.format(
                Locale.ROOT,
                "{ \"from\": %d, \"to\": %d, \"kind\": %s, \"oneway\": %b }",
                e.from(),
                e.to(),
                str(e.kind().name()),
                e.oneway());
    }

    private static String ints(List<Integer> values) {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < values.size(); i++) {
            if (i > 0) {
                sb.append(", ");
            }
            sb.append(values.get(i));
        }
        return sb.append(']').toString();
    }

    /** 0.5 단위 좌표를 "12.5" 형식으로 씁니다. */
    private static String num(double v) {
        return String.format(Locale.ROOT, "%.1f", v);
    }

    /** 맵의 문자열은 모두 ASCII 코드 · 이름이므로 따옴표만 붙입니다. */
    private static String str(String s) {
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (ch == '"' || ch == '\\' || ch < 0x20 || ch > 0x7e) {
                throw new IllegalArgumentException("맵 문자열은 ASCII 코드만 씁니다: " + s);
            }
        }
        return '"' + s + '"';
    }
}
