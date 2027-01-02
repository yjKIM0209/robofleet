import { describe, expect, it } from 'vitest';
import { decodeTelemetry, encodeTelemetry, type RobotTelemetryInput } from '@/protocol/telemetry';
import {
  FleetBuffer,
  MAX_EXTRAPOLATE_MS,
  RENDER_DELAY_MS,
  createFleetSample,
  lerpAngle,
} from './fleetBuffer';

const robot = (over: Partial<RobotTelemetryInput> = {}): RobotTelemetryInput => ({
  robotIndex: 0,
  x: 0,
  y: 0,
  headingRad: 0,
  battery: 80,
  status: 1,
  flags: 0,
  ...over,
});
const frame = (tick: number, timeMs: number, robots: RobotTelemetryInput[]) =>
  decodeTelemetry(encodeTelemetry(tick, timeMs, robots));

describe('FleetBuffer (설계서 8-2 스냅샷 보간)', () => {
  it('스냅샷이 없으면 그리지 않는다', () => {
    expect(new FleetBuffer().sample(1000, createFleetSample(1))).toBe(false);
  });

  it('스냅샷이 하나면 그대로 그린다', () => {
    const buf = new FleetBuffer();
    buf.push(frame(1, 1000, [robot({ x: 5, y: 6 })]), 1000);
    const out = createFleetSample(1);
    expect(buf.sample(1500, out)).toBe(true);
    expect([out.x[0], out.y[0], out.count]).toEqual([5, 6, 1]);
  });

  it('렌더 시점(지금 − 120ms)을 감싸는 두 스냅샷 사이를 선형 보간한다', () => {
    const buf = new FleetBuffer();
    buf.push(frame(1, 1000, [robot({ x: 0 })]), 1000);
    buf.push(frame(2, 1100, [robot({ x: 10 })]), 1100);
    const out = createFleetSample(1);
    buf.sample(1050 + RENDER_DELAY_MS, out); // 렌더 시점 1050 = 중간
    expect(out.x[0]).toBeCloseTo(5, 5);
  });

  it('서버 시계가 달라도 수신 시각 차이로 맞춘다', () => {
    const buf = new FleetBuffer();
    const skew = 5_000;
    buf.push(frame(1, 1000, [robot({ x: 0 })]), 1000 + skew);
    buf.push(frame(2, 1100, [robot({ x: 10 })]), 1100 + skew);
    const out = createFleetSample(1);
    buf.sample(1075 + RENDER_DELAY_MS + skew, out);
    expect(out.x[0]).toBeCloseTo(7.5, 5);
  });

  it('회전은 짧은 쪽으로 보간한다 (3.0 → −3.0은 π 근처를 지남)', () => {
    expect(Math.abs(lerpAngle(3.0, -3.0, 0.5))).toBeCloseTo(Math.PI, 2);
    expect(lerpAngle(0.2, 0.6, 0.5)).toBeCloseTo(0.4, 6);
    const buf = new FleetBuffer();
    buf.push(frame(1, 1000, [robot({ headingRad: 3.0 })]), 1000);
    buf.push(frame(2, 1100, [robot({ headingRad: -3.0 })]), 1100);
    const out = createFleetSample(1);
    buf.sample(1050 + RENDER_DELAY_MS, out);
    expect(Math.abs(out.heading[0])).toBeGreaterThan(3.0);
  });

  it('스냅샷이 늦으면 최대 200ms까지만 예측 이동하고 멈춘다', () => {
    const buf = new FleetBuffer();
    buf.push(frame(1, 1000, [robot({ x: 0 })]), 1000);
    buf.push(frame(2, 1100, [robot({ x: 1 })]), 1100); // 100ms에 1m
    const out = createFleetSample(1);
    buf.sample(1150 + RENDER_DELAY_MS, out);
    expect(out.x[0]).toBeCloseTo(1.5, 5);
    buf.sample(5000, out);
    expect(out.x[0]).toBeCloseTo(1 + MAX_EXTRAPOLATE_MS / 100, 5);
    expect(out.staleMs).toBeCloseTo(3900, 0);
  });

  it('상태 · 짐은 가까운 스냅샷 값을 쓴다', () => {
    const buf = new FleetBuffer();
    buf.push(frame(1, 1000, [robot({ status: 1, flags: 0 })]), 1000);
    buf.push(frame(2, 1100, [robot({ status: 2, flags: 1 })]), 1100);
    const out = createFleetSample(1);
    buf.sample(1020 + RENDER_DELAY_MS, out);
    expect([out.status[0], out.flags[0]]).toEqual([1, 0]);
    buf.sample(1080 + RENDER_DELAY_MS, out);
    expect([out.status[0], out.flags[0]]).toEqual([2, 1]);
  });

  it('최근 3개만 보관하고, 늦게 온 스냅샷은 버리며, 로봇 수가 바뀌면 비운다', () => {
    const buf = new FleetBuffer();
    for (let k = 1; k <= 5; k++) buf.push(frame(k, k * 100, [robot()]), k * 100);
    expect(buf.size).toBe(3);
    buf.push(frame(3, 300, [robot()]), 600);
    expect(buf.size).toBe(3);
    buf.push(frame(6, 600, [robot(), robot({ robotIndex: 1 })]), 600);
    expect(buf.size).toBe(1);
    buf.clear();
    expect(buf.sample(700, createFleetSample(2))).toBe(false);
  });

  it('robotIndex 위치에 쓴다', () => {
    const buf = new FleetBuffer();
    buf.push(
      frame(1, 1000, [robot({ robotIndex: 1, x: 7 }), robot({ robotIndex: 0, x: 3 })]),
      1000,
    );
    const out = createFleetSample(2);
    buf.sample(1000, out);
    expect([out.x[0], out.x[1]]).toEqual([3, 7]);
  });

  it('속도는 최근 두 스냅샷 사이 거리 ÷ 시간이고, 스냅샷이 하나면 0', () => {
    const buf = new FleetBuffer();
    buf.push(frame(1, 1000, [robot({ x: 0 }), robot({ robotIndex: 1, x: 5 })]), 1000);
    expect(buf.speedOf(0)).toBe(0);
    buf.push(frame(2, 1100, [robot({ x: 0.15 }), robot({ robotIndex: 1, x: 5, y: 0.1 })]), 1100);
    expect(buf.speedOf(0)).toBeCloseTo(1.5);
    expect(buf.speedOf(1)).toBeCloseTo(1);
    expect(buf.speedOf(7)).toBe(0);
  });
});
