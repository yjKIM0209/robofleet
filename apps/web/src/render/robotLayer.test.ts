import goldenText from '@protocol/maps/warehouse-v1.json?raw';
import { describe, expect, it } from 'vitest';
import { nodeId, parseMapV1 } from '@/protocol/map';
import { FLAG_ALARM, FLAG_LOADED, RobotStatusCode } from '@/protocol/telemetry';
import { MAP_PALETTE, STATUS_COLORS, STATUS_LABELS, cssColor, statusColor } from './palette';
import { RobotLook, isOnRack, robotLook } from './robotLayer';

const map = parseMapV1(goldenText);

describe('로봇 모양 · 색 (화면설계서 4-2 · D-8)', () => {
  it('짐 있음 = 채운 원, 빈 로봇 = 테두리, 통신 끊김 = 점선 (짐 여부와 무관)', () => {
    expect(robotLook(RobotStatusCode.MOVING, FLAG_LOADED)).toBe(RobotLook.Filled);
    expect(robotLook(RobotStatusCode.MOVING, FLAG_ALARM)).toBe(RobotLook.Ring);
    expect(robotLook(RobotStatusCode.IDLE, 0)).toBe(RobotLook.Ring);
    expect(robotLook(RobotStatusCode.OFFLINE, FLAG_LOADED)).toBe(RobotLook.Dashed);
    expect(robotLook(RobotStatusCode.IDLE, 0, true)).toBe(RobotLook.RingPlain);
    expect(robotLook(RobotStatusCode.MOVING, FLAG_LOADED, true)).toBe(RobotLook.Filled);
  });

  it('상태 색 8종이 화면설계서 값과 같고, 모르는 코드는 통신 끊김 색', () => {
    expect(STATUS_COLORS.map(cssColor)).toEqual([
      '#94a3b8',
      '#3b82f6',
      '#a855f7',
      '#22c55e',
      '#f59e0b',
      '#06b6d4',
      '#ef4444',
      '#64748b',
    ]);
    expect(STATUS_LABELS).toHaveLength(8);
    expect(statusColor(99)).toBe(STATUS_COLORS[RobotStatusCode.OFFLINE]);
    expect(cssColor(MAP_PALETTE.dark.floor)).toBe('#0e1621');
  });

  it('선반 칸 판정은 맵 칸 종류로 한다 (선반 아래 반투명)', () => {
    const rack = map.nodes.find((n) => n.type === 'RACK');
    const aisle = map.nodes.find((n) => n.type === 'AISLE');
    expect(rack && isOnRack(map, rack.x + 0.3, rack.y - 0.3)).toBe(true);
    expect(aisle && isOnRack(map, aisle.x, aisle.y)).toBe(false);
    expect(isOnRack(map, -1, 5)).toBe(false);
    expect(isOnRack(map, 60.2, 5)).toBe(false);
    expect(map.nodes[nodeId(map, 0, 0)].type).not.toBe('RACK');
  });
});
