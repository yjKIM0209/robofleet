import goldenText from '@protocol/maps/warehouse-v1.json?raw';
import { describe, expect, it, vi } from 'vitest';
import { parseMapV1 } from '@/protocol/map';
import { FLAG_LOADED, RobotStatusCode } from '@/protocol/telemetry';
import { createFleetSample } from './fleetBuffer';
import { EMPTY_FLEET_STATS, FleetStatsStore, countFleet } from './fleetStats';

const map = parseMapV1(goldenText);
const rack = map.nodes.find((n) => n.type === 'RACK' && n.parkable)!;
const aisle = map.nodes.find((n) => n.type === 'AISLE')!;

describe('4Hz 요약 (상태줄 M01-7 · KPI M01-2)', () => {
  it('상태별 대수 · 주차(선반 아래 IDLE) · 규칙 위반(짐 실은 로봇이 선반 칸)을 센다', () => {
    const s = createFleetSample(7);
    const put = (i: number, at: { x: number; y: number }, status: number, flags = 0) => {
      s.x[i] = at.x;
      s.y[i] = at.y;
      s.status[i] = status;
      s.flags[i] = flags;
    };
    s.count = 7;
    put(0, aisle, RobotStatusCode.MOVING, FLAG_LOADED);
    put(1, aisle, RobotStatusCode.WAITING);
    put(2, rack, RobotStatusCode.IDLE);
    put(3, aisle, RobotStatusCode.IDLE);
    put(4, aisle, RobotStatusCode.CHARGING);
    put(5, rack, RobotStatusCode.ERROR);
    put(6, rack, RobotStatusCode.MOVING, FLAG_LOADED); // 위반
    expect(countFleet(s, map)).toEqual({
      total: 7,
      active: 3,
      idle: 1,
      parked: 1,
      charging: 1,
      error: 1,
      offline: 0,
      violations: 1,
    });
  });

  it('값이 바뀔 때만 새 스냅샷으로 바꾸고 알린다', () => {
    const store = new FleetStatsStore();
    const listener = vi.fn();
    const off = store.subscribe(listener);
    expect(store.getSnapshot()).toBe(EMPTY_FLEET_STATS);
    store.publish({ ...EMPTY_FLEET_STATS });
    expect(listener).not.toHaveBeenCalled();
    const next = { ...EMPTY_FLEET_STATS, fps: 60 };
    store.publish(next);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).toBe(next);
    store.publish({ ...next });
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    store.publish({ ...next, fps: 59 });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
