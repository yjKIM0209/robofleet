import { describe, expect, it } from 'vitest';
import { createFleetSample } from './fleetBuffer';
import { pickRobot } from './pick';

function sample(points: [number, number][]) {
  const s = createFleetSample(points.length);
  s.count = points.length;
  points.forEach(([x, y], i) => {
    s.x[i] = x;
    s.y[i] = y;
  });
  return s;
}

describe('맵 클릭 판정 (pickRobot)', () => {
  it('반지름 안에서 가장 가까운 로봇을 고른다', () => {
    const s = sample([
      [10, 10],
      [10.5, 10],
      [20, 20],
    ]);
    expect(pickRobot(s, 10.4, 10, 0.45)).toBe(1);
    expect(pickRobot(s, 9.8, 10, 0.45)).toBe(0);
  });

  it('반지름 밖이면 null', () => {
    const s = sample([[10, 10]]);
    expect(pickRobot(s, 11, 10, 0.45)).toBeNull();
    expect(pickRobot(s, 11, 10, 1.2)).toBe(0);
  });

  it('그리지 않은 로봇(count 밖)은 보지 않는다', () => {
    const s = sample([
      [0, 0],
      [5, 5],
    ]);
    s.count = 1;
    expect(pickRobot(s, 5, 5, 0.5)).toBeNull();
  });
});
