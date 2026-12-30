package com.robofleet.sim.engine;

/** 로봇 한 대의 시뮬레이션 상태. 틱 스레드만 바꿉니다 (docs/guide/backend-sim.md 2장). */
final class Robot {

    private static final int[] EMPTY_ROUTE = new int[0];

    final int index;

    /** 지금 있는 칸 */
    int cell = -1;

    /** 예약하고 이동 중인 다음 칸 (-1 = 서 있음) */
    int next = -1;

    /** cell → next 진행률 0~1 */
    double progress;

    double x;
    double y;
    double heading = -Math.PI / 2;
    RobotStatus status = RobotStatus.IDLE;
    double battery;
    boolean loaded;

    /** 선반 아래 주차 위치에 서 있음 */
    boolean parked;

    Task task = Task.NONE;

    /** 목적지 칸 (-1 = 없음) */
    int goal = -1;

    /** 지금부터 지날 칸들 (route[routePos]가 다음 칸) */
    int[] route = EMPTY_ROUTE;

    int routePos;

    /** 피킹 뒤 갈 하역 스테이션 칸 */
    int dropTarget = -1;

    /** 적재 · 하역 남은 틱 */
    int dwellTicks;

    /** true = 싣는 중, false = 내리는 중 */
    boolean loading;

    /** 다음 칸이 막혀 기다린 틱 */
    int waitTicks;

    /** 기다리게 만든 로봇 (-1 = 멈춘 로봇 · 없음) */
    int blockedBy = -1;

    /** 이 틱 이후에 다시 경로를 계산할 수 있음 */
    long replanAfterTick;

    Robot(int index) {
        this.index = index;
    }

    int remaining() {
        return route.length - routePos;
    }

    int nextOnRoute() {
        return route[routePos];
    }

    void setRoute(int[] route) {
        this.route = route == null ? EMPTY_ROUTE : route;
        this.routePos = 0;
    }

    void clearRoute() {
        setRoute(EMPTY_ROUTE);
    }
}
