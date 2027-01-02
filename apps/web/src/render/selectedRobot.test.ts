import goldenText from '@protocol/maps/warehouse-v1.json?raw';
import { describe, expect, it } from 'vitest';
import { parseMapV1 } from '@/protocol/map';
import { createFleetSample } from './fleetBuffer';
import { SelectedRobotStore, readSelectedRobot } from './selectedRobot';

const map = parseMapV1(goldenText);

describe('선택 로봇 4Hz 요약', () => {
  it('보이는 자릿수로 반올림하고 선반 칸 여부를 계산한다', () => {
    const s = createFleetSample(2);
    s.count = 2;
    s.x[1] = 12.345;
    s.y[1] = 7.06;
    s.heading[1] = -Math.PI / 2;
    s.battery[1] = 63;
    s.status[1] = 1;
    s.flags[1] = 1;
    const rack = map.nodes.find((n) => n.type === 'RACK')!;
    const t = readSelectedRobot(s, 1, 1.46, map);
    expect(t).toMatchObject({
      robot: 1,
      x: 12.3,
      y: 7.1,
      headingDeg: -90,
      speedMps: 1.5,
      battery: 63,
    });
    s.x[0] = rack.x;
    s.y[0] = rack.y;
    expect(readSelectedRobot(s, 0, 0, map)?.onRack).toBe(true);
    expect(readSelectedRobot(s, 5, 0, map)).toBeNull();
  });

  it('값이 같으면 알리지 않는다', () => {
    const store = new SelectedRobotStore();
    let calls = 0;
    store.subscribe(() => calls++);
    const t = {
      robot: 1,
      x: 1,
      y: 2,
      headingDeg: 0,
      battery: 50,
      status: 1,
      flags: 0,
      speedMps: 1,
      onRack: false,
    };
    store.publish(t);
    store.publish({ ...t });
    store.publish({ ...t, battery: 49 });
    store.publish(null);
    store.publish(null);
    expect(calls).toBe(3);
  });
});
