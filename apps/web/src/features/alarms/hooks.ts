import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ApiError } from '@/api/client';
import { fleetLink, type FleetLinkSource } from '@/render/fleetLink';
import { ackAlarm, alarmKeys, getOpenAlarms } from './api';
import { alarmFeed } from './feed';
import { applyAlarm, clearRobotFaults, type Alarm } from './model';
import { loadPreviewAlarms, previewAck } from './preview';

/** 지금 데이터 원천 (맵 Worker가 정함). 정해지기 전에는 pending — 알람을 부르지 않습니다 */
export function useFleetSource(): FleetLinkSource {
  return useSyncExternalStore(fleetLink.subscribe, fleetLink.getSource);
}

/**
 * 열린 알람 목록 (ACTIVE · ACKED, 심각도 → 최신순). 라이브면 REST + 실시간 이벤트, 미리보기면 목 알람.
 * 같은 쿼리를 여러 컴포넌트가 구독해도 요청은 한 번입니다.
 */
export function useOpenAlarms() {
  const source = useFleetSource();
  return useQuery({
    queryKey: alarmKeys.open(source),
    queryFn: ({ signal }) =>
      source === 'live' ? alarmFeed.load(() => getOpenAlarms(signal)) : loadPreviewAlarms(),
    enabled: source !== 'pending',
    // 이벤트로 갱신하고, 다시 연결 · 순번 건너뜀 때만 다시 부릅니다
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** 실시간 알람 이벤트를 쿼리 캐시에 합칩니다. 맵 화면에 한 번만 붙입니다 (AlarmMapOverlay) */
export function useAlarmFeed(): void {
  const client = useQueryClient();
  useEffect(() => {
    const key = alarmKeys.open('live');
    const detach = alarmFeed.attach({
      update: (change) => client.setQueryData<Alarm[]>(key, (old) => (old ? change(old) : old)),
      refetch: () => void client.invalidateQueries({ queryKey: key }),
    });
    const unsubscribe = fleetLink.onMessage((message) => {
      if (message.kind === 'hello') {
        alarmFeed.hello(message.seq);
        return;
      }
      alarmFeed.event(message.event);
      // 미리보기: 서버가 없으니 리셋 완료를 보고 그 로봇의 장애 알람을 직접 뺍니다 (라이브는 서버가 ALARM_UPDATED로 알림)
      const { event } = message;
      if (
        fleetLink.getSource() === 'preview' &&
        event.type === 'COMMAND_UPDATED' &&
        event.payload.type === 'RESET' &&
        event.payload.status === 'DONE' &&
        event.payload.robotCode
      ) {
        const code = event.payload.robotCode;
        client.setQueryData<Alarm[]>(alarmKeys.open('preview'), (old) =>
          old ? clearRobotFaults(old, code) : old,
        );
      }
    });
    return () => {
      unsubscribe();
      detach();
    };
  }, [client]);
}

/**
 * 알람 확인 (ACTIVE → ACKED). 응답의 알람을 바로 목록에 반영합니다 (곧 같은 내용의 ALARM_UPDATED도 옴).
 * 이미 확인 · 해소됐으면(409) 목록을 다시 맞춥니다. 미리보기에서는 이 화면 안에서만 바뀝니다.
 */
export function useAckAlarm() {
  const client = useQueryClient();
  const source = useFleetSource();
  return useMutation({
    mutationFn: (alarm: Alarm) =>
      source === 'live' ? ackAlarm(alarm.id) : Promise.resolve(previewAck(alarm)),
    onSuccess: (updated) => {
      client.setQueryData<Alarm[]>(alarmKeys.open(source), (old) =>
        old ? applyAlarm(old, updated) : old,
      );
    },
    onError: (error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 409)) {
        void client.invalidateQueries({ queryKey: alarmKeys.open(source) });
      }
    },
  });
}

/** 상대 시각 표시용 현재 시각. 탭이 보일 때만 intervalMs마다 바뀝니다 */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
