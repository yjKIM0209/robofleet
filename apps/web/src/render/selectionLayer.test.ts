import { describe, expect, it } from 'vitest';
import { AISLE_DASH, UNDER_RACK_DASH, dashSegment, trimRoute } from './selectionLayer';

const route = [
  { x: 1, y: 0 },
  { x: 2, y: 0 },
  { x: 3, y: 0 },
  { x: 3, y: 1 },
];

describe('경로선 (화면설계서 M02-9)', () => {
  it('로봇이 지난 칸은 잘라 내고, 다음 칸 앞이면 그대로 둔다', () => {
    expect(trimRoute(route, 0.5, 0)).toBe(0); // 첫 칸으로 가는 중
    expect(trimRoute(route, 1.4, 0)).toBe(1); // 첫 칸을 지남
    expect(trimRoute(route, 3, 0.5)).toBe(3); // 꺾은 뒤 마지막 칸으로 가는 중
    expect(trimRoute(route, 2.5, 0, 2)).toBe(2); // 이미 자른 위치부터
  });

  it('칸에 정확히 서 있으면 그 칸부터 그린다 (길이 0 구간)', () => {
    expect(trimRoute(route, 1, 0)).toBe(0);
  });

  it('점선은 켜짐 · 꺼짐을 반복하고, 남은 위치를 다음 선분에 넘긴다', () => {
    const out: number[] = [];
    const phase = dashSegment(0, 0, 1, 0, AISLE_DASH, 0, out);
    // 0~0.5 켜짐, 0.5~0.75 꺼짐, 0.75~1 켜짐(0.25만큼)
    expect(out).toEqual([0, 0, 0.5, 0, 0.75, 0, 1, 0]);
    expect(phase).toBeCloseTo(0.25);
    const next: number[] = [];
    dashSegment(1, 0, 2, 0, AISLE_DASH, phase, next);
    expect(next[0]).toBe(1);
    expect(next[2]).toBeCloseTo(1.25); // 이어서 0.25만큼 더 켜짐
  });

  it('선반 밑 구간은 짧은 점선이다', () => {
    const out: number[] = [];
    dashSegment(0, 0, 0, 0.6, UNDER_RACK_DASH, 0, out);
    expect(out.length / 4).toBe(2); // 0~0.15, 0.3~0.45
    expect(out[5]).toBeCloseTo(0.3);
  });

  it('길이 0이면 아무것도 그리지 않는다', () => {
    const out: number[] = [];
    expect(dashSegment(1, 1, 1, 1, AISLE_DASH, 0.1, out)).toBe(0.1);
    expect(out).toEqual([]);
  });
});
