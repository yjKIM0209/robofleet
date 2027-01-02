import type { Schemas } from '@/api/schema';
import { zoneCodeAt, type WarehouseMapV1 } from '@/protocol/map';
import { FLAG_LOADED, RobotStatusCode } from '@/protocol/telemetry';
import type { SelectedRobotTelemetry } from '@/render/selectedRobot';
import type { Command, RobotCommandType, RobotDetail } from './api';

/**
 * 로봇 상세 · 원격 명령의 순수 로직 (화면설계서 M02): 코드 ↔ 번호, 명령 상태 반영 · 버튼 가능 여부 · 문구, 하는 일 · 위치 · 장애 문구.
 * 화면 · 쿼리 · 렌더와 떼어 두어 브라우저 없이 테스트합니다.
 */
export type CommandStatus = Schemas['CommandStatus'];
export type FaultComponent = Schemas['FaultComponent'];

/** 로봇 번호(텔레메트리 robotIndex) → 코드 (0 → AMR-0001) */
export function robotCodeOf(index: number): string {
  return `AMR-${String(index + 1).padStart(4, '0')}`;
}

/**
 * 검색창 · 주소에서 받은 코드 → 로봇 번호. "123" · "0123" · "AMR-0123" · "amr-123" 모두 받습니다. 형식이 틀리거나 count 밖이면 null.
 */
export function parseRobotCode(input: string, count: number): number | null {
  const match = /^(?:AMR-?)?0*(\d{1,4})$/i.exec(input.trim());
  if (!match) return null;
  const n = Number(match[1]);
  return n >= 1 && n <= count ? n - 1 : null;
}

// ───────── 명령 ─────────

export const COMMAND_LABELS: Record<RobotCommandType, string> = {
  PAUSE: '일시정지',
  RESUME: '재개',
  RETURN_HOME: '복귀',
  RESET: '리셋',
};

/** 작업을 끊는 명령은 한 번 더 묻습니다 (화면설계서 M02-1 확정) */
export const CONFIRM_COMMANDS: ReadonlySet<RobotCommandType> = new Set(['RETURN_HOME', 'RESET']);

export const CONFIRM_TEXT: Partial<Record<RobotCommandType, string>> = {
  RETURN_HOME: '하던 일을 멈추고 가까운 선반 아래 대기 칸으로 보냅니다.',
  RESET: '현장 점검을 마쳤을 때만 리셋하세요. 장애 표시를 지우고 다시 배차를 받습니다.',
};

const FINAL: ReadonlySet<CommandStatus> = new Set(['DONE', 'FAILED', 'TIMEOUT', 'REJECTED']);
const RANK: Record<CommandStatus, number> = {
  REQUESTED: 0,
  SENT: 1,
  ACKED: 2,
  DONE: 3,
  FAILED: 3,
  TIMEOUT: 3,
  REJECTED: 3,
};

export function isFinal(status: CommandStatus): boolean {
  return FINAL.has(status);
}

/**
 * 명령 한 건(접수 응답 · COMMAND_UPDATED · 조회)을 로봇의 최근 명령 목록(최신순, 최대 max건)에 반영합니다.
 * 같은 명령이면 단계가 앞서는 쪽만 받습니다 — 접수 응답(REQUESTED)이 WebSocket의 SENT · DONE보다 늦게 도착해도 되돌아가지 않습니다.
 */
export function applyCommand(list: readonly Command[], next: Command, max = 5): Command[] {
  const prev = list.find((c) => c.id === next.id);
  if (prev && RANK[next.status] < RANK[prev.status]) return list as Command[];
  if (prev && prev.status === next.status && isFinal(prev.status)) return list as Command[];
  const rest = list.filter((c) => c.id !== next.id);
  rest.push(next);
  rest.sort(
    (a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt) || b.id.localeCompare(a.id),
  );
  return rest.slice(0, max);
}

/** 여러 건을 차례로 반영 (조회 결과를 캐시에 있던 목록과 합칠 때). 바뀐 것이 없으면 같은 배열 */
export function applyCommands(
  list: readonly Command[],
  commands: readonly Command[],
  max = 5,
): Command[] {
  let out = list as Command[];
  for (const command of commands) out = applyCommand(out, command, max);
  return out;
}

/** 처리 중인 명령 (가장 최근 명령이 아직 끝나지 않았으면). 있으면 그 로봇의 명령 버튼을 막습니다 (M02-2 확정) */
export function pendingCommand(list: readonly Command[]): Command | null {
  const newest = list[0];
  return newest && !isFinal(newest.status) ? newest : null;
}

export type CommandAvailability = { enabled: boolean; reason: string | null };

