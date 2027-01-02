import { useMemo } from 'react';
import {
  ALARM_TITLES,
  SeverityPill,
  relativeTime,
  useFleetSource,
  useNow,
  useOpenAlarms,
  type Alarm,
} from '@/features/alarms';
import { EMPTY_ARRAY } from '@/lib/empty';
import { FLAG_LOADED, RobotStatusCode } from '@/protocol/telemetry';
import { cssColor, STATUS_LABELS, TONE_COLORS, statusColor } from '@/render/palette';
import { selection } from '@/render/selection';
import type { Command, RobotCommandType, RobotDetail } from './api';
import { CommandPanel } from './CommandPanel';
import {
  useBundledMap,
  useFollow,
  useRobotCommands,
  useRobotDetail,
  useSelectedIndex,
  useSelectedTelemetry,
} from './hooks';
import {
  COMMAND_LABELS,
  PARTS,
  batteryTone,
  commandResultText,
  faultTitle,
  partTone,
  positionText,
  robotCodeOf,
  taskView,
} from './model';
import { RobotTopView } from './RobotTopView';

const CARD = 'rounded-lg border border-line bg-page/40 p-3';
const LABEL = 'text-[11px] text-muted';
const timeFormat = new Intl.DateTimeFormat('ko-KR', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

/**
 * 로봇 상세 탭 (화면설계서 M02): 헤더(코드 · 상태 · 제원 · 선택 해제) · 기체 탑뷰와 부품 상태 · 상태 요약(4Hz) · 현재 미션 ·
 * 원격 명령 · 명령 기록 · 최근 알람. 실시간 값은 텔레메트리 요약(selectedRobot), 나머지는 로봇 상세 조회에서 옵니다.
 */
export function RobotDetailPanel() {
  const robot = useSelectedIndex();
  if (robot === null) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center text-sm text-muted">
        <p>맵에서 로봇을 클릭하거나, 맵 도구의 코드 검색으로 찾으세요.</p>
        <p className="text-xs">알람의 "위치 보기"를 눌러도 그 로봇이 선택됩니다.</p>
      </div>
    );
  }
  return <RobotDetailBody key={robot} robot={robot} />;
}

