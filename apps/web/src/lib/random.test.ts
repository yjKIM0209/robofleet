import { describe, expect, it } from 'vitest';
import { createRandom } from './random';

describe('createRandom (시드 고정 난수)', () => {
  it('같은 시드면 같은 수열, 다른 시드면 다른 수열', () => {
    const seq = (seed: number) => {
      const r = createRandom(seed);
      return Array.from({ length: 5 }, () => r.next());
    };
    expect(seq(42)).toEqual(seq(42));
    expect(seq(42)).not.toEqual(seq(43));
  });

  it('범위를 지킨다', () => {
    const r = createRandom(1);
    for (let k = 0; k < 2_000; k++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = r.int(3, 7);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(7);
    }
  });

  it('shuffle은 원소를 잃지 않고, 빈 배열 pick은 오류', () => {
    const r = createRandom(9);
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    expect([...r.shuffle([...items])].sort((a, b) => a - b)).toEqual(items);
    expect(() => r.pick([])).toThrow();
  });
});
