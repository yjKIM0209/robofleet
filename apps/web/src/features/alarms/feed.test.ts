import { describe, expect, it } from 'vitest';
import type { LiveEvent } from '@/worker/messages';
import { AlarmFeed } from './feed';
import type { Alarm } from './model';

function alarm(id: number, over: Partial<Alarm> = {}): Alarm {
  return {
    id,
    type: 'DEADLOCK',
    severity: 'CRITICAL',
    status: 'ACTIVE',
    robotCode: 'AMR-0001',
    relatedRobots: ['AMR-0001', 'AMR-0002'],
    detail: {},
    raisedAt: new Date(Date.UTC(2027, 0, 15) + id * 1000).toISOString(),
    ackedBy: null,
    ackedAt: null,
    clearedAt: null,
    ...over,
  };
}

const raised = (seq: number, a: Alarm): LiveEvent => ({
  type: 'ALARM_RAISED',
  seq,
  ts: 0,
  payload: a,
});
const updated = (seq: number, a: Alarm): LiveEvent => ({
  type: 'ALARM_UPDATED',
  seq,
  ts: 0,
  payload: a,
});

/** 쿼리 캐시 대신 배열 하나 */
function harness() {
  const feed = new AlarmFeed();
  const state = { list: undefined as Alarm[] | undefined, refetches: 0 };
  feed.attach({
    update: (change) => {
      if (state.list) state.list = change(state.list);
    },
    refetch: () => state.refetches++,
  });
  return { feed, state };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('알람 실시간 반영 (설계서 7-3 · 8-4)', () => {
  it('HELLO마다 REST로 다시 맞추고, 이어지는 순번의 이벤트는 캐시에 바로 반영한다', () => {
    const { feed, state } = harness();
    feed.hello(10);
    expect(state.refetches).toBe(1);
    state.list = [];
    feed.event(raised(11, alarm(1)));
    feed.event(updated(12, alarm(1, { status: 'ACKED' })));
    expect(state.list.map((a) => [a.id, a.status])).toEqual([[1, 'ACKED']]);
    feed.event(updated(13, alarm(1, { status: 'CLEARED' })));
    expect(state.list).toEqual([]);
    expect(state.refetches).toBe(1);
  });

  it('명령 이벤트는 알람 목록을 바꾸지 않지만 순번은 이어진 것으로 센다', () => {
    const { feed, state } = harness();
    feed.hello(10);
    state.list = [];
    feed.event(raised(11, alarm(1)));
    feed.event({
      type: 'COMMAND_UPDATED',
      seq: 12,
      ts: 0,
      payload: { id: 'c1', status: 'SENT' } as never,
    });
    feed.event(raised(13, alarm(2)));
    expect(state.list.map((a) => a.id)).toEqual([2, 1]);
    expect(state.refetches).toBe(1); // HELLO 때 한 번뿐
  });

  it('순번이 건너뛰면(놓친 이벤트) 반영은 하되 REST로 다시 맞춘다', () => {
    const { feed, state } = harness();
    feed.hello(10);
    state.list = [];
    feed.event(raised(13, alarm(1)));
    expect(state.list).toHaveLength(1);
    expect(state.refetches).toBe(2);
    feed.event(raised(14, alarm(2)));
    expect(state.refetches).toBe(2);
  });

  it('조회 중에 온 이벤트는 응답 목록에 다시 반영한다 (응답이 이벤트보다 먼저 만들어졌을 수 있음)', async () => {
    const { feed } = harness();
    feed.hello(0);
    const rest = deferred<Alarm[]>();
    const loading = feed.load(() => rest.promise);
    feed.event(updated(1, alarm(1, { status: 'ACKED' })));
    feed.event(raised(2, alarm(2, { severity: 'MINOR', type: 'LOW_BATTERY' })));
    rest.resolve([alarm(1)]); // 확인 전 상태로 만들어진 응답
    const list = await loading;
    expect(list.map((a) => [a.id, a.status])).toEqual([
      [1, 'ACKED'],
      [2, 'ACTIVE'],
    ]);
    // 조회가 끝나면 모아 둔 이벤트는 비움 — 다음 조회에 섞이지 않음
    expect(await feed.load(() => Promise.resolve([]))).toEqual([]);
  });

  it('조회가 실패(취소)해도 다음 조회는 그 뒤에 온 이벤트만 다시 반영한다', async () => {
    const { feed } = harness();
    const first = deferred<Alarm[]>();
    const failed = feed.load(() => first.promise.then(() => Promise.reject(new Error('취소'))));
    feed.event(raised(1, alarm(1)));
    const second = deferred<Alarm[]>();
    const ok = feed.load(() => second.promise);
    feed.event(raised(2, alarm(2)));
    first.resolve([]);
    await expect(failed).rejects.toThrow('취소');
    second.resolve([alarm(1)]);
    expect((await ok).map((a) => a.id)).toEqual([2, 1]);
  });

  it('떼어 낸 뒤에는 캐시를 건드리지 않는다', () => {
    const feed = new AlarmFeed();
    let calls = 0;
    const detach = feed.attach({ update: () => calls++, refetch: () => calls++ });
    detach();
    feed.hello(1);
    feed.event(raised(2, alarm(1)));
    expect(calls).toBe(0);
  });
});
