import { describe, expect, it } from 'vitest';
import {
  FOCUS_SCALE,
  KEEP_VISIBLE_PX,
  MAX_SCALE,
  clampView,
  fitView,
  focusView,
  panBy,
  scaleLimits,
  toWorld,
  zoomAt,
} from './viewport';

const screen = { width: 1600, height: 844 };
const world = { width: 60, height: 40 };

describe('맵 카메라 (M01-3 · M01-4)', () => {
  it('맞춤: 여백 1m를 두고 가운데', () => {
    const v = fitView(screen, world, 1);
    expect(v.scale).toBeCloseTo(844 / 42, 6);
    expect(v.y).toBeCloseTo((844 - 40 * v.scale) / 2, 6);
    expect(v.x + (world.width * v.scale) / 2).toBeCloseTo(800, 6);
  });

  it('줌: 커서 아래의 월드 점이 그대로 있다', () => {
    const v = fitView(screen, world, 1);
    const limits = scaleLimits(screen, world, 1);
    const before = toWorld(v, 400, 300);
    const z = zoomAt(v, 2, 400, 300, limits);
    expect(z.scale).toBeCloseTo(v.scale * 2, 6);
    const after = toWorld(z, 400, 300);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it('줌 한계: 최대 1m당 80px, 최소 맞춤의 절반', () => {
    const v = fitView(screen, world, 1);
    const limits = scaleLimits(screen, world, 1);
    expect(zoomAt(v, 1000, 0, 0, limits).scale).toBe(MAX_SCALE);
    expect(zoomAt(v, 0.001, 0, 0, limits).scale).toBeCloseTo(v.scale / 2, 6);
  });

  it('이동: 맵이 화면 밖으로 완전히 나가지 않는다', () => {
    const v = fitView(screen, world, 1);
    const far = clampView(panBy(v, 10_000, 10_000), screen, world);
    expect(far.x).toBe(screen.width - KEEP_VISIBLE_PX);
    expect(far.y).toBe(screen.height - KEEP_VISIBLE_PX);
    const back = clampView(panBy(v, -10_000, -10_000), screen, world);
    expect(back.x + world.width * back.scale).toBeCloseTo(KEEP_VISIBLE_PX, 6);
    const near = clampView(panBy(v, 30, -20), screen, world);
    expect([near.x, near.y]).toEqual([v.x + 30, v.y - 20]);
  });

  it('위치 보기: 그 점이 화면 가운데 오고, 작게 보고 있었으면 확대하되 더 크게 보고 있었으면 그대로', () => {
    const v = fitView(screen, world, 1);
    const limits = scaleLimits(screen, world, 1);
    const f = focusView(v, screen, 12.5, 30.5, limits);
    expect(f.scale).toBe(FOCUS_SCALE);
    const center = toWorld(f, screen.width / 2, screen.height / 2);
    expect(center.x).toBeCloseTo(12.5, 6);
    expect(center.y).toBeCloseTo(30.5, 6);
    const close = { scale: 60, x: 0, y: 0 };
    expect(focusView(close, screen, 1, 1, limits).scale).toBe(60);
    // 맵 모서리라도 clampView 뒤에 맵이 화면에 남는다
    const corner = clampView(focusView(v, screen, 0, 0, limits), screen, world);
    expect(toWorld(corner, screen.width / 2, screen.height / 2).x).toBeCloseTo(0, 6);
  });
});
