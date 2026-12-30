package com.robofleet.sim.map;

/**
 * 10m × 10m 구역. 혼잡도 · 히트맵 집계와 위치 표시에 씁니다. 설계서 6-1.
 *
 * @param code A1~F4 (문자 = x 방향 열, 숫자 = y 방향 행)
 */
public record Zone(String code, int x, int y, int width, int height) {}
