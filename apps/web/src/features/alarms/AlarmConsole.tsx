import { useCallback, useMemo, useState } from 'react';
import { EMPTY_ARRAY } from '@/lib/empty';
import { ackErrorMessage, focusAlarm } from './actions';
import { AlarmCard } from './AlarmCard';
import { useAckAlarm, useFleetSource, useNow, useOpenAlarms } from './hooks';
import { countBySeverity, SEVERITIES, type Alarm, type AlarmSeverity } from './model';

type Filter = AlarmSeverity | 'ALL';

const CHIP =
  'rounded-full border px-2.5 py-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';

/**
 * 알람 콘솔 (화면설계서 M01-6 · M03-3): 심각도 필터, 열린 알람 목록(심각도 → 최신순), 위치 보기, 확인(건별, M03-3 확정).
 * 목록은 REST로 처음 받고 WebSocket 이벤트로 바로 바뀝니다 (설계서 8-4).
 */
export function AlarmConsole() {
  const source = useFleetSource();
  const { data, isPending, isError, refetch } = useOpenAlarms();
  const [filter, setFilter] = useState<Filter>('ALL');
  const now = useNow(1000);
  const ack = useAckAlarm();
  const { mutate } = ack;

  const alarms: readonly Alarm[] = data ?? EMPTY_ARRAY;
  const counts = useMemo(() => countBySeverity(alarms), [alarms]);
  const shown = useMemo(
    () => (filter === 'ALL' ? alarms : alarms.filter((a) => a.severity === filter)),
    [alarms, filter],
  );
  const onAck = useCallback((alarm: Alarm) => mutate(alarm), [mutate]);
  const ackingId = ack.isPending ? ack.variables?.id : undefined;
  const failed = ack.isError
    ? { id: ack.variables?.id, message: ackErrorMessage(ack.error) }
    : null;

  const filters: [Filter, string][] = [
    ['ALL', `전체 ${counts.ALL}`],
    ...SEVERITIES.map((s): [Filter, string] => [s, `${s} ${counts[s]}`]),
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap gap-1.5 px-4 pt-3 pb-2" role="group" aria-label="심각도 필터">
        {filters.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={`${CHIP} ${
              filter === value
                ? 'border-accent bg-accent/15 font-semibold text-accent'
                : 'border-line text-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {source === 'pending' || isPending ? (
          <p className="py-10 text-center text-sm text-muted">알람을 불러오는 중…</p>
        ) : isError ? (
          <div className="py-10 text-center text-sm text-muted">
            <p>알람 목록을 불러오지 못했습니다.</p>
            <button
              type="button"
              className="mt-3 rounded border border-line px-3 py-1 text-xs text-ink hover:bg-line/60"
              onClick={() => void refetch()}
            >
              다시 시도
            </button>
          </div>
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">
            {filter === 'ALL' ? '활성 알람이 없습니다' : `${filter} 알람이 없습니다`}
          </p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="열린 알람">
            {shown.map((alarm) => (
              <AlarmCard
                key={alarm.id}
                alarm={alarm}
                now={now}
                onFocus={focusAlarm}
                onAck={onAck}
                acking={ackingId === alarm.id}
                error={failed?.id === alarm.id ? failed.message : null}
              />
            ))}
          </ul>
        )}
      </div>
      {source === 'preview' && (
        <p className="shrink-0 border-t border-line px-4 py-2 text-[11px] text-notice">
          미리보기 데이터입니다. 확인은 서버 없이 이 화면에서만 반영됩니다.
        </p>
      )}
    </div>
  );
}

/** 탭 제목 옆 열린 알람 수 */
export function AlarmCountBadge() {
  const { data } = useOpenAlarms();
  const count = data?.length ?? 0;
  return (
    <span
      className={`min-w-5 rounded-full px-1.5 text-[11px] leading-5 font-semibold tabular-nums ${
        count > 0 ? 'bg-danger text-page' : 'bg-line text-muted'
      }`}
      aria-label={`열린 알람 ${count}건`}
    >
      {count}
    </span>
  );
}
