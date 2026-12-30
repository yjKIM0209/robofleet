package com.robofleet.sim.engine;

import java.util.function.IntPredicate;

/**
 * 경로 탐색 (설계서 6-5). 칸 사이 거리가 모두 1m인 격자라 너비 우선 탐색(BFS)이 최단 경로를 줍니다 — A*와 길이가 같고, "가장 가까운 빈 선반"처럼 목적지가
 * 조건인 탐색도 같은 방법으로 합니다 (ADR 0016, 화면설계서 프로토타입과 같음).
 *
 * <p>탐색 중 제외: 멈춘 로봇이 있는 칸, 규칙상 못 가는 칸({@link TrafficRules}), 목적지가 아닌 포켓 칸, {@code avoid} 칸. 이웃을 보는
 * 순서(위 · 아래 · 왼쪽 · 오른쪽)가 고정이라 같은 입력이면 같은 경로입니다 (결정성).
 */
public final class PathFinder {

    private static final int[] NO_ROUTE = null;

    private final TrafficRules rules;
    private final int[] queue;
    private final int[] parent;
    private final int[] seen;
    private int stamp;

    public PathFinder(TrafficRules rules, int nodeCount) {
        this.rules = rules;
        this.queue = new int[nodeCount];
        this.parent = new int[nodeCount];
        this.seen = new int[nodeCount];
    }

    /**
     * from에서 goal을 만족하는 가장 가까운 칸까지의 경로 (from 제외, 목적지 포함). 없으면 null.
     *
     * @param loaded 짐을 실었는지 (선반 칸 진입 금지)
     * @param goal 목적지 조건 (from 자신은 목적지로 보지 않음)
     * @param canEnterPocket 들어가도 되는 포켓 칸 (보통 목적지 하나)
     * @param avoid 이번 탐색에서 피할 칸 (막힌 다음 칸으로 우회할 때), 없으면 -1
     * @param blocked 멈춘 로봇이 있는 칸
     */
    public int[] find(
            int from,
            boolean loaded,
            IntPredicate goal,
            IntPredicate canEnterPocket,
            int avoid,
            boolean[] blocked) {
        int s = ++stamp;
        int head = 0;
        int tail = 0;
        queue[tail++] = from;
        seen[from] = s;
        parent[from] = -1;
        while (head < tail) {
            int u = queue[head++];
            if (u != from && goal.test(u)) {
                return route(from, u);
            }
            for (int v : rules.neighbors(u)) {
                if (seen[v] == s || v == avoid) {
                    continue;
                }
                if (rules.isPocket(v) && !canEnterPocket.test(v)) {
                    continue;
                }
                if (blocked[v] || !rules.canMove(u, v, loaded)) {
                    continue;
                }
                seen[v] = s;
                parent[v] = u;
                queue[tail++] = v;
            }
        }
        return NO_ROUTE;
    }

    private int[] route(int from, int to) {
        int length = 0;
        for (int k = to; k != from; k = parent[k]) {
            length++;
        }
        int[] out = new int[length];
        int i = length - 1;
        for (int k = to; k != from; k = parent[k]) {
            out[i--] = k;
        }
        return out;
    }
}
