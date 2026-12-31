import { describe, expect, it } from 'vitest';
import { loadPreviewAlarms, previewAck } from './preview';

describe('미리보기 알람 (목 데이터)', () => {
  it('목 함대(시드 1)의 열린 알람만, 심각도 → 최신순', async () => {
    const alarms = await loadPreviewAlarms();
    expect(alarms.length).toBeGreaterThan(0);
    expect(alarms.every((a) => a.status !== 'CLEARED')).toBe(true);
    expect(alarms.some((a) => a.type === 'ROBOT_FAULT' && a.severity === 'CRITICAL')).toBe(true);
    const ranks = alarms.map((a) => ['CRITICAL', 'MAJOR', 'MINOR'].indexOf(a.severity));
    expect([...ranks].sort((x, y) => x - y)).toEqual(ranks);
    expect(await loadPreviewAlarms()).toBe(alarms); // 한 번만 만듦
  });

  it('미리보기 확인: ACTIVE만 ACKED로 바꾼다', async () => {
    const [first] = (await loadPreviewAlarms()).filter((a) => a.status === 'ACTIVE');
    const acked = previewAck(first, Date.UTC(2027, 0, 15));
    expect(acked).toMatchObject({
      status: 'ACKED',
      ackedBy: '미리보기',
      ackedAt: '2027-01-15T00:00:00.000Z',
    });
    expect(previewAck(acked)).toBe(acked);
  });
});
