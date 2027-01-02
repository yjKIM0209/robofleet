import { loadBundledMapV1 } from '@/protocol/map';
import { PreviewSource } from './fleetSource';
import { LiveSource } from './liveSource';
import type { FromWorker, LiveEndReason, ToWorker } from './messages';

/**
 * 텔레메트리 Worker (설계서 8-1): 데이터 원천 · 디코딩을 메인 스레드 밖에서 합니다.
 * 라이브 서버 주소가 있으면 WebSocket으로 받고, 서버가 없거나 끊기면 미리보기(목 데이터)로 바꿉니다.
 * 메인 스레드는 받은 배열을 FleetBuffer에 넣고 그리기만 합니다.
 */
type WorkerScope = {
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
};
const scope = self as unknown as WorkerScope;
const wallClock = () => performance.timeOrigin + performance.now();
const post = (message: FromWorker, transfer?: ArrayBuffer[]) =>
  scope.postMessage(message, transfer ?? []);

let source: PreviewSource | LiveSource | null = null;
let visible = true;
let stopped = false;

scope.onmessage = (event) => {
  const message = event.data;
  switch (message.type) {
    case 'start':
      if (message.liveUrl) startLive(message.liveUrl, message);
      else void startPreview(message);
      break;
    case 'view':
      visible = message.visible;
      source?.setVisible(message.visible);
      break;
    case 'active':
      if (source instanceof LiveSource) source.markActive();
      break;
    case 'command':
      if (source instanceof PreviewSource) source.command(message.robot, message.command);
      break;
    case 'stop':
      stopped = true;
      source?.stop();
      source = null;
      break;
  }
};

type PreviewConfig = { robotCount: number; activeCount: number };

function startLive(url: string, preview: PreviewConfig): void {
  const live = new LiveSource(url, {
    post,
    connect: (target) => new WebSocket(target),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    onEnd: (reason) => {
      if (source !== live || stopped) return;
      source = null;
      console.info(`[fleet.worker] 라이브 연결 종료(${reason}) → 미리보기 데이터로 전환`);
      post({ type: 'reset' });
      void startPreview(preview, reason);
    },
  });
  source = live;
  live.start();
  if (!visible) live.setVisible(false);
}

async function startPreview(config: PreviewConfig, reason?: LiveEndReason): Promise<void> {
  try {
    const map = await loadBundledMapV1();
    if (stopped) return;
    const preview = new PreviewSource(map, config, {
      post,
      now: wallClock,
      setInterval: (fn, ms) => setInterval(fn, ms),
      clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
    });
    source = preview;
    post({
      type: 'source',
      source: 'preview',
      robotCount: config.robotCount,
      maxActive: config.activeCount,
      stressMode: false,
      reason,
    });
    preview.start();
    if (!visible) preview.setVisible(false);
  } catch (error) {
    post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
}
