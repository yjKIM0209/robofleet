import { describe, expect, it } from 'vitest';
import { frameBytes } from './telemetry';

describe('텔레메트리 v1 레이아웃', () => {
  it('1,000대 프레임은 16,020바이트 (설계서 7-2)', () => {
    expect(frameBytes(1000)).toBe(16_020);
  });

  it('10Hz 전송량은 클라이언트당 약 160KB/s', () => {
    expect(frameBytes(1000) * 10).toBeLessThan(161_000);
  });
});
