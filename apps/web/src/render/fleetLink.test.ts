import { describe, expect, it } from 'vitest';
import { FleetLink, type FleetLinkMessage } from './fleetLink';

describe('데이터 원천 · 서버 이벤트 창구', () => {
  it('원천이 바뀔 때만 구독자에게 알리고, 라이브 연결마다 HELLO 순번을 넘긴다', () => {
    const link = new FleetLink();
    let changes = 0;
    const messages: FleetLinkMessage[] = [];
    link.subscribe(() => changes++);
    link.onMessage((m) => messages.push(m));
    expect(link.getSource()).toBe('pending');
    link.setSource('live', 5);
    link.setSource('live', 9); // 다시 연결: 원천은 그대로, HELLO는 다시
    const event = { type: 'ALARM_RAISED', seq: 10, ts: 0, payload: {} } as never;
    link.event(event);
    link.setSource('preview');
    link.reset();
    expect(changes).toBe(3);
    expect(link.getSource()).toBe('pending');
    expect(messages).toEqual([
      { kind: 'hello', seq: 5 },
      { kind: 'hello', seq: 9 },
      { kind: 'event', event },
    ]);
  });
});
