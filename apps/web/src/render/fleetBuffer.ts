import type { TelemetryFrame } from '@/protocol/telemetry';

/**
 * 최근 텔레메트리 스냅샷 3개를 보관하고, 그리는 순간의 위치를 보간합니다 (설계서 8-1 · 8-2).
 * - 렌더 시점 = 지금 − 120ms. 그 시점을 감싸는 두 스냅샷 사이를 선형 보간합니다.
 * - 회전은 −π ~ π에서 가장 짧은 방향으로 보간합니다.
 * - 새 스냅샷이 늦으면 마지막 속도로 최대 200ms까지만 예측 이동하고, 그 뒤에는 멈춰 그립니다.
 * - 서버 시계와의 차이는 (수신 시각 − serverTimeMs)의 지수 이동 평균으로 보정합니다.
 * React 밖에서 PixiJS 티커가 직접 읽습니다. 프레임마다 새 배열을 만들지 않도록 결과는 미리 만든 FleetSample에 씁니다.
 */
export const RENDER_DELAY_MS = 120;
export const MAX_EXTRAPOLATE_MS = 200;
const CAPACITY = 3;
const OFFSET_SMOOTHING = 0.1;
const TWO_PI = Math.PI * 2;

export type FleetSample = {
  count: number;
  x: Float32Array;
  y: Float32Array;
  heading: Float32Array;
  battery: Uint8Array;
  status: Uint8Array;
  flags: Uint8Array;
  /** 마지막 스냅샷 이후 지난 시간(ms, 서버 시계 기준). 화면설계서 M04-2 "n초 전 데이터" 판단용 */
  staleMs: number;
};

export function createFleetSample(capacity: number): FleetSample {
  return {
    count: 0,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    heading: new Float32Array(capacity),
    battery: new Uint8Array(capacity),
    status: new Uint8Array(capacity),
    flags: new Uint8Array(capacity),
    staleMs: 0,
  };
}

/** a → b 회전을 짧은 쪽으로 t만큼 (t > 1이면 같은 방향으로 더 돔) */
export function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % TWO_PI;
  if (d > Math.PI) d -= TWO_PI;
  else if (d < -Math.PI) d += TWO_PI;
  return a + d * t;
}

export class FleetBuffer {
  private frames: TelemetryFrame[] = [];
  /** 로컬 시계 − 서버 시계 (ms) */
  private offset: number | null = null;

  get size(): number {
    return this.frames.length;
  }

  /** 로봇 수가 바뀌었거나(FLEET_RESET) 숨긴 탭이 다시 보일 때 비웁니다. */
  clear(): void {
    this.frames = [];
    this.offset = null;
  }

  push(frame: TelemetryFrame, receivedAtMs: number): void {
    const last = this.frames[this.frames.length - 1];
    if (last && frame.count !== last.count) this.frames = [];
    else if (last && frame.serverTimeMs <= last.serverTimeMs) return; // 늦게 온 · 중복 스냅샷
    this.frames.push(frame);
    if (this.frames.length > CAPACITY) this.frames.shift();
    const o = receivedAtMs - frame.serverTimeMs;
    this.offset = this.offset === null ? o : this.offset + (o - this.offset) * OFFSET_SMOOTHING;
  }

  /**
   * 로봇 속도(m/s): 최근 두 스냅샷 사이 이동 거리 ÷ 시간. 텔레메트리에 속도 필드가 없어 위치로 계산합니다 (로봇 상세 4Hz 표시용).
   * 스냅샷이 하나뿐이거나 그 로봇이 없으면 0.
   */
  speedOf(robot: number): number {
    const n = this.frames.length;
    if (n < 2) return 0;
    const a = this.frames[n - 2];
    const b = this.frames[n - 1];
    const ka = indexOf(a, robot);
    const kb = indexOf(b, robot);
    const dt = (b.serverTimeMs - a.serverTimeMs) / 1000;
    if (ka < 0 || kb < 0 || dt <= 0) return 0;
    return Math.hypot(b.x[kb] - a.x[ka], b.y[kb] - a.y[ka]) / dt;
  }

  /** nowMs(로컬 시계)에 그릴 값을 out에 씁니다. 스냅샷이 없으면 false. out 용량은 로봇 수 이상이어야 합니다. */
  sample(nowMs: number, out: FleetSample): boolean {
    const n = this.frames.length;
    if (n === 0 || this.offset === null) return false;
    const newest = this.frames[n - 1];
    const serverNow = nowMs - this.offset;
    const t = serverNow - RENDER_DELAY_MS;
    out.count = newest.count;
    out.staleMs = Math.max(0, serverNow - newest.serverTimeMs);

    if (n === 1 || t <= this.frames[0].serverTimeMs) {
      copyFrame(n === 1 ? newest : this.frames[0], out);
      return true;
    }
    if (t >= newest.serverTimeMs) {
      const prev = this.frames[n - 2];
      const span = newest.serverTimeMs - prev.serverTimeMs;
      const ahead = Math.min(t - newest.serverTimeMs, MAX_EXTRAPOLATE_MS);
      blend(prev, newest, 1 + ahead / span, out);
      return true;
    }
    for (let i = 0; i < n - 1; i++) {
      const a = this.frames[i];
      const b = this.frames[i + 1];
      if (t <= b.serverTimeMs) {
        blend(a, b, (t - a.serverTimeMs) / (b.serverTimeMs - a.serverTimeMs), out);
        return true;
      }
    }
    copyFrame(newest, out);
    return true;
  }
}

/** 프레임 안에서 그 로봇의 위치 (전체 스냅샷은 robotIndex 순서라 보통 k = robot) */
function indexOf(f: TelemetryFrame, robot: number): number {
  if (robot < f.count && f.robotIndex[robot] === robot) return robot;
  for (let k = 0; k < f.count; k++) if (f.robotIndex[k] === robot) return k;
  return -1;
}

function copyFrame(f: TelemetryFrame, out: FleetSample): void {
  for (let k = 0; k < f.count; k++) {
    const i = f.robotIndex[k];
    out.x[i] = f.x[k];
    out.y[i] = f.y[k];
    out.heading[i] = f.heading[k];
    out.battery[i] = f.battery[k];
    out.status[i] = f.status[k];
    out.flags[i] = f.flags[k];
  }
}

/** a와 b 사이 t (0~1 보간, 1 초과면 예측). 상태 · 짐 · 배터리는 가까운 쪽 스냅샷 값을 씁니다. */
function blend(a: TelemetryFrame, b: TelemetryFrame, t: number, out: FleetSample): void {
  const near = t < 0.5 ? a : b;
  for (let k = 0; k < b.count; k++) {
    const i = b.robotIndex[k];
    if (a.robotIndex[k] !== i) {
      // 같은 위치에 다른 로봇이 있으면 보간하지 않습니다 (전체 스냅샷은 robotIndex 순서라 보통 일어나지 않음)
      out.x[i] = b.x[k];
      out.y[i] = b.y[k];
      out.heading[i] = b.heading[k];
    } else {
      out.x[i] = a.x[k] + (b.x[k] - a.x[k]) * t;
      out.y[i] = a.y[k] + (b.y[k] - a.y[k]) * t;
      out.heading[i] = lerpAngle(a.heading[k], b.heading[k], t);
    }
    out.battery[i] = near.battery[k];
    out.status[i] = near.status[k];
    out.flags[i] = near.flags[k];
  }
}
