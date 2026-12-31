import { useEffect, useMemo } from 'react';
import { EMPTY_ARRAY } from '@/lib/empty';
import { alarmOverlay } from '@/render/alarmOverlay';
import { ackErrorMessage, focusAlarm } from './actions';
import { useAckAlarm, useAlarmFeed, useNow, useOpenAlarms } from './hooks';
import { ALARM_TITLES, alarmOverlayFor, bannerAlarm, describeAlarm, relativeTime } from './model';

const BUTTON =
  'shrink-0 rounded border border-line px-2.5 py-1 text-xs text-ink hover:bg-line/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';
const ACK_BUTTON =
  'shrink-0 rounded bg-accent px-2.5 py-1 text-xs font-semibold text-page hover:bg-accent/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60';

/**
 * 맵 위 알람 표시 (화면설계서 M03-1 · M03-2). 맵 화면에 항상 붙어 있어 실시간 알람 이벤트를 받고(탭과 무관),
 * 알람 목록에서 로봇 고리 · 데드락 화살표를 정해 렌더러에 넘기고, 확인 전 CRITICAL 배너를 띄웁니다.
 */
export function AlarmMapOverlay() {
  useAlarmFeed();
  const { data } = useOpenAlarms();
  const alarms = data ?? EMPTY_ARRAY;

  useEffect(() => {
    alarmOverlay.set(alarmOverlayFor(alarms));
  }, [alarms]);
  useEffect(() => () => alarmOverlay.clear(), []);

  return <CriticalBanner alarms={alarms} />;
}

/** CRITICAL 배너: 확인 전 CRITICAL 중 가장 최근 것. 확인하면 사라집니다 (소리 없음, M03-2 확정) */
function CriticalBanner({ alarms }: { alarms: Parameters<typeof bannerAlarm>[0] }) {
  const now = useNow(1000);
  const ack = useAckAlarm();
  const banner = useMemo(() => bannerAlarm(alarms), [alarms]);
  if (!banner) return null;
  const { alarm, more } = banner;
  const title = ALARM_TITLES[alarm.type];
  const description = describeAlarm(alarm);
  const failed = ack.isError && ack.variables?.id === alarm.id;
  return (
    <section
      aria-label="CRITICAL 알람"
      className="absolute top-3 left-1/2 z-10 w-max max-w-[calc(100%-14rem)] -translate-x-1/2 rounded-md border border-danger/70 bg-surface/95 px-3 py-2 shadow-lg backdrop-blur"
    >
      {/* 읽기 프로그램에는 알람이 바뀔 때만 알림 (상대 시각이 매초 바뀌어도 다시 읽지 않게) */}
      <p className="sr-only" role="alert">
        CRITICAL 알람 {title}: {description}
      </p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="flex min-w-0 items-baseline gap-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          onClick={() => focusAlarm(alarm)}
          title="맵에서 이 로봇 위치 보기"
        >
          <span className="shrink-0 text-sm font-semibold text-danger">{title}</span>
          <span className="truncate text-xs text-ink">
            {description} · {relativeTime(alarm.raisedAt, now)}
          </span>
        </button>
        {more > 0 && <span className="shrink-0 text-xs text-muted">외 {more}건</span>}
        <button type="button" className={BUTTON} onClick={() => focusAlarm(alarm)}>
          위치 보기
        </button>
        <button
          type="button"
          className={ACK_BUTTON}
          onClick={() => ack.mutate(alarm)}
          disabled={ack.isPending}
        >
          {ack.isPending ? '확인 중…' : '확인'}
        </button>
      </div>
      {failed && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {ackErrorMessage(ack.error)}
        </p>
      )}
    </section>
  );
}
