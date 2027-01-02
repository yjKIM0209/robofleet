import { describe, expect, it } from 'vitest';
import { createSelectionStore } from './selection';

describe('로봇 선택 (화면설계서 D-9)', () => {
  it('고르면 따라가기가 켜지고, 고를 때마다 순번이 늘어난다', () => {
    const store = createSelectionStore();
    store.getState().select(122);
    expect(store.getState()).toMatchObject({ robot: 122, follow: true, seq: 1 });
    store.getState().setFollow(false);
    store.getState().select(122);
    expect(store.getState()).toMatchObject({ robot: 122, follow: true, seq: 2 });
  });

  it('선택을 풀면 따라가기 · 경로도 없어지고, 선택이 없으면 따라가기를 켤 수 없다', () => {
    const store = createSelectionStore();
    store.getState().select(5);
    store.getState().setRoute(5, [1, 2, 3]);
    store.getState().clear();
    expect(store.getState()).toMatchObject({ robot: null, follow: false, route: null, seq: 2 });
    store.getState().setFollow(true);
    expect(store.getState().follow).toBe(false);
    store.getState().clear();
    expect(store.getState().seq).toBe(2); // 이미 없으면 그대로
  });

  it('경로는 선택한 로봇 것만 받고, 같은 경로면 바꾸지 않는다', () => {
    const store = createSelectionStore();
    store.getState().select(5);
    store.getState().setRoute(6, [9]);
    expect(store.getState().route).toBeNull();
    store.getState().setRoute(5, [1, 2]);
    const first = store.getState().route;
    store.getState().setRoute(5, [1, 2]);
    expect(store.getState().route).toBe(first);
    store.getState().select(7);
    expect(store.getState().route).toBeNull(); // 다른 로봇을 고르면 지움
  });
});