/**
 * 버튼마다 지금 보낼 수 있는지와 못 보내는 이유 (버튼 title). 서버 시뮬레이터의 거부 규칙(Simulator.rejectReason)과 같게 막아
 * 눌러 봐야 거부되는 일을 줄입니다. 그래도 그사이 상태가 바뀌면 서버가 REJECTED로 알려 줍니다.
 */
export function commandAvailability(
  t: Pick<SelectedRobotTelemetry, 'status' | 'flags'> | null,
  pending: Command | null,
  preview: boolean,
): Record<RobotCommandType, CommandAvailability> {
  const off = (reason: string): CommandAvailability => ({ enabled: false, reason });
  const on: CommandAvailability = { enabled: true, reason: null };
  if (!t) {
    const reason = '로봇 위치를 받는 중입니다';
    return {
      PAUSE: off(reason),
      RESUME: off(reason),
      RETURN_HOME: off(reason),
      RESET: off(reason),
    };
  }
  if (t.status === RobotStatusCode.OFFLINE) {
    const reason = '통신이 끊긴 로봇입니다';
    return {
      PAUSE: off(reason),
      RESUME: off(reason),
      RETURN_HOME: off(reason),
      RESET: off(reason),
    };
  }
  if (pending) {
    const reason = '처리 중인 명령이 끝나면 보낼 수 있습니다';
    return {
      PAUSE: off(reason),
      RESUME: off(reason),
      RETURN_HOME: off(reason),
      RESET: off(reason),
    };
  }
  const error = t.status === RobotStatusCode.ERROR;
  const paused = t.status === RobotStatusCode.PAUSED;
  const loaded = (t.flags & FLAG_LOADED) !== 0;
  const needReset = '장애 상태입니다. 리셋을 먼저 하세요';
  return {
    PAUSE: error ? off(needReset) : paused ? off('이미 일시정지 상태입니다') : on,
    RESUME: paused ? on : off('일시정지 상태가 아닙니다'),
    RETURN_HOME: error
      ? off(needReset)
      : preview
        ? off('미리보기 데이터에서는 복귀를 흉내 내지 않습니다')
        : loaded
          ? off('짐을 실은 로봇은 선반 아래로 갈 수 없습니다. 하역한 뒤 다시 시도하세요')
          : t.status === RobotStatusCode.LOADING
            ? off('적재 · 하역 중입니다. 끝난 뒤 다시 시도하세요')
            : on,
    RESET: error ? on : off('장애 상태가 아닙니다'),
  };
}

const STAGE_LABELS: Record<CommandStatus, string> = {
  REQUESTED: '요청',
  SENT: '전송',
  ACKED: '수신 확인',
  DONE: '완료',
  FAILED: '실패',
  TIMEOUT: '시간 초과',
  REJECTED: '거부',
};

export function commandStageLabel(status: CommandStatus): string {
  return STAGE_LABELS[status];
}

/** 진행 표시: 요청 → 전송 → 수신 확인 (지금 단계까지 표시, M02 상태 · 예외) */
export const PROGRESS_STAGES: readonly CommandStatus[] = ['REQUESTED', 'SENT', 'ACKED'];

/** 결과 한 줄: "완료 · 수신 241ms" / "거부 · 이미 일시정지 상태입니다" / "시간 초과 (5초) · …" */
export function commandResultText(c: Command): string {
  switch (c.status) {
    case 'DONE':
      return c.latencyMs !== null ? `완료 · 수신 ${c.latencyMs}ms` : '완료';
    case 'TIMEOUT':
      return `시간 초과 (5초)${c.failureReason ? ` · ${c.failureReason}` : ''}`;
    case 'FAILED':
    case 'REJECTED':
      return `${STAGE_LABELS[c.status]}${c.failureReason ? ` · ${c.failureReason}` : ''}`;
    default:
      return `${STAGE_LABELS[c.status]} 중…`;
  }
}

/** 명령 요청 실패(접수 전) 안내 */
export function commandErrorMessage(status: number | null): string {
  if (status === null) return '서버에 연결하지 못해 명령을 보내지 못했습니다. 다시 시도해 주세요.';
  if (status === 404) return '로봇을 찾을 수 없습니다.';
  if (status === 409) return '같은 요청이 다른 명령으로 이미 접수됐습니다. 다시 눌러 주세요.';
  return `명령을 보내지 못했습니다 (${status}). 잠시 후 다시 시도해 주세요.`;
}

// ───────── 상태 · 하는 일 · 장애 ─────────

export const FAULT_LABELS: Record<FaultComponent, string> = {
  LIDAR: '라이다',
  DRIVE_L: '구동 모터 (좌)',
  DRIVE_R: '구동 모터 (우)',
  BUMPER: '범퍼',
  BATTERY: '배터리',
};

