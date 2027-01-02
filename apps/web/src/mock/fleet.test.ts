import goldenText from '@protocol/maps/warehouse-v1.json?raw';
import { describe, expect, it } from 'vitest';
import { parseMapV1 } from '@/protocol/map';
import { FLAG_LOADED, RobotStatusCode, decodeTelemetry } from '@/protocol/telemetry';
import { MOCK_START_TIME_MS, createMockFleet } from './fleet';

const map = parseMapV1(goldenText);
const edgeKey = (a: number, b: number) => `${a}>${b}`;
/** 지날 수 있는 방향 (일방통행은 from → to만) */
const passable = new Set<string>();
for (const e of map.edges) {
  passable.add(edgeKey(e.from, e.to));
  if (!e.oneway) passable.add(edgeKey(e.to, e.from));
}
const ACTIVE_STATUS = new Set<number>([
  RobotStatusCode.MOVING,
  RobotStatusCode.WAITING,
  RobotStatusCode.LOADING,
]);

describe('목 로봇 무리 (createMockFleet)', () => {
  it('로봇 목록이 텔레메트리 순서 · 코드 규칙과 같다', () => {
    const fleet = createMockFleet(map);
    expect(fleet.robots).toHaveLength(1_000);
    expect(fleet.robots[0]).toMatchObject({ index: 0, code: 'AMR-0001', model: 'AMR-S200' });
    expect(fleet.robots[999].code).toBe('AMR-1000');
    fleet.robots.forEach((r, i) => expect(r.index).toBe(i));
  });

  it('프레임은 바이너리 v1로 디코딩되고 틱 · 시각이 100ms씩 늘어난다', () => {
    const fleet = createMockFleet(map);
    fleet.step();
    const frame = decodeTelemetry(fleet.frame());
    expect(frame.tick).toBe(1);
    expect(frame.serverTimeMs).toBe(MOCK_START_TIME_MS + 100);
    expect(frame.count).toBe(1_000);
    expect(Array.from(frame.robotIndex.slice(0, 3))).toEqual([0, 1, 2]);
  });

  it('같은 시드면 같은 프레임, 다른 시드면 다른 프레임', () => {
    const run = (seed: number) => {
      const fleet = createMockFleet(map, { seed });
      for (let k = 0; k < 50; k++) fleet.step();
      return new Uint8Array(fleet.frame());
    };
    expect(run(3)).toEqual(run(3));
    expect(run(3)).not.toEqual(run(4));
  });

  it('2분(1,200틱) 동안 화면 규칙을 지킨다 — 일방통행 · 짐 실은 로봇 선반 금지 · 한 칸 1대 · 운행 대수', () => {
    const fleet = createMockFleet(map, { seed: 11 });
    let before = fleet.nodes();
    const startNodes = before.node.slice();
    const violations: string[] = [];
    const occupied = new Int32Array(map.nodes.length);
    for (let t = 1; t <= 1_200; t++) {
      fleet.step();
      const now = fleet.nodes();
      const frame = decodeTelemetry(fleet.frame());
      occupied.fill(0);
      let active = 0;
      for (let r = 0; r < frame.count; r++) {
        // 한 칸에 1대: 현재 칸과 예약한 칸이 다른 로봇과 겹치지 않음
        if (occupied[now.node[r]]++ > 0) violations.push(`t${t} ${r}: 칸 ${now.node[r]} 겹침`);
        if (now.target[r] !== -1 && occupied[now.target[r]]++ > 0) {
          violations.push(`t${t} ${r}: 예약 칸 ${now.target[r]} 겹침`);
        }
        // 칸을 옮겼다면 지날 수 있는 엣지로만
        if (now.node[r] !== before.node[r] && !passable.has(edgeKey(before.node[r], now.node[r]))) {
          violations.push(`t${t} ${r}: ${before.node[r]} → ${now.node[r]} 통행 불가`);
        }
        // 짐 실은 로봇은 화면 좌표로 계산한 칸이 선반이 아님 (화면설계서 M01-9와 같은 계산)
        if (frame.flags[r] & FLAG_LOADED) {
          const cell = Math.floor(frame.y[r]) * map.width + Math.floor(frame.x[r]);
          if (map.nodes[cell].type === 'RACK')
            violations.push(`t${t} ${r}: 짐 실은 로봇이 선반 칸 ${cell}`);
        }
        if (ACTIVE_STATUS.has(frame.status[r])) active++;
      }
      if (active !== fleet.activeCount) violations.push(`t${t}: 운행 ${active}대`);
      before = now;
    }
    expect(violations.slice(0, 10)).toEqual([]);
    // 막혀서 멈춰 있지 않음: 운행 로봇 대부분이 처음 칸을 벗어남
    const end = fleet.nodes();
    let moved = 0;
    for (let r = 0; r < fleet.activeCount; r++) if (end.node[r] !== startNodes[r]) moved++;
    expect(moved).toBeGreaterThan(fleet.activeCount * 0.8);
  });

  it('주차 로봇은 선반 칸, 충전 로봇은 충전소, 장애 로봇은 고장 부위가 있다', () => {
    const fleet = createMockFleet(map);
    const { node } = fleet.nodes();
    const frame = decodeTelemetry(fleet.frame());
    let parked = 0;
    for (let r = 0; r < frame.count; r++) {
      const type = map.nodes[node[r]].type;
      if (frame.status[r] === RobotStatusCode.IDLE) {
        expect(type).toBe('RACK');
        expect(frame.flags[r] & FLAG_LOADED).toBe(0);
        parked++;
      }
      if (frame.status[r] === RobotStatusCode.CHARGING) expect(type).toBe('CHARGER');
      expect(fleet.faultOf(r) !== null).toBe(frame.status[r] === RobotStatusCode.ERROR);
    }
    expect(parked).toBe(1_000 - 100 - 16);
  });

  it('범위를 벗어난 옵션은 RangeError', () => {
    expect(() => createMockFleet(map, { robotCount: 5 })).toThrow(RangeError);
    expect(() => createMockFleet(map, { robotCount: 100, activeCount: 99 })).toThrow(RangeError);
    expect(() => createMockFleet(map, { robotCount: 1_001 })).toThrow(RangeError);
    expect(createMockFleet(map, { robotCount: 100, activeCount: 20 }).robots).toHaveLength(100);
  });

  it('원격 명령 흉내: 일시정지한 로봇은 멈추고 재개하면 다시 움직이며, 리셋하면 장애가 풀린다', () => {
    const fleet = createMockFleet(map);
    const before = fleet.telemetry()[0];
    const start = { x: before.x, y: before.y };
    expect(fleet.executeCommand(0, 'PAUSE')).toBeNull();
    for (let i = 0; i < 20; i++) fleet.step();
    const paused = fleet.telemetry()[0];
    expect(paused.status).toBe(RobotStatusCode.PAUSED);
    expect([paused.x, paused.y]).toEqual([start.x, start.y]);
    expect(fleet.commandRejectReason(0, 'PAUSE')).toBe('이미 일시정지 상태입니다');
    expect(fleet.executeCommand(0, 'RESUME')).toBeNull();
    expect(fleet.telemetry()[0].status).not.toBe(RobotStatusCode.PAUSED);

    const broken = fleet.telemetry().findIndex((r) => r.status === RobotStatusCode.ERROR);
    expect(fleet.faultOf(broken)).not.toBeNull();
    expect(fleet.commandRejectReason(broken, 'PAUSE')).toBe('장애 상태입니다. 리셋을 먼저 하세요');
    expect(fleet.executeCommand(broken, 'RESET')).toBeNull();
    expect(fleet.telemetry()[broken].status).toBe(RobotStatusCode.IDLE);
    expect(fleet.faultOf(broken)).toBeNull();
    expect(fleet.commandRejectReason(broken, 'RESET')).toBe('장애 상태가 아닙니다');

    const offline = fleet.telemetry().findIndex((r) => r.status === RobotStatusCode.OFFLINE);
    expect(fleet.commandRejectReason(offline, 'PAUSE')).toBe('통신이 끊긴 로봇입니다');
  });
});
