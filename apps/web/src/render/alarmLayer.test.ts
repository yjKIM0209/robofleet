import { describe, expect, it } from 'vitest';
import { blinkAlpha } from './alarmLayer';
import { cssColor, SEVERITY_COLORS } from './palette';

describe('맵 알람 고리 (화면설계서 4-3 · M03-2)', () => {
  it('심각도 색은 화면설계서 값', () => {
    expect(cssColor(SEVERITY_COLORS.CRITICAL)).toBe('#ef4444');
    expect(cssColor(SEVERITY_COLORS.MAJOR)).toBe('#f97316');
    expect(cssColor(SEVERITY_COLORS.MINOR)).toBe('#eab308');
  });

  it('깜박임: 1초 주기로 선명 → 옅게(0.2) → 선명 (초당 3회 미만 — 광과민 기준)', () => {
    expect(blinkAlpha(0)).toBeCloseTo(1, 6);
    expect(blinkAlpha(500)).toBeCloseTo(0.2, 6);
    expect(blinkAlpha(1000)).toBeCloseTo(1, 6);
    expect(blinkAlpha(12_250)).toBeCloseTo(blinkAlpha(250), 6);
  });
});
