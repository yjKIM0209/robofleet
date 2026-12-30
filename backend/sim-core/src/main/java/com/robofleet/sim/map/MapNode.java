package com.robofleet.sim.map;

/**
 * 맵 노드 = 1m 격자 칸 하나.
 *
 * @param id {@code row * width + col}
 * @param x 칸 중심 x 좌표(m)
 * @param y 칸 중심 y 좌표(m)
 * @param type 칸 종류
 * @param parkable 주차할 수 있는 선반 칸인지 (통과 전용 열의 선반 칸은 false, 선반이 아니면 false)
 */
public record MapNode(int id, double x, double y, NodeType type, boolean parkable) {}
