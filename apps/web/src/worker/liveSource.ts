import type { Schemas } from '@/api/schema';
import { decodeTelemetry, TelemetryDecodeError, type TelemetryFrame } from '@/protocol/telemetry';
import { isLiveEvent, transferList, type FromWorker, type LiveEndReason } from './messages';

/** 끊긴 뒤 다시 연결하기까지 기다리는 시간. 다섯 번 실패하면 포기합니다 (protocol/ws-v1.md) */
export const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 16000] as const;
/** 서버 종료 코드 (protocol/ws-v1.md) */
export const CLOSE_FULL = 4001;
export const CLOSE_IDLE = 4002;

/** 브라우저 WebSocket 중 이 원천이 쓰는 부분 (테스트에서 가짜로 바꿉니다) */
export type SocketLike = {
  binaryType: BinaryType;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  send(data: string): void;
  close(code?: number): void;
};

export type LiveDeps = {
  post(message: FromWorker, transfer?: ArrayBuffer[]): void;
  connect(url: string): SocketLike;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  /** 라이브를 더 쓸 수 없음 → 받는 쪽이 미리보기로 바꿉니다 */
  onEnd(reason: LiveEndReason): void;
};

type HelloPayload = Schemas['HelloPayload'];

/**
 * Worker 안의 라이브 데이터 원천: 서버 WebSocket(`/ws/fleet`) → 바이너리 스냅샷 디코딩 → 메인 스레드로 전달 (설계서 7-3 · 8-1).
 * - 접속하면 서버가 HELLO(로봇 수 · 운행 상한 · 현재 이벤트 순번)를 먼저 보내고, 이후 100ms마다 전체 스냅샷을 보냅니다.
 * - 알람 이벤트(ALARM_RAISED · ALARM_UPDATED)는 해석하지 않고 그대로 메인 스레드에 넘깁니다 (순번 확인 · 캐시 반영은 메인 쪽).
 * - 숨긴 탭: 서버에 VIEW를 알려 1Hz로만 받고, 최신 1개만 들고 있다가 다시 보이면 reset 후 넘깁니다.
 * - 끊기면 1 → 2 → 4 → 8 → 16초 뒤 다시 연결, 다섯 번 실패하면 포기합니다.
 *   한 번도 연결되지 않았거나(서버 없음) 접속자가 많거나(4001) 무조작으로 끊기면(4002) 바로 포기합니다.
 */
export class LiveSource {
  private socket: SocketLike | null = null;
  private retryTimer: unknown = null;
  private failures = 0;
  private everConnected = false;
  private visible = true;
  private stopped = false;
  private latest: { frame: TelemetryFrame; bytes: number } | null = null;
  private decodeErrorReported = false;

  constructor(
    private readonly url: string,
    private readonly deps: LiveDeps,
  ) {}

  start(): void {
    this.connect();
  }

  setVisible(visible: boolean): void {
    if (visible === this.visible) return;
    this.visible = visible;
    this.send({ type: 'VIEW', visible });
    if (visible) {
      this.deps.post({ type: 'reset' });
      this.flush();
    }
  }

  /** 사용자 조작 알림 (무조작 30분이면 서버가 끊음). 보내는 횟수 제한은 메인 스레드가 합니다 */
  markActive(): void {
    this.send({ type: 'ACTIVE' });
  }

  stop(): void {
    this.stopped = true;
    if (this.retryTimer !== null) this.deps.clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onclose = null;
      socket.close(1000);
    }
  }

  private connect(): void {
    this.retryTimer = null;
    const socket = this.deps.connect(this.url);
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => {
      if (!this.visible) this.send({ type: 'VIEW', visible: false });
    };
    socket.onmessage = (event) => {
      const data: unknown = event.data;
      if (data instanceof ArrayBuffer) this.onFrame(data);
      else if (typeof data === 'string') this.onText(data);
    };
    socket.onclose = (event) => this.onClose(event.code);
    socket.onerror = null; // 오류 뒤에는 항상 close가 오므로 close에서 처리합니다
    this.socket = socket;
  }

  private onText(text: string): void {
    let message: { type?: unknown; seq?: unknown; payload?: unknown };
    try {
      message = JSON.parse(text) as typeof message;
    } catch {
      return;
    }
    if (isLiveEvent(message)) {
      this.deps.post({ type: 'event', event: message }); // 숨긴 탭에서도 넘김 (알람 목록은 탭과 무관하게 맞아야 함)
      return;
    }
    if (message.type !== 'HELLO') return; // 명령 · 미션 이벤트는 해당 화면을 만들 때 받습니다
    const hello = message.payload as HelloPayload;
    if (this.everConnected) this.deps.post({ type: 'reset' }); // 다시 연결됨: 끊긴 동안의 보간을 버림
    this.everConnected = true;
    this.failures = 0;
    this.deps.post({
      type: 'source',
      source: 'live',
      robotCount: hello.sim.robotCount,
      maxActive: hello.sim.maxActive,
      stressMode: hello.sim.stressMode,
      seq: hello.seq,
    });
  }

  private onFrame(buffer: ArrayBuffer): void {
    let frame: TelemetryFrame;
    try {
      frame = decodeTelemetry(buffer);
    } catch (error) {
      if (!(error instanceof TelemetryDecodeError)) throw error;
      if (!this.decodeErrorReported) this.deps.post({ type: 'error', message: error.message });
      this.decodeErrorReported = true; // 버전이 다른 서버: 그리지 않고 한 번만 알림
      return;
    }
    this.latest = { frame, bytes: buffer.byteLength };
    if (this.visible) this.flush();
  }

  private flush(): void {
    if (!this.latest) return;
    const { frame, bytes } = this.latest;
    this.latest = null;
    this.deps.post({ type: 'frame', frame, bytes }, transferList(frame));
  }

  private onClose(code: number): void {
    this.socket = null;
    if (this.stopped) return;
    if (code === CLOSE_FULL) return this.end('full');
    if (code === CLOSE_IDLE) return this.end('idle');
    if (!this.everConnected) return this.end('unreachable');
    if (this.failures >= RECONNECT_DELAYS_MS.length) return this.end('lost');
    const delay = RECONNECT_DELAYS_MS[this.failures];
    this.failures++;
    this.retryTimer = this.deps.setTimeout(() => this.connect(), delay);
  }

  private end(reason: LiveEndReason): void {
    this.stopped = true;
    this.deps.onEnd(reason);
  }

  private send(message: Schemas['WsClientMessage']): void {
    try {
      this.socket?.send(JSON.stringify(message));
    } catch {
      // 연결 중 · 닫히는 중이면 보내지 못해도 됩니다 (VIEW는 onopen에서 다시 보냄)
    }
  }
}
