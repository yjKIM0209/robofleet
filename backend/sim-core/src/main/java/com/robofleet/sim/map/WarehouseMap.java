package com.robofleet.sim.map;

import java.util.List;

/**
 * 창고 맵 v1 (노드-엣지 그래프). JSON 형식은 {@code protocol/map-v1.md}.
 *
 * @param version 맵 형식 버전 (1)
 * @param name 맵 이름
 * @param width 가로 칸 수
 * @param height 세로 칸 수
 * @param nodes 노드 목록 (id 순서, id = row * width + col)
 * @param edges 엣지 목록
 * @param stations 피킹 · 하역 스테이션 (P1~P15, D1~D15 순서)
 * @param chargers 충전소 (C1~C40 순서)
 * @param zones 구역 (A1~F4)
 * @param aisleColumns 세로 통로 열 번호
 * @param passThroughColumns 통과 전용 선반 열 번호 (주차 금지 · 양방향)
 */
public record WarehouseMap(
        int version,
        String name,
        int width,
        int height,
        List<MapNode> nodes,
        List<MapEdge> edges,
        List<Station> stations,
        List<Station> chargers,
        List<Zone> zones,
        List<Integer> aisleColumns,
        List<Integer> passThroughColumns) {

    public WarehouseMap {
        nodes = List.copyOf(nodes);
        edges = List.copyOf(edges);
        stations = List.copyOf(stations);
        chargers = List.copyOf(chargers);
        zones = List.copyOf(zones);
        aisleColumns = List.copyOf(aisleColumns);
        passThroughColumns = List.copyOf(passThroughColumns);
    }

    /** id로 노드를 찾습니다. */
    public MapNode node(int id) {
        return nodes.get(id);
    }

    /** 칸 (row, col)의 노드 id. */
    public int idOf(int row, int col) {
        return row * width + col;
    }
}
