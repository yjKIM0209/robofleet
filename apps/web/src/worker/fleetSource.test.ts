import goldenText from '@protocol/maps/warehouse-v1.json?raw';
import { describe, expect, it } from 'vitest';
import { parseMapV1 } from '@/protocol/map';
import { HIDDEN_INTERVAL_MS, PreviewSource, type SourceDeps } from './fleetSource';
import type { FromWorker } from './messages';

const map = parseMapV1(goldenText);

/** 가짜 시계 · 타이머 · 전송 */
function harness() {
  const posted: { message: FromWorker; transfer: ArrayBuffer[] }[] = [];
  let now = 1_000_000;
  let timer: { fn: () => void; ms: number } | null = null;
  const deps: SourceDeps = {
    post: (message, transfer = []) => posted.push({ message, transfer }),
    now: () => now,
    setInterval: (fn, ms) => (timer = { fn, ms }),
    clearInterval: () => (timer = null),
  };
  return {
    deps,
    posted,
    advance(ms: number) {
      now += ms;
      timer?.fn();
    },
    timer: () => timer,
    frames: () => posted.filter((p) => p.message.type === 'frame'),
  };
}
const config = { robotCount: 1000, activeCount: 100 };

describe('Worker 데이터 원천 (설계서 8-1 · 8-7)', () => {
  it('시작하면 바로 첫 프레임, 이후 100ms마다 한 프레임 · 배열 7개를 복사 없이 넘긴다', () => {
    const h = harness();
    const source = new PreviewSource(map, config, h.deps);
    source.start();
    expect(h.timer()?.ms).toBe(100);
    h.advance(100);
    const frames = h.frames();
    expect(frames).toHaveLength(2);
    const second = frames[1];
    if (second.message.type !== 'frame') throw new Error('frame 아님');
    expect(second.message.frame).toMatchObject({ tick: 1, count: 1000 });
    expect(second.message.bytes).toBe(16_020);
    expect(second.transfer).toHaveLength(7);
    expect(second.transfer[1]).toBe(second.message.frame.x.buffer);
  });

  it('숨긴 탭: 1Hz로 진행하되 넘기지 않고, 다시 보이면 reset 후 지금 시각 프레임부터', () => {
    const h = harness();
    const source = new PreviewSource(map, config, h.deps);
    source.start();
    source.setVisible(false);
    expect(h.timer()?.ms).toBe(HIDDEN_INTERVAL_MS);
    const before = h.posted.length;
    h.advance(1000);
    h.advance(1000);
    expect(h.posted.length).toBe(before);

    h.advance(150); // 마지막 진행 뒤 150ms 지나서 다시 보임
    const atShow = h.deps.now();
    source.setVisible(true);
    const after = h.posted.slice(before);
    expect(after[0].message.type).toBe('reset');
    const shown = after.find((p) => p.message.type === 'frame');
    if (!shown || shown.message.type !== 'frame') throw new Error('frame 없음');
    expect(atShow - shown.message.frame.serverTimeMs).toBeLessThan(100);
    expect(h.timer()?.ms).toBe(100);
  });

  it('stop하면 타이머를 멈춘다', () => {
    const h = harness();
    const source = new PreviewSource(map, config, h.deps);
    source.start();
    source.stop();
    expect(h.timer()).toBeNull();
  });

  it('미리보기 원격 명령은 목 함대로 흉내 내 COMMAND_UPDATED 이벤트(순번 1부터)로 알린다', () => {
    const h = harness();
    const source = new PreviewSource(map, config, { ...h.deps, random: () => 0 });
    source.start();
    source.command(0, {
      id: 'c1',
      target: 'ROBOT',
      robotCode: 'AMR-0001',
      type: 'PAUSE',
      status: 'REQUESTED',
      requestedBy: '미리보기',
      requestedAt: new Date(1_000_000).toISOString(),
      sentAt: null,
      ackedAt: null,
      completedAt: null,
      latencyMs: null,
      failureReason: null,
      idempotencyKey: 'c1',
    });
    h.advance(100);
    h.advance(100);
    const events = h.posted
      .map((p) => p.message)
      .filter((m) => m.type === 'event')
      .map((m) =>
        m.type === 'event' ? [m.event.seq, m.event.type, m.event.payload.status] : null,
      );
    expect(events).toEqual([
      [1, 'COMMAND_UPDATED', 'SENT'],
      [2, 'COMMAND_UPDATED', 'ACKED'],
      [3, 'COMMAND_UPDATED', 'DONE'],
    ]);
  });
});
