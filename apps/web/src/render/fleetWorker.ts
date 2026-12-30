import type { TelemetryFrame } from '@/protocol/telemetry';
import type { FromWorker, ToWorker } from '@/worker/messages';

export type FleetWorkerHandlers = {
  onFrame(frame: TelemetryFrame, bytes: number, receivedAtMs: number): void;
  /** 시간이 건너뜀(숨긴 탭에서 돌아옴 등) — 보간 버퍼를 비웁니다 */
  onReset(): void;
};

export type FleetWorker = {
  setVisible(visible: boolean): void;
  stop(): void;
};

const wallClock = () => performance.timeOrigin + performance.now();

/** fleet.worker를 띄우고 미리보기 데이터 원천을 시작합니다 (설계서 8-1). */
export function startFleetWorker(
  config: { robotCount: number; activeCount: number },
  handlers: FleetWorkerHandlers,
): FleetWorker {
  const worker = new Worker(new URL('../worker/fleet.worker.ts', import.meta.url), {
    type: 'module',
    name: 'fleet',
  });
  const post = (message: ToWorker) => worker.postMessage(message);

  worker.onmessage = (event: MessageEvent<FromWorker>) => {
    const message = event.data;
    switch (message.type) {
      case 'frame':
        handlers.onFrame(message.frame, message.bytes, wallClock());
        break;
      case 'reset':
        handlers.onReset();
        break;
      case 'error':
        console.error('[fleet.worker]', message.message);
        break;
    }
  };
  worker.onerror = (event) => console.error('[fleet.worker]', event.message);

  post({ type: 'start', source: 'preview', ...config });
  return {
    setVisible: (visible) => post({ type: 'view', visible }),
    stop: () => {
      post({ type: 'stop' });
      worker.terminate();
    },
  };
}
