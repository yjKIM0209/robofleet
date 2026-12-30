import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FLAG_LOADED,
  HEADING_SCALE,
  ROBOT_STATUS_NAMES,
  RobotStatusCode,
  TelemetryDecodeError,
  decodeTelemetry,
  encodeTelemetry,
  frameBytes,
  headingToRaw,
} from './telemetry';

type GoldenRobot = {
  robotIndex: number;
  x: number;
  y: number;
  headingRaw: number;
  battery: number;
  status: number;
  flags: number;
};
type Golden = {
  description: string;
  tick: number;
  serverTimeMs: number;
  count: number;
  bytes: number;
  robots: GoldenRobot[];
};

const GOLDEN = ['telemetry-basic', 'telemetry-empty', 'telemetry-limits'];
const golden = (name: string, ext: 'bin' | 'json') =>
  readFileSync(new URL(`../../../../protocol/golden/${name}.${ext}`, import.meta.url));

describe('텔레메트리 v1 골든 샘플 (protocol/golden/)', () => {
  for (const name of GOLDEN) {
    const bin = golden(name, 'bin');
    const want = JSON.parse(golden(name, 'json').toString('utf8')) as Golden;

    it(`${name}: 디코딩 결과가 기대값과 같다`, () => {
      const f = decodeTelemetry(bin);
      expect(bin.byteLength).toBe(want.bytes);
      expect(f.tick).toBe(want.tick);
      expect(f.serverTimeMs).toBe(want.serverTimeMs);
      expect(f.count).toBe(want.count);
      want.robots.forEach((r, i) => {
        expect(f.robotIndex[i]).toBe(r.robotIndex);
        expect(f.x[i]).toBe(r.x);
        expect(f.y[i]).toBe(r.y);
        expect(f.heading[i]).toBeCloseTo(r.headingRaw / HEADING_SCALE, 6);
        expect(f.battery[i]).toBe(r.battery);
        expect(f.status[i]).toBe(r.status);
        expect(f.flags[i]).toBe(r.flags);
      });
    });

    it(`${name}: TS 인코더가 서버와 같은 바이트를 만든다`, () => {
      // ±31416(= ±3.1416)은 π보다 살짝 커서 그대로 넣으면 반대쪽(∓π)으로 정규화되므로 ±π로 되돌려 넣습니다
      const toRad = (raw: number) =>
        Math.sign(raw) * Math.min(Math.abs(raw) / HEADING_SCALE, Math.PI);
      const robots = want.robots.map((r) => ({ ...r, headingRad: toRad(r.headingRaw) }));
      const out = new Uint8Array(encodeTelemetry(want.tick, want.serverTimeMs, robots));
      expect(Array.from(out)).toEqual(Array.from(bin));
    });
  }
});

describe('텔레메트리 v1 레이아웃', () => {
  it('1,000대 프레임은 16,020바이트 (설계서 7-2)', () => {
    expect(frameBytes(1000)).toBe(16_020);
  });

  it('10Hz 전송량은 클라이언트당 약 160KB/s', () => {
    expect(frameBytes(1000) * 10).toBeLessThan(161_000);
  });

  it('회전각 정규화는 Java와 같다', () => {
    expect(headingToRaw(Math.PI / 2)).toBe(15_708);
    expect(headingToRaw((3 * Math.PI) / 2)).toBe(-15_708);
    expect(headingToRaw(2 * Math.PI + 0.1)).toBe(1_000);
    expect(headingToRaw(Math.PI)).toBe(31_416);
    expect(headingToRaw(-Math.PI)).toBe(-31_416);
  });

  it('잘린 프레임 · 다른 버전은 TelemetryDecodeError', () => {
    const ok = encodeTelemetry(1, 0, [
      { robotIndex: 0, x: 1, y: 1, headingRad: 0, battery: 50, status: 1, flags: FLAG_LOADED },
    ]);
    expect(() => decodeTelemetry(ok.slice(0, 30))).toThrow(TelemetryDecodeError);
    const v2 = new Uint8Array(ok.slice(0));
    v2[2] = 2;
    expect(() => decodeTelemetry(v2)).toThrow(TelemetryDecodeError);
    expect(() => decodeTelemetry(new ArrayBuffer(4))).toThrow(TelemetryDecodeError);
  });

  it('상태 코드 0~7과 이름이 설계서 6-2 순서와 같다', () => {
    expect(ROBOT_STATUS_NAMES).toHaveLength(8);
    ROBOT_STATUS_NAMES.forEach((name, code) => expect(RobotStatusCode[name]).toBe(code));
    expect(RobotStatusCode.ERROR).toBe(6);
  });
});
