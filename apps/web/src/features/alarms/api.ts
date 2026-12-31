import { api } from '@/api/client';
import type { Schemas } from '@/api/schema';
import type { FleetLinkSource } from '@/render/fleetLink';

/** 알람 REST 호출 (protocol/openapi-v1.yaml alarms). 컴포넌트는 이 함수들을 쿼리 · 변경 훅으로만 씁니다 */

/** 콘솔이 한 번에 받는 최대 건수 (서버 size 상한) */
export const OPEN_ALARM_LIMIT = 500;

/** 열린 알람 전체 (ACTIVE · ACKED). 서버는 열린 알람만 찾을 때 기간 기본값(24시간)을 두지 않습니다 */
export async function getOpenAlarms(signal?: AbortSignal): Promise<Schemas['Alarm'][]> {
  const page = await api.get<Schemas['AlarmPage']>('/api/v1/alarms', {
    query: { status: ['ACTIVE', 'ACKED'], size: OPEN_ALARM_LIMIT },
    signal,
  });
  return page.content;
}

/** 확인 (ACTIVE → ACKED). 이미 확인 · 해소됐으면 409 */
export function ackAlarm(alarmId: number): Promise<Schemas['Alarm']> {
  return api.post<Schemas['Alarm']>(`/api/v1/alarms/${alarmId}/ack`);
}

/** 쿼리 키 (docs/guide/web-api.md 3장). 열린 알람 목록은 데이터 원천(라이브 · 미리보기)마다 따로 둡니다 */
export const alarmKeys = {
  all: ['alarms'] as const,
  open: (source: FleetLinkSource) => [...alarmKeys.all, 'open', source] as const,
};
