import goldenText from '@protocol/maps/warehouse-v1.json?raw';
import { describe, expect, it } from 'vitest';
import { parseMapV1 } from '@/protocol/map';
import { decodeTelemetry } from '@/protocol/telemetry';
import { MOCK_TICK_MS, createMockFeed } from './feed';

const map = parseMapV1(goldenText);
const T0 = 1_000_000;

describe('목 피드 (createMockFeed)', () => {
  it('처음 poll에 틱 0 프레임, 이후 100ms마다 한 틱', () => {
    const feed = createMockFeed(map, { startTimeMs: T0 });
    const first = feed.poll(T0);
    expect(first.frames).toHaveLength(1);
    expect(decodeTelemetry(first.frames[0])).toMatchObject({
      tick: 0,
      serverTimeMs: T0,
      count: 1000,
    });
    expect(feed.poll(T0 + 50).frames).toHaveLength(0);
    const next = decodeTelemetry(feed.poll(T0 + MOCK_TICK_MS).frames[0]);
    expect([next.tick, next.serverTimeMs]).toEqual([1, T0 + 100]);
  });

  it('밀린 틱은 따라잡고 마지막 스냅샷 하나만 보낸다', () => {
    const feed = createMockFeed(map, { startTimeMs: T0 });
    feed.poll(T0);
    const poll = feed.poll(T0 + 350);
    expect(poll.frames).toHaveLength(1);
    expect(poll.resynced).toBe(false);
    expect(decodeTelemetry(poll.frames[0])).toMatchObject({ tick: 3, serverTimeMs: T0 + 300 });
  });

  it('오래 멈췄으면(숨긴 탭) 건너뛰고 지금 시각으로 다시 맞춘다', () => {
    const feed = createMockFeed(map, { startTimeMs: T0 });
    feed.poll(T0);
    const now = T0 + 60_000;
    const poll = feed.poll(now);
    expect(poll.resynced).toBe(true);
    expect(decodeTelemetry(poll.frames[0]).serverTimeMs).toBe(now);
    const after = decodeTelemetry(feed.poll(now + MOCK_TICK_MS).frames[0]);
    expect(after.serverTimeMs).toBe(now + MOCK_TICK_MS);
  });
});