function RobotDetailBody({ robot }: { robot: number }) {
  const code = robotCodeOf(robot);
  const source = useFleetSource();
  const preview = source === 'preview';
  const t = useSelectedTelemetry();
  const telemetry = t?.robot === robot ? t : null;
  const detailQuery = useRobotDetail(code);
  const detail = detailQuery.data ?? null;
  const history = useRobotCommands(code);
  const map = useBundledMap() ?? null;
  const follow = useFollow();

  const status = telemetry?.status ?? null;
  const fault = status === RobotStatusCode.ERROR ? (detail?.faultComponent ?? null) : null;
  const loaded = telemetry ? (telemetry.flags & FLAG_LOADED) !== 0 : (detail?.loaded ?? false);
  const task = taskView(detail, telemetry, map);
  const spec = detail?.modelSpec ?? null;

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {/* 1 · 2 헤더 + 탑뷰 · 부품 */}
        <section aria-label="로봇 헤더" className={CARD}>
          <div className="flex gap-3">
            {spec && (
              <RobotTopView
                widthM={spec.widthM}
                lengthM={spec.lengthM}
                battery={telemetry?.battery ?? 0}
                loaded={loaded}
                fault={fault}
                offline={status === RobotStatusCode.OFFLINE}
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-start gap-2">
                <h2 className="text-lg leading-7 font-semibold tracking-wide text-ink tabular-nums">
                  {code}
                </h2>
                {status !== null && <StatusPill status={status} />}
                <button
                  type="button"
                  className="ml-auto flex size-7 shrink-0 items-center justify-center rounded border border-line text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  onClick={() => selection.getState().clear()}
                  aria-label="선택 해제"
                  title="선택 해제"
                >
                  ×
                </button>
              </div>
              {spec && (
                <p className="mt-0.5 text-xs text-muted">
                  {spec.name} · {spec.widthM}×{spec.lengthM}m · 최대 {spec.maxPayloadKg}kg ·{' '}
                  {spec.maxSpeedMps}m/s
                </p>
              )}
              {detailQuery.isError && (
                <p role="alert" className="mt-1 text-xs text-danger">
                  상세 정보를 불러오지 못했습니다. 잠시 후 다시 시도합니다.
                </p>
              )}
              {telemetry && (
                <ul className="mt-2 flex flex-wrap gap-1" aria-label="부품 상태">
                  {PARTS.map((p) => {
                    const tone = partTone(p.id, telemetry.status, fault, telemetry.battery);
                    const color = cssColor(TONE_COLORS[tone]);
                    return (
                      <li
                        key={p.id}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                          tone === 'danger'
                            ? 'border-danger/70 text-danger'
                            : 'border-line text-ink'
                        }`}
                        title={tone === 'unknown' ? '알 수 없음' : undefined}
                      >
                        <span
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: color }}
                          aria-hidden
                        />
                        {p.label}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
          {fault && (
            <p className="mt-2 rounded-md bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
              <strong>{faultTitle(fault)}</strong> — 현장 점검 후 리셋
            </p>
          )}
          {status === RobotStatusCode.OFFLINE && (
            <p className="mt-2 rounded-md bg-line/50 px-2.5 py-1.5 text-xs text-muted">
              통신이 끊겨 부품 상태를 알 수 없습니다. 명령을 보낼 수 없습니다.
            </p>
          )}
        </section>

        {/* 3 상태 요약 */}
        <section aria-label="상태 요약" className={`${CARD} grid grid-cols-3 gap-x-3 gap-y-3`}>
          {telemetry ? (
            <>
              <div>
                <p className={LABEL}>배터리</p>
                <p
                  className="text-base font-semibold tabular-nums"
                  style={{
                    color:
                      batteryTone(telemetry.battery) === 'ok'
                        ? undefined
                        : cssColor(TONE_COLORS[batteryTone(telemetry.battery)]),
                  }}
                >
                  {telemetry.battery}%
                </p>
                <div className="mt-1 h-1 rounded-full bg-line" aria-hidden>
                  <div
                    className="h-1 rounded-full"
                    style={{
                      width: `${telemetry.battery}%`,
                      backgroundColor: cssColor(TONE_COLORS[batteryTone(telemetry.battery)]),
                    }}
                  />
                </div>
              </div>
              <div>
                <p className={LABEL}>속도</p>
                <p className="text-base font-semibold tabular-nums">
                  {telemetry.speedMps.toFixed(1)} m/s
                </p>
              </div>
              <div>
                <p className={LABEL}>짐</p>
                <p className="text-base font-semibold">{loaded ? '있음' : '없음'}</p>
              </div>
              <div className="col-span-2 min-w-0">
                <p className={LABEL}>위치</p>
                <p
                  className="truncate text-sm font-semibold tabular-nums"
                  title={positionText(telemetry)}
                >
                  {positionText(telemetry)}
                </p>
              </div>
              <div>
                <p className={LABEL}>회전각</p>
                <p className="text-sm font-semibold tabular-nums">{telemetry.headingDeg}°</p>
              </div>
              <div className="col-span-3 flex items-center justify-between border-t border-line pt-2">
                <span className={LABEL}>따라가기 · 맵이 이 로봇을 따라 움직입니다</span>
                <button
                  type="button"
                  aria-pressed={follow}
                  onClick={() => selection.getState().setFollow(!follow)}
                  className={`rounded border px-2.5 py-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                    follow
                      ? 'border-accent bg-accent/15 font-semibold text-accent'
                      : 'border-line text-muted hover:text-ink'
                  }`}
                >
                  {follow ? '켜짐' : '꺼짐'}
                </button>
              </div>
            </>
          ) : (
            <p className="col-span-3 text-xs text-muted">로봇 위치를 받는 중…</p>
          )}
        </section>

        {/* 5 현재 미션 (미션 저장 기능 전에는 하는 일) */}
        <section aria-label="현재 미션" className={CARD}>
          <div className="flex items-baseline justify-between">
            <h3 className="text-xs font-semibold text-muted">현재 미션</h3>
            {detail?.currentMission && (
              <span className="text-xs text-muted tabular-nums">M-{detail.currentMission.id}</span>
            )}
          </div>
          <p className="mt-1 text-sm font-semibold text-ink">{task.title}</p>
          {task.detail && <p className="mt-0.5 text-xs text-muted">{task.detail}</p>}
        </section>

        {/* 6 원격 명령 */}
        <CommandPanel
          key={code}
          robot={robot}
          code={code}
          telemetry={telemetry}
          history={history}
          preview={preview}
        />

        {/* 7 명령 기록 */}
        <CommandHistory history={history} />

        {/* 8 최근 알람 */}
        <RecentAlarms code={code} detail={detail} preview={preview} />
      </div>
      {preview && (
        <p className="shrink-0 border-t border-line px-4 py-2 text-[11px] text-notice">
          미리보기 데이터입니다. 명령은 서버 없이 이 화면의 목 로봇에만 반영되고, 경로 · 하는 일은
          라이브 서버에서 나옵니다.
        </p>
      )}
    </div>
  );
}

function StatusPill({ status }: { status: number }) {
  const color = cssColor(statusColor(status));
  return (
    <span
      className="mt-1 inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold"
      style={{ color, backgroundColor: `${color}26` }}
    >
      <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      {STATUS_LABELS[status] ?? '알 수 없음'}
    </span>
  );
}

function CommandHistory({ history }: { history: readonly Command[] }) {
  return (
    <section aria-label="명령 기록" className={CARD}>
      <div className="flex items-baseline justify-between">
        <h3 className="text-xs font-semibold text-muted">명령 기록</h3>
        <span className="text-[11px] text-muted">최근 5건</span>
      </div>
      {history.length === 0 ? (
        <p className="mt-1 text-xs text-muted">보낸 명령이 없습니다</p>
      ) : (
        <ul className="mt-1.5 space-y-1">
          {history.map((c) => {
            const done = c.status === 'DONE';
            const color = done
              ? TONE_COLORS.ok
              : c.status === 'REQUESTED' || c.status === 'SENT' || c.status === 'ACKED'
                ? null
                : TONE_COLORS.danger;
            return (
              <li key={c.id} className="flex items-baseline gap-2 text-xs">
                <time className="shrink-0 text-muted tabular-nums" dateTime={c.requestedAt}>
                  {timeFormat.format(new Date(c.requestedAt))}
                </time>
                <span className="shrink-0 font-semibold text-ink">
                  {COMMAND_LABELS[c.type as RobotCommandType] ?? c.type}
                </span>
                <span
                  className="min-w-0 truncate"
                  style={color !== null ? { color: cssColor(color) } : undefined}
                  title={commandResultText(c)}
                >
                  {commandResultText(c)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const ALARM_STATE: Record<Alarm['status'], string> = {
  ACTIVE: '확인 전',
  ACKED: '확인됨',
  CLEARED: '해소',
};

function RecentAlarms({
  code,
  detail,
  preview,
}: {
  code: string;
  detail: RobotDetail | null;
  preview: boolean;
}) {
  const now = useNow(1000);
  const open = useOpenAlarms().data ?? EMPTY_ARRAY;
  // 라이브: 서버가 해소된 것까지 최근 3건. 미리보기: 서버 이력이 없어 열린 알람 중 이 로봇 것
  const previewAlarms = useMemo(
    () =>
      preview
        ? open.filter((a) => a.robotCode === code || a.relatedRobots.includes(code)).slice(0, 3)
        : EMPTY_ARRAY,
    [open, code, preview],
  );
  const alarms: readonly Alarm[] = preview ? previewAlarms : (detail?.recentAlarms ?? EMPTY_ARRAY);
  return (
    <section aria-label="최근 알람" className={CARD}>
      <h3 className="text-xs font-semibold text-muted">최근 알람</h3>
      {alarms.length === 0 ? (
        <p className="mt-1 text-xs text-muted">최근 알람이 없습니다</p>
      ) : (
        <ul className="mt-1.5 space-y-1.5">
          {alarms.map((a) => (
            <li key={a.id} className="flex items-center gap-2 text-xs">
              <SeverityPill severity={a.severity} />
              <span className="min-w-0 truncate font-semibold text-ink">
                {ALARM_TITLES[a.type]}
              </span>
              <span className="shrink-0 text-muted">{ALARM_STATE[a.status]}</span>
              <time className="ml-auto shrink-0 text-muted tabular-nums" dateTime={a.raisedAt}>
                {relativeTime(a.raisedAt, now)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
