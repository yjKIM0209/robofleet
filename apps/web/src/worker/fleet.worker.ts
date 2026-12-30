import { loadBundledMapV1 } from '@/protocol/map';
import { PreviewSource } from './fleetSource';
import type { FromWorker, ToWorker } from './messages';

/**
 * 텔레메트리 Worker (설계서 8-1): 데이터 원천 · 디코딩을 메인 스레드 밖에서 합니다.
 * 메인 스레드는 받은 배열을 FleetBuffer에 넣고 그리기만 합니다.
 */
type WorkerScope = {
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
};
const scope = self as unknown as WorkerScope;
const wallClock = () => performance.timeOrigin + performance.now();

let source: PreviewSource | null = null;
let visible = true;
let stopped = false;

scope.onmessage = (event) => {
  const message = event.data;
  switch (message.type) {
    case 'start':
      void start(message.robotCount, message.activeCount);
      break;
    case 'view':
      visible = message.visible;
      source?.setVisible(message.visible);
      break;
    case 'stop':
      stopped = true;
      source?.stop();
      source = null;
      break;
  }
};

async function start(robotCount: number, activeCount: number): Promise<void> {
  try {
    const map = await loadBundledMapV1();
    if (stopped) return;
    source = new PreviewSource(
      map,
      { robotCount, activeCount },
      {
        post: (message, transfer) => scope.postMessage(message, transfer ?? []),
        now: wallClock,
        setInterval: (fn, ms) => setInterval(fn, ms),
        clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
      },
    );
    source.start();
    if (!visible) source.setVisible(false);
  } catch (error) {
    scope.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
