import type { WarehouseMapV1 } from '@/protocol/map';
import { FLAG_LOADED, RobotStatusCode } from '@/protocol/telemetry';
import type { FleetSample } from './fleetBuffer';
import { isOnRack } from './robotLayer';

/**
 * React에 넘기는 4Hz 요약 (설계서 8-1: 텔레메트리는 React 상태에 넣지 않고, React는 요약만 구독).
 * 상태줄(M01-7)과 KPI 바(M01-2)가 이 값을 씁니다. 값이 바뀔 때만 새 객체로 바꿔 알립니다.
 */
export type FleetCounts = {
  total: number;
  /** 운행: 이동 · 적재 · 예약 대기 · 일시정지 */
  active: number;
  /** 대기: 통로에 서 있는 IDLE */
  idle: number;
  /** 주차: 선반 아래 IDLE */
  parked: number;
  charging: number;
  error: number;
  offline: number;
  /** 규칙 위반: 짐 실은 로봇이 선반 칸에 있음 (화면설계서 M01-9, 화면이 바이너리 v1만으로 다시 계산) */
  violations: number;
};

export type FleetStats = FleetCounts & {
  /** 데이터 원천: 미리보기(목 데이터) · 라이브 · 데모(녹화) */
  source: 'preview' | 'live' | 'demo';
  fps: number;
  /** 마지막 스냅샷 이후 지난 시간(ms) */
  staleMs: number;
  /** 받은 텔레메트리 바이트/초 */
  bytesPerSec: number;
  /** 동시 운행 상한 (설계서 6-6) */
  maxActive: number;
  /** 부하 측정 모드: 통행 규칙 · 운행 상한을 끄고 모든 로봇을 움직임 (설계서 9-2). 규칙 검사를 하지 않음 */
  stressMode: boolean;
};

export const EMPTY_FLEET_STATS: FleetStats = Object.freeze<FleetStats>({
  source: 'preview',
  fps: 0,
  staleMs: 0,
  bytesPerSec: 0,
  maxActive: 0,
  stressMode: false,
  total: 0,
  active: 0,
  idle: 0,
  parked: 0,
  charging: 0,
  error: 0,
  offline: 0,
  violations: 0,
});

export function countFleet(s: FleetSample, map: WarehouseMapV1): FleetCounts {
  const c: FleetCounts = {
    total: s.count,
    active: 0,
    idle: 0,
    parked: 0,
    charging: 0,
    error: 0,
    offline: 0,
    violations: 0,
  };
  for (let i = 0; i < s.count; i++) {
    const rack = isOnRack(map, s.x[i], s.y[i]);
    if (rack && s.flags[i] & FLAG_LOADED) c.violations++;
    switch (s.status[i]) {
      case RobotStatusCode.MOVING:
      case RobotStatusCode.LOADING:
      case RobotStatusCode.WAITING:
      case RobotStatusCode.PAUSED:
        c.active++;
        break;
      case RobotStatusCode.IDLE:
        if (rack) c.parked++;
        else c.idle++;
        break;
      case RobotStatusCode.CHARGING:
        c.charging++;
        break;
      case RobotStatusCode.ERROR:
        c.error++;
        break;
      default:
        c.offline++;
    }
  }
  return c;
}

type Listener = () => void;

/** useSyncExternalStore용 스토어. publish는 렌더 티커가 250ms마다 부릅니다. */
export class FleetStatsStore {
  private snapshot: FleetStats = EMPTY_FLEET_STATS;
  private readonly listeners = new Set<Listener>();

  readonly subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): FleetStats => this.snapshot;

  publish(next: FleetStats): void {
    if (sameStats(this.snapshot, next)) return; // 같은 값이면 알리지 않음 (불필요한 재렌더 방지)
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }

  reset(): void {
    this.publish(EMPTY_FLEET_STATS);
  }
}

function sameStats(a: FleetStats, b: FleetStats): boolean {
  for (const key of Object.keys(a) as (keyof FleetStats)[]) if (a[key] !== b[key]) return false;
  return true;
}

/** 화면에 맵이 하나라 스토어도 하나입니다. */
export const fleetStats = new FleetStatsStore();
