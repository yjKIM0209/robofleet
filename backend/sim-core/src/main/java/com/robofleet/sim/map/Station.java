package com.robofleet.sim.map;

/**
 * 스테이션 · 충전소 같은 목적지 칸.
 *
 * @param code 표시 코드 (P1~P15, D1~D15, C1~C40)
 * @param type 칸 종류 ({@link NodeType#STATION_PICK}, {@link NodeType#STATION_DROP}, {@link
 *     NodeType#CHARGER})
 * @param node 노드 id
 */
public record Station(String code, NodeType type, int node) {}
