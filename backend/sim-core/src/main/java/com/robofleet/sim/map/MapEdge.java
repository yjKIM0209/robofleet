package com.robofleet.sim.map;

/**
 * 이웃한 두 칸을 잇는 엣지.
 *
 * <p>{@code oneway}가 true이면 {@code from → to} 방향으로만 지날 수 있고, false이면 양방향입니다. 같은 칸 쌍에 엣지는 하나만 있습니다.
 */
public record MapEdge(int from, int to, EdgeKind kind, boolean oneway) {}
