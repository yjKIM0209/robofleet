import type { Schemas } from '@/api/schema';
import type { TelemetryFrame } from '@/protocol/telemetry';
import type { FromWorker, LiveEvent, ToWorker } from '@/worker/messages';

export type FleetSourceInfo = Extract<FromWorker, { type: 'source' }>;

export type FleetWorkerHandlers = {
  onFrame(frame: TelemetryFrame, bytes: number, receivedAtMs: number): void;
  /** 시간이 건너뜀(숨긴 탭에서 돌아옴 · 다시 연결 · 원천 바뀜) — 보간 버퍼를 비웁니다 */
  onReset(): void;
  /** 데이터 원천이 정해짐 · 바뀜 (라이브 · 미리보기) */
  onSource(info: FleetSourceInfo): void;
  /** 서버 이벤트 (알람 발생 · 변경) */
  onEvent(event: LiveEvent): void;
};

export type FleetWorker = {
  setVisible(visible: boolean): void;
  /** 사용자 조작 알림. 1분에 한 번만 서버로 보냅니다 (protocol/ws-v1.md ACTIVE) */
  markActive(): void;
  /** 미리보기 원격 명령 (라이브면 Worker가 무시) */
  command(robot: number, command: Schemas['Command']): void;
  stop(): void;
};

/** ACTIVE를 보내는 최소 간격 */
export const ACTIVE_THROTTLE_MS = 60_000;

const wallClock = () => performance.timeOrigin + performance.now();

/**
 * fleet.worker를 띄우고 데이터 원천을 시작합니다 (설계서 8-1).
 * `liveUrl`(예: VITE_WS_URL)이 있으면 라이브 서버에 먼저 붙고, 없거나 연결할 수 없으면 미리보기 데이터로 그립니다.
 */
export function startFleetWorker(
  config: { liveUrl: string | null; robotCount: number; activeCount: number },
  handlers: FleetWorkerHandlers,
): FleetWorker {
  const worker = new Worker(new URL('../worker/fleet.worker.ts', import.meta.url), {
    type: 'module',
    name: 'fleet',
  });
  const post = (message: ToWorker) => worker.postMessage(message);
  let lastActiveAt = Number.NEGATIVE_INFINITY;

  worker.onmessage = (event: MessageEvent<FromWorker>) => {
    const message = event.data;
    switch (message.type) {
      case 'frame':
        handlers.onFrame(message.frame, message.bytes, wallClock());
        break;
      case 'reset':
        handlers.onReset();
        break;
      case 'source':
        handlers.onSource(message);
        break;
      case 'event':
        handlers.onEvent(message.event);
        break;
      case 'error':
        console.error('[fleet.worker]', message.message);
        break;
    }
  };
  worker.onerror = (event) => console.error('[fleet.worker]', event.message);

  post({ type: 'start', ...config });
  return {
    setVisible: (visible) => post({ type: 'view', visible }),
    markActive: () => {
      const now = wallClock();
      if (now - lastActiveAt < ACTIVE_THROTTLE_MS) return;
      lastActiveAt = now;
      post({ type: 'active' });
    },
    command: (robot, command) => post({ type: 'command', robot, command }),
    stop: () => {
      post({ type: 'stop' });
      worker.terminate();
    },
  };
}
