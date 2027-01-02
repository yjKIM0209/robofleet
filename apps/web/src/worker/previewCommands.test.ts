import goldenText from '@protocol/maps/warehouse-v1.json?raw';
import { describe, expect, it } from 'vitest';
import type { Schemas } from '@/api/schema';
import { MOCK_RETURN_HOME_REFUSAL, createMockFleet } from '@/mock/fleet';
import { parseMapV1 } from '@/protocol/map';
import { FLAG_COMMAND, RobotStatusCode } from '@/protocol/telemetry';
import { BUSY_REASON, PreviewCommandRelay } from './previewCommands';

const map = parseMapV1(goldenText);
const T0 = Date.UTC(2027, 0, 2, 1, 0, 0);

const requested = (type: Schemas['RobotCommandType'], id = 'c1'): Schemas['Command'] => ({
  id,
  target: 'ROBOT',
  robotCode: 'AMR-0001',
  type,
  status: 'REQUESTED',
  requestedBy: '미리보기',
  requestedAt: new Date(T0).toISOString(),
  sentAt: null,
  ackedAt: null,
  completedAt: null,
  latencyMs: null,
  failureReason: null,
  idempotencyKey: id,
});

describe('미리보기 원격 명령 흉내', () => {
  it('다음 단계에 SENT, 1~3단계 뒤 ACKED와 함께 실행해 DONE — 처리 중 표시도 켰다 끈다', () => {
    const fleet = createMockFleet(map);
    const relay = new PreviewCommandRelay(fleet, () => 0.99); // 3단계 뒤 수신 확인
    relay.submit(requested('PAUSE'), 0);
    expect(relay.step(T0 + 100).map((c) => c.status)).toEqual(['SENT']);
    expect(fleet.telemetry()[0].flags & FLAG_COMMAND).toBe(FLAG_COMMAND);
    expect(relay.step(T0 + 200)).toEqual([]);
    expect(relay.step(T0 + 300)).toEqual([]);
    const done = relay.step(T0 + 400);
    expect(done.map((c) => c.status)).toEqual(['ACKED', 'DONE']);
    expect(done[1]).toMatchObject({ latencyMs: 400, ackedAt: new Date(T0 + 400).toISOString() });
    expect(fleet.telemetry()[0].status).toBe(RobotStatusCode.PAUSED);
    expect(fleet.telemetry()[0].flags & FLAG_COMMAND).toBe(0);
  });

  it('보낼 수 없으면 REJECTED (사유는 서버와 같은 문구), 처리 중이면 거부', () => {
    const fleet = createMockFleet(map);
    const relay = new PreviewCommandRelay(fleet, () => 0);
    relay.submit(requested('RESUME', 'a'), 0);
    relay.submit(requested('PAUSE', 'b'), 0);
    relay.submit(requested('PAUSE', 'c'), 0);
    relay.submit(requested('RETURN_HOME', 'd'), 1);
    const out = relay.step(T0 + 100);
    expect(out.map((c) => [c.id, c.status, c.failureReason])).toEqual([
      ['a', 'REJECTED', '일시정지 상태가 아닙니다'],
      ['b', 'SENT', null],
      ['c', 'REJECTED', BUSY_REASON],
      ['d', 'REJECTED', MOCK_RETURN_HOME_REFUSAL],
    ]);
  });
});
