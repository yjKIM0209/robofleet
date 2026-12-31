import { PREVIEW_FLEET } from '@/mock/previewFleet';
import { loadBundledMapV1 } from '@/protocol/map';
import { sortAlarms, type Alarm } from './model';

/**
 * 미리보기(서버 없음)일 때의 열린 알람: 맵 Worker의 목 피드와 같은 규모 · 시드로 목 함대를 만들어 그 장애 · 배터리 부족 로봇의 알람을 씁니다
 * (docs/guide/web-api.md 7장 — 목 데이터는 "데이터 원천" 자리에만). 목 코드는 이때만 불러옵니다.
 */
let cached: Promise<Alarm[]> | null = null;

export function loadPreviewAlarms(): Promise<Alarm[]> {
  cached ??= (async () => {
    const [map, { createMockFleet }, { createMockRecords }] = await Promise.all([
      loadBundledMapV1(),
      import('@/mock/fleet'),
      import('@/mock/records'),
    ]);
    const fleet = createMockFleet(map, { ...PREVIEW_FLEET, startTimeMs: Date.now() });
    const { alarms } = createMockRecords(fleet, map, {
      alarmHistory: 0,
      commandHistory: 0,
      missionHistoryMinutes: 0,
    });
    return sortAlarms(alarms.filter((a) => a.status !== 'CLEARED'));
  })();
  return cached;
}

/** 미리보기 확인: 서버 없이 이 화면 안에서만 ACKED로 바꿉니다 */
export function previewAck(alarm: Alarm, nowMs: number = Date.now()): Alarm {
  if (alarm.status !== 'ACTIVE') return alarm;
  return { ...alarm, status: 'ACKED', ackedBy: '미리보기', ackedAt: new Date(nowMs).toISOString() };
}