const FAULT_SYMPTOMS: Record<FaultComponent, string> = {
  LIDAR: '신호 끊김',
  DRIVE_L: '과전류',
  DRIVE_R: '과전류',
  BUMPER: '충돌 감지',
  BATTERY: '셀 과열',
};

/** 장애 안내 한 줄의 앞부분 (굵게) — "구동 모터 (우) 과전류" */
export function faultTitle(component: FaultComponent): string {
  return `${FAULT_LABELS[component]} ${FAULT_SYMPTOMS[component]}`;
}

/** 부품 칩 (화면설계서 M02-2): 고장 부위는 빨강, 통신은 연결 상태 */
export type PartId = FaultComponent | 'COMM';
export const PARTS: readonly { id: PartId; label: string }[] = [
  { id: 'LIDAR', label: '라이다' },
  { id: 'DRIVE_L', label: '구동 좌' },
  { id: 'DRIVE_R', label: '구동 우' },
  { id: 'BUMPER', label: '범퍼' },
  { id: 'BATTERY', label: '배터리' },
  { id: 'COMM', label: '통신' },
];

export type Tone = 'ok' | 'warn' | 'danger' | 'unknown';

export function batteryTone(battery: number): Tone {
  if (battery < 10) return 'danger';
  if (battery < 20) return 'warn';
  return 'ok';
}

/** 부품 칩 색: OFFLINE이면 모두 알 수 없음, 고장 부위는 빨강, 배터리는 잔량 기준 */
export function partTone(
  part: PartId,
  status: number,
  fault: FaultComponent | null,
  battery: number,
): Tone {
  if (status === RobotStatusCode.OFFLINE) return 'unknown';
  if (status === RobotStatusCode.ERROR && fault === part) return 'danger';
  if (part === 'BATTERY') return batteryTone(battery);
  return 'ok';
}

/** 위치 한 줄: "E3 · 선반 아래 (58.0, 22.0)" */
export function positionText(t: Pick<SelectedRobotTelemetry, 'x' | 'y' | 'onRack'>): string {
  return `${zoneCodeAt(t.x, t.y)} · ${t.onRack ? '선반 아래' : '통로'} (${t.x.toFixed(1)}, ${t.y.toFixed(1)})`;
}

const TASK_LABELS: Record<Schemas['RobotTask'], string> = {
  PICK: '피킹하러 가는 중',
  DROP: '하역하러 가는 중',
  PARK: '주차하러 가는 중',
  CHARGE: '충전하러 가는 중',
};

/** 칸 id → 스테이션 · 충전소 코드 (없으면 null) */
export function stationCode(map: WarehouseMapV1 | null, node: number | null): string | null {
  if (!map || node === null) return null;
  return (
    map.stations.find((s) => s.node === node)?.code ??
    map.chargers.find((c) => c.node === node)?.code ??
    null
  );
}

export type TaskView = { title: string; detail: string | null };

/**
 * 현재 미션 칸 (화면설계서 M02-5). 미션 저장 기능 전에는 서버의 하는 일(task) · 목적지 · 남은 칸으로 보여 줍니다.
 * 주차 · 충전 · 대기는 실시간 상태로 판단합니다.
 */
export function taskView(
  detail: Pick<RobotDetail, 'task' | 'goalNodeId' | 'route'> | null,
  t: Pick<SelectedRobotTelemetry, 'status' | 'onRack'> | null,
  map: WarehouseMapV1 | null,
): TaskView {
  if (t?.status === RobotStatusCode.ERROR)
    return { title: '장애로 멈춤', detail: '리셋 전까지 배차하지 않습니다' };
  if (t?.status === RobotStatusCode.OFFLINE) return { title: '통신 끊김', detail: null };
  if (t?.status === RobotStatusCode.CHARGING) return { title: '충전 중', detail: null };
  if (detail?.task) {
    const goal = stationCode(map, detail.goalNodeId);
    const left = detail.route.length;
    const parts = [goal ? `목적지 ${goal}` : null, left > 0 ? `남은 칸 ${left}` : null].filter(
      (p): p is string => p !== null,
    );
    const title =
      t?.status === RobotStatusCode.PAUSED
        ? `${TASK_LABELS[detail.task]} (일시정지)`
        : TASK_LABELS[detail.task];
    return { title, detail: parts.length > 0 ? parts.join(' · ') : null };
  }
  if (t?.status === RobotStatusCode.LOADING) return { title: '적재 · 하역 중', detail: null };
  if (t?.status === RobotStatusCode.PAUSED) return { title: '일시정지', detail: null };
  if (t?.status === RobotStatusCode.IDLE && t.onRack) {
    return { title: '선반 아래 주차 중', detail: '배차 대기 (동시 운행 상한)' };
  }
  return { title: '대기 중', detail: null };
}
