import { memo } from 'react';
import { cssColor, SEVERITY_COLORS } from '@/render/palette';
import { ALARM_TITLES, describeAlarm, relativeTime, type Alarm, type AlarmSeverity } from './model';

const BUTTON =
  'rounded border border-line px-2.5 py-1 text-xs text-ink hover:bg-line/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50';
const ACK_BUTTON =
  'rounded bg-accent px-2.5 py-1 text-xs font-semibold text-page hover:bg-accent/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60';

/** 심각도 표시 (화면설계서 4-3 색). 색만으로 구분하지 않게 글자도 씁니다 */
export function SeverityPill({ severity }: { severity: AlarmSeverity }) {
  const color = cssColor(SEVERITY_COLORS[severity]);
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold tracking-wide"
      style={{ color, backgroundColor: `${color}26` }}
    >
      <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      {severity}
    </span>
  );
}

const timeFormat = new Intl.DateTimeFormat('ko-KR', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

type AlarmCardProps = {
  alarm: Alarm;
  now: number;
  onFocus(alarm: Alarm): void;
  onAck(alarm: Alarm): void;
  acking: boolean;
  /** 이 알람의 확인 요청이 실패한 이유 */
  error: string | null;
};

/**
 * 알람 콘솔 항목 (화면설계서 M03-3): 심각도 · 종류 · 관련 로봇 설명 · 발생 시각, ACTIVE(확인 전) → ACKED(확인자),
 * 위치 보기 · 확인 버튼. 항목 본문을 눌러도 맵이 그 로봇으로 갑니다.
 */
export const AlarmCard = memo(function AlarmCard({
  alarm,
  now,
  onFocus,
  onAck,
  acking,
  error,
}: AlarmCardProps) {
  const active = alarm.status === 'ACTIVE';
  const urgent = active && alarm.severity === 'CRITICAL';
  const raised = timeFormat.format(new Date(alarm.raisedAt));
  const acked = alarm.ackedAt ? timeFormat.format(new Date(alarm.ackedAt)) : null;
  return (
    <li
      className={`rounded-md border bg-page/50 p-3 ${urgent ? 'border-danger/70' : 'border-line'}`}
      data-alarm-id={alarm.id}
    >
      <button
        type="button"
        className="block w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        onClick={() => onFocus(alarm)}
        title="맵에서 이 로봇 위치 보기"
      >
        <span className="flex items-center gap-2">
          <SeverityPill severity={alarm.severity} />
          <span className="text-sm font-semibold text-ink">{ALARM_TITLES[alarm.type]}</span>
          <time
            className="ml-auto shrink-0 text-xs text-muted tabular-nums"
            dateTime={alarm.raisedAt}
            title={`발생 ${raised}`}
          >
            {relativeTime(alarm.raisedAt, now)}
          </time>
        </span>
        <span className="mt-1.5 block text-xs leading-relaxed text-muted">
          {describeAlarm(alarm)}
        </span>
      </button>
      <div className="mt-2.5 flex items-center gap-2">
        {active ? (
          <span className="rounded bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger">
            ● 확인 전
          </span>
        ) : (
          <span
            className="rounded bg-accent/10 px-1.5 py-0.5 text-[11px] font-medium text-accent"
            title={acked ? `확인 ${acked}` : undefined}
          >
            ● {alarm.ackedBy ? `확인 ${alarm.ackedBy}` : '확인됨'}
          </span>
        )}
        <span className="ml-auto flex gap-1.5">
          <button type="button" className={BUTTON} onClick={() => onFocus(alarm)}>
            위치 보기
          </button>
          {active && (
            <button
              type="button"
              className={ACK_BUTTON}
              onClick={() => onAck(alarm)}
              disabled={acking}
            >
              {acking ? '확인 중…' : '확인'}
            </button>
          )}
        </span>
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      )}
    </li>
  );
});
