/**
 * 시드 고정 난수 (mulberry32). 같은 시드면 어느 환경에서나 같은 수열이 나와 목 데이터 · 테스트를 그대로 재현할 수 있습니다.
 * 통계적 품질은 화면 · 테스트용으로 충분한 정도이며, 보안 용도로 쓰지 않습니다.
 */
export type Random = {
  /** 0 이상 1 미만 */
  next(): number;
  /** min 이상 max 이하 정수 */
  int(min: number, max: number): number;
  /** 배열에서 하나 (빈 배열이면 오류) */
  pick<T>(items: readonly T[]): T;
  /** 확률 p로 true */
  chance(p: number): boolean;
  /** 배열을 제자리에서 섞고 그대로 돌려줌 (Fisher–Yates) */
  shuffle<T>(items: T[]): T[];
};

export function createRandom(seed: number): Random {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1));

  return {
    next,
    int,
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) throw new Error('빈 배열에서는 고를 수 없습니다');
      return items[int(0, items.length - 1)];
    },
    chance: (p) => next() < p,
    shuffle<T>(items: T[]): T[] {
      for (let i = items.length - 1; i > 0; i--) {
        const j = int(0, i);
        const tmp = items[i];
        items[i] = items[j];
        items[j] = tmp;
      }
      return items;
    },
  };
}
