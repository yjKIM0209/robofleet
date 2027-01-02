import type { Schemas } from '@/api/schema';
import type { LiveEvent } from '@/worker/messages';

/**
 * Worker가 받은 데이터 원천 · 서버 이벤트를 React 기능(알람 콘솔 등)에 넘기는 창구입니다 (설계서 8-4).
 * 텔레메트리는 여기로 오지 않습니다 — 원천이 바뀔 때와 알람 같은 드문 이벤트만 지나갑니다.
 * 반대 방향으로는 미리보기 원격 명령 하나만 지나갑니다 (서버가 없어 REST 대신 Worker의 목 함대로 보냄).
 */
export type PreviewCommandPort = (robot: number, command: Schemas['Command']) => void;

export type FleetLinkSource = 'pending' | 'live' | 'preview';

export type FleetLinkMessage =
  /** 라이브 서버에 (다시) 연결됨. `seq` = HELLO의 현재 이벤트 순번 */
  { kind: 'hello'; seq: number } | { kind: 'event'; event: LiveEvent };

type Listener = () => void;

export class FleetLink {
  private source: FleetLinkSource = 'pending';
  private readonly listeners = new Set<Listener>();
  private readonly messageListeners = new Set<(message: FleetLinkMessage) => void>();
  private commandPort: PreviewCommandPort | null = null;

  /** useSyncExternalStore용 (원천이 바뀔 때만 알림) */
  readonly subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSource = (): FleetLinkSource => this.source;

  /** 연결 · 이벤트 구독. 해제 함수를 돌려줍니다 */
  onMessage(listener: (message: FleetLinkMessage) => void): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  setSource(source: FleetLinkSource, seq?: number): void {
    if (source !== this.source) {
      this.source = source;
      for (const listener of this.listeners) listener();
    }
    if (source === 'live' && seq !== undefined) this.emit({ kind: 'hello', seq });
  }

  event(event: LiveEvent): void {
    this.emit({ kind: 'event', event });
  }

  /** 맵 캔버스가 Worker를 띄우면 등록하고, 떨어질 때 null */
  setCommandPort(port: PreviewCommandPort | null): void {
    this.commandPort = port;
  }

  /** 미리보기 원격 명령을 Worker로 보냅니다. 맵이 아직 없으면 false */
  previewCommand(robot: number, command: Schemas['Command']): boolean {
    if (!this.commandPort) return false;
    this.commandPort(robot, command);
    return true;
  }

  /** 맵이 떨어질 때 (원천이 다시 정해질 때까지 pending) */
  reset(): void {
    this.setSource('pending');
    this.commandPort = null;
  }

  private emit(message: FleetLinkMessage): void {
    for (const listener of this.messageListeners) listener(message);
  }
}

/** 화면에 맵이 하나라 창구도 하나입니다. */
export const fleetLink = new FleetLink();
