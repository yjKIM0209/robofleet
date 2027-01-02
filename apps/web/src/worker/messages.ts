import type { Schemas } from '@/api/schema';
import type { TelemetryFrame } from '@/protocol/telemetry';

/**
 * 메인 스레드 ↔ fleet.worker 메시지 (설계서 8-1).
 * 텔레메트리 프레임의 필드별 배열은 복사하지 않고 넘깁니다 (postMessage 두 번째 인자 = transferList).
 */
export type ToWorker =
  /**
   * 데이터 원천 시작. `liveUrl`이 있으면 서버 WebSocket에 먼저 붙고, 쓸 수 없으면 미리보기(목 데이터)로 바꿉니다.
   * `robotCount` · `activeCount`는 미리보기 규모입니다 (라이브는 서버 HELLO 값을 씀).
   */
  | { type: 'start'; liveUrl: string | null; robotCount: number; activeCount: number }
  /** 탭 보임 · 숨김 (protocol/ws-v1.md VIEW와 같은 뜻) */
  | { type: 'view'; visible: boolean }
  /** 사용자 조작 (protocol/ws-v1.md ACTIVE). 메인 스레드가 1분에 한 번으로 줄여 보냅니다 */
  | { type: 'active' }
  /**
   * 미리보기 원격 명령 (서버 없음). 접수된 명령(REQUESTED)을 넘기면 목 함대가 흉내 내 COMMAND_UPDATED 이벤트로 알립니다.
   * 라이브일 때는 REST(POST /robots/{code}/commands)로 보내므로 무시합니다.
   */
  | { type: 'command'; robot: number; command: Schemas['Command'] }
  | { type: 'stop' };

/** 라이브를 그만둔 이유: 서버 없음 · 접속자 많음(4001) · 무조작(4002) · 다시 연결 5회 실패 */
export type LiveEndReason = 'unreachable' | 'full' | 'idle' | 'lost';

export type FromWorker =
  | { type: 'frame'; frame: TelemetryFrame; bytes: number }
  /** 시간이 건너뛰었음 — 받는 쪽은 보간 버퍼를 비웁니다 */
  | { type: 'reset' }
  /**
   * 데이터 원천이 정해짐 · 바뀜. 라이브면 서버 HELLO의 로봇 수 · 운행 상한 · 부하 측정 모드, 미리보기로 바뀌었으면 그 이유
   */
  | {
      type: 'source';
      source: 'live' | 'preview';
      robotCount: number;
      maxActive: number;
      stressMode: boolean;
      /** 라이브: HELLO의 현재 이벤트 순번. 다음 이벤트는 seq + 1이어야 합니다 (protocol/ws-v1.md) */
      seq?: number;
      reason?: LiveEndReason;
    }
  /** 서버 이벤트 (알람 발생 · 변경, 명령 상태). 메인 스레드가 쿼리 캐시에 합칩니다 (설계서 8-4) */
  | { type: 'event'; event: LiveEvent }
  | { type: 'error'; message: string };

/**
 * Worker가 메인 스레드로 넘기는 서버 이벤트 (알람 · 명령). 순번(seq)은 모든 이벤트가 나눠 쓰므로, 받는 쪽은 자기가 쓰지 않는 종류도 순번 확인에는 셉니다.
 * 미션 이벤트는 미션 화면을 만들 때 더합니다.
 */
export type LiveEvent =
  Schemas['AlarmRaisedEvent'] | Schemas['AlarmUpdatedEvent'] | Schemas['CommandUpdatedEvent'];

const LIVE_EVENT_TYPES: ReadonlySet<string> = new Set<LiveEvent['type']>([
  'ALARM_RAISED',
  'ALARM_UPDATED',
  'COMMAND_UPDATED',
]);

/** JSON 메시지가 넘길 서버 이벤트인지 (봉투 모양만 봅니다: type · seq · payload) */
export function isLiveEvent(message: {
  type?: unknown;
  seq?: unknown;
  payload?: unknown;
}): message is LiveEvent {
  return (
    typeof message.type === 'string' &&
    LIVE_EVENT_TYPES.has(message.type) &&
    typeof message.seq === 'number' &&
    typeof message.payload === 'object' &&
    message.payload !== null
  );
}

/** 프레임의 배열 버퍼 목록 (넘기고 나면 Worker 쪽 배열은 비게 됩니다) */
export function transferList(frame: TelemetryFrame): ArrayBuffer[] {
  return [
    frame.robotIndex.buffer,
    frame.x.buffer,
    frame.y.buffer,
    frame.heading.buffer,
    frame.battery.buffer,
    frame.status.buffer,
    frame.flags.buffer,
  ] as ArrayBuffer[];
}
