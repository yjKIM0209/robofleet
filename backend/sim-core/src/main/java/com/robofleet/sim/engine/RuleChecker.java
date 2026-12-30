package com.robofleet.sim.engine;

import java.util.ArrayList;
import java.util.List;

/**
 * 매 틱 규칙 불변식 검사 (설계서 6-7). 위반을 조용히 고치지 않고 알립니다.
 *
 * <ol>
 *   <li>짐 실은 로봇은 선반 칸에 없다
 *   <li>한 칸에 로봇 1대 (지금 칸 · 예약한 다음 칸 모두)
 *   <li>규칙에 맞는 칸으로만 움직인다 (일방통행 · 목적지가 아닌 포켓 칸)
 *   <li>운행 로봇 수 ≤ 동시 운행 상한
 * </ol>
 */
public final class RuleChecker {

    /** 결과에 담는 위반 예시 최대 개수 */
    static final int MAX_SAMPLES = 10;

    public enum Rule {
        LOADED_ON_RACK,
        DOUBLE_OCCUPANCY,
        ILLEGAL_MOVE,
        OVER_CAPACITY
    }

    /** 위반 하나. robot · cell이 없으면 -1. */
    public record Violation(Rule rule, int robot, int cell) {}

    /** 한 틱의 검사 결과. count는 전체 개수, samples는 앞의 일부. */
    public record Result(long tick, int count, List<Violation> samples) {
        public Result {
            samples = List.copyOf(samples);
        }

        public boolean ok() {
            return count == 0;
        }
    }

    private final TrafficRules rules;
    private final int[] owner;
    private final int[] stamp;
    private int round;

    RuleChecker(TrafficRules rules, int nodeCount) {
        this.rules = rules;
        this.owner = new int[nodeCount];
        this.stamp = new int[nodeCount];
    }

    Result check(long tick, Robot[] robots, int running, int maxActive) {
        int r = ++round;
        List<Violation> samples = new ArrayList<>();
        int count = 0;
        for (Robot o : robots) {
            if (o.cell < 0) {
                continue;
            }
            if (o.loaded && rules.isRack(o.cell)) {
                count = add(samples, count, new Violation(Rule.LOADED_ON_RACK, o.index, o.cell));
            }
            count = claim(samples, count, r, o.cell, o.index);
            if (o.next >= 0) {
                count = claim(samples, count, r, o.next, o.index);
                boolean pocketOk = !rules.isPocket(o.next) || o.next == o.goal;
                if (!pocketOk || !rules.canMove(o.cell, o.next, o.loaded)) {
                    count = add(samples, count, new Violation(Rule.ILLEGAL_MOVE, o.index, o.next));
                }
            }
        }
        if (running > maxActive) {
            count = add(samples, count, new Violation(Rule.OVER_CAPACITY, -1, -1));
        }
        return new Result(tick, count, samples);
    }

    private int claim(List<Violation> samples, int count, int r, int cell, int robot) {
        if (stamp[cell] == r && owner[cell] != robot) {
            return add(samples, count, new Violation(Rule.DOUBLE_OCCUPANCY, robot, cell));
        }
        stamp[cell] = r;
        owner[cell] = robot;
        return count;
    }

    private static int add(List<Violation> samples, int count, Violation v) {
        if (samples.size() < MAX_SAMPLES) {
            samples.add(v);
        }
        return count + 1;
    }
}
