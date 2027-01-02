import type { WarehouseMapV1 } from '@/protocol/map';
import type { FleetSample } from './fleetBuffer';
import { isOnRack } from './robotLayer';

/**
 * 선택한 로봇의 실시간 값 4Hz 요약 (화면설계서 M02-3 상태 요약 · M02-1 상태 표시). 텔레메트리를 React 상태에 넣지 않고(설계서 8-1),
 * 렌더 티커가 250ms마다 한 로봇 값만 골라 넣습니다. 화면에 보이는 자릿수로 반올림해, 바뀌었을 때만 알립니다.
 */
export type SelectedRobotTelemetry = {
  robot: number;
  /** m, 0.1 단위 */
  x: number;
  y: number;
  /** 도, 정수 (0 = 오른쪽(+x), 시계 방향이 +) */
  headingDeg: number;
  battery: number;
  /** 텔레메트리 status 코드 */
  status: number;
  flags: number;
  /** m/s, 0.1 단위 */
  speedMps: number;
  /** 선반 칸 위 (선반 아래) */
  onRack: boolean;
};

type Listener = () => void;

export function readSelectedRobot(
  s: FleetSample,
  robot: number,
  speedMps: number,
  map: WarehouseMapV1,
): SelectedRobotTelemetry | null {
  if (robot < 0 || robot >= s.count) return null;
  const x = s.x[robot];
  const y = s.y[robot];
  return {
    robot,
    x: round1(x),
    y: round1(y),
    headingDeg: Math.round((s.heading[robot] * 180) / Math.PI),
    battery: s.battery[robot],
    status: s.status[robot],
    flags: s.flags[robot],
    speedMps: round1(speedMps),
    onRack: isOnRack(map, x, y),
  };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export class SelectedRobotStore {
  private snapshot: SelectedRobotTelemetry | null = null;
  private readonly listeners = new Set<Listener>();

  readonly subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): SelectedRobotTelemetry | null => this.snapshot;

  publish(next: SelectedRobotTelemetry | null): void {
    if (same(this.snapshot, next)) return;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}

function same(a: SelectedRobotTelemetry | null, b: SelectedRobotTelemetry | null): boolean {
  if (a === null || b === null) return a === b;
  for (const key of Object.keys(a) as (keyof SelectedRobotTelemetry)[]) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

/** 화면에 맵이 하나라 스토어도 하나입니다. */
export const selectedRobot = new SelectedRobotStore();
