import type { Schemas } from '@/api/schema';
import type { MockFleet } from '@/mock/fleet';

type Command = Schemas['Command'];
type RobotCommandType = Schemas['RobotCommandType'];

/** 같은 로봇에 처리 중인 명령이 있을 때 (서버 CommandService와 같은 문구) */
export const BUSY_REASON = '처리 중인 명령이 있습니다. 끝난 뒤 다시 시도하세요';
const ROBOT_COMMANDS: ReadonlySet<string> = new Set<RobotCommandType>([
  'PAUSE',
  'RESUME',
  'RETURN_HOME',
  'RESET',
]);

type Flight = { command: Command; robot: number; ackIn: number };

/**
 * 미리보기(서버 없음)의 원격 명령 흉내 (설계서 6-4 흐름을 Worker 안 목 함대로): 받은 다음 단계에 SENT(보낼 수 없으면 REJECTED),
 * 1~3단계 뒤 ACKED와 동시에 실행해 DONE(그사이 상태가 바뀌었으면 FAILED). 한 단계 = 목 피드 한 번(100ms).
 * 서버의 CommandRelay와 같은 순서라 화면은 라이브와 같은 COMMAND_UPDATED 이벤트를 받습니다. 통신 오류 · 시간 초과는 흉내 내지 않습니다.
 */
export class PreviewCommandRelay {
  private inbox: { command: Command; robot: number }[] = [];
  private flights: Flight[] = [];

  constructor(
    private readonly fleet: MockFleet,
    /** 0 이상 1 미만 난수 (테스트에서 고정) */
    private readonly random: () => number = Math.random,
  ) {}

  submit(command: Command, robot: number): void {
    this.inbox.push({ command, robot });
  }

  /** 한 단계 진행. 이번 단계에 바뀐 명령들(보낸 순서)을 돌려줍니다 */
  step(nowMs: number): Command[] {
    const at = new Date(nowMs).toISOString();
    const out: Command[] = [];
    const still: Flight[] = [];
    for (const f of this.flights) {
      if (--f.ackIn > 0) {
        still.push(f);
        continue;
      }
      const type = f.command.type as RobotCommandType;
      const acked = {
        ...f.command,
        status: 'ACKED' as const,
        ackedAt: at,
        latencyMs: latency(f.command, nowMs),
      };
      out.push(acked);
      const failed = this.fleet.executeCommand(f.robot, type);
      out.push(
        failed === null
          ? { ...acked, status: 'DONE', completedAt: at }
          : { ...acked, status: 'FAILED', completedAt: at, failureReason: failed },
      );
      this.fleet.markCommand(f.robot, false);
    }
    this.flights = still;

    const inbox = this.inbox;
    this.inbox = [];
    for (const { command, robot } of inbox) {
      const refused = this.refusal(command, robot);
      if (refused !== null) {
        out.push({ ...command, status: 'REJECTED', completedAt: at, failureReason: refused });
        continue;
      }
      const sent = { ...command, status: 'SENT' as const, sentAt: at };
      this.flights.push({ command: sent, robot, ackIn: 1 + Math.floor(this.random() * 3) });
      this.fleet.markCommand(robot, true);
      out.push(sent);
    }
    return out;
  }

  private refusal(command: Command, robot: number): string | null {
    if (!ROBOT_COMMANDS.has(command.type)) return '미리보기에서는 로봇 명령만 흉내 냅니다';
    if (this.flights.some((f) => f.robot === robot)) return BUSY_REASON;
    return this.fleet.commandRejectReason(robot, command.type as RobotCommandType);
  }
}

function latency(command: Command, nowMs: number): number {
  return Math.max(0, Math.round(nowMs - Date.parse(command.requestedAt)));
}
