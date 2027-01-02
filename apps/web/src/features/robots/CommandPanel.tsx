import { useState } from 'react';
import { cssColor, TONE_COLORS } from '@/render/palette';
import type { SelectedRobotTelemetry } from '@/render/selectedRobot';
import type { Command, RobotCommandType } from './api';
import { errorStatus, newCommandInput, useSendCommand, type SendCommandInput } from './hooks';
import {
  COMMAND_LABELS,
  CONFIRM_COMMANDS,
  CONFIRM_TEXT,
  PROGRESS_STAGES,
  commandAvailability,
  commandErrorMessage,
  commandResultText,
  commandStageLabel,
  isFinal,
  pendingCommand,
} from './model';

const ORDER: readonly RobotCommandType[] = ['PAUSE', 'RESUME', 'RETURN_HOME', 'RESET'];
const BUTTON =
  'h-10 rounded-md border border-line text-sm text-ink hover:bg-line/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:text-muted/60 disabled:hover:bg-transparent';
const SMALL =
  'rounded border border-line px-2.5 py-1 text-xs text-ink hover:bg-line/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';
const PRIMARY =
  'rounded bg-accent px-2.5 py-1 text-xs font-semibold text-page hover:bg-accent/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

type Props = {
  robot: number;
  code: string;
  telemetry: SelectedRobotTelemetry | null;
  history: readonly Command[];
  preview: boolean;
};

/**
 * 원격 명령 (화면설계서 M02-6): 일시정지 · 재개 · 복귀 · 리셋. 복귀 · 리셋은 한 번 더 묻고(M02-1), 처리 중이면 이 로봇의 버튼을 모두 막습니다(M02-2).
 * 누르면 요청 → 전송 → 수신 확인 진행을 보이고, 완료 · 실패 · 시간 초과 · 거부를 사유와 함께 알립니다. 낙관적 업데이트는 하지 않습니다.
 */
export function CommandPanel({ robot, code, telemetry, history, preview }: Props) {
  const send = useSendCommand();
  const [confirming, setConfirming] = useState<RobotCommandType | null>(null);
  const pending = pendingCommand(history);
  const sending = send.isPending && send.variables?.code === code;
  const available = commandAvailability(telemetry, pending, preview);
  const latest = history[0] ?? null;
  const failed = send.isError && send.variables?.code === code ? send.variables : null;

  const fire = (input: SendCommandInput) => {
    setConfirming(null);
    send.mutate(input);
  };
  const press = (type: RobotCommandType) => {
    if (CONFIRM_COMMANDS.has(type)) setConfirming(type);
    else fire(newCommandInput(robot, type));
  };

  return (
    <section aria-label="원격 명령" className="rounded-lg border border-line bg-page/40 p-3">
      <h3 className="text-xs font-semibold text-muted">원격 명령</h3>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {ORDER.map((type) => {
          const state = available[type];
          const busy = pending?.type === type || (sending && send.variables?.type === type);
          return (
            <button
              key={type}
              type="button"
              className={BUTTON}
              disabled={!state.enabled || sending}
              title={state.reason ?? undefined}
              aria-busy={busy || undefined}
              onClick={() => press(type)}
            >
              {busy ? `${COMMAND_LABELS[type]} 처리 중…` : COMMAND_LABELS[type]}
            </button>
          );
        })}
      </div>

      {confirming ? (
        <div
          role="alertdialog"
          aria-label={`${COMMAND_LABELS[confirming]} 확인`}
          className="mt-3 rounded-md border border-notice/50 bg-notice/10 p-2.5"
        >
          <p className="text-xs text-ink">
            <strong>{code}</strong>에 <strong>{COMMAND_LABELS[confirming]}</strong> 명령을 보낼까요?{' '}
            {CONFIRM_TEXT[confirming]}
          </p>
          <div className="mt-2 flex justify-end gap-1.5">
            <button type="button" className={SMALL} onClick={() => setConfirming(null)}>
              취소
            </button>
            <button
              type="button"
              className={PRIMARY}
              autoFocus
              onClick={() => fire(newCommandInput(robot, confirming))}
            >
              {COMMAND_LABELS[confirming]} 보내기
            </button>
          </div>
        </div>
      ) : failed ? (
        <div role="alert" className="mt-3 flex items-center gap-2 text-xs text-danger">
          <span className="min-w-0 flex-1">{commandErrorMessage(errorStatus(send.error))}</span>
          <button type="button" className={SMALL} onClick={() => fire(failed)}>
            다시 시도
          </button>
        </div>
      ) : latest ? (
        <CommandStatusLine command={latest} />
      ) : null}
    </section>
  );
}

/** 가장 최근 명령: 진행 중이면 단계 표시, 끝났으면 결과 한 줄 */
function CommandStatusLine({ command }: { command: Command }) {
  const label = COMMAND_LABELS[command.type as RobotCommandType] ?? command.type;
  if (!isFinal(command.status)) {
    const at = PROGRESS_STAGES.indexOf(command.status);
    return (
      <p className="mt-3 flex flex-wrap items-center gap-1 text-xs" aria-live="polite">
        <span className="font-semibold text-ink">{label}</span>
        {PROGRESS_STAGES.map((stage, i) => (
          <span key={stage} className={i <= at ? 'text-accent' : 'text-muted/60'}>
            {i > 0 && <span aria-hidden> → </span>}
            {commandStageLabel(stage)}
          </span>
        ))}
      </p>
    );
  }
  const ok = command.status === 'DONE';
  return (
    <p
      className="mt-3 text-xs"
      style={{ color: cssColor(ok ? TONE_COLORS.ok : TONE_COLORS.danger) }}
      role={ok ? 'status' : 'alert'}
    >
      <span className="font-semibold">{label}</span> · {commandResultText(command)}
    </p>
  );
}
