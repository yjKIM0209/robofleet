import type { TelemetryFrame } from '@/protocol/telemetry';

/**
 * 메인 스레드 ↔ fleet.worker 메시지 (설계서 8-1).
 * 텔레메트리 프레임의 필드별 배열은 복사하지 않고 넘깁니다 (postMessage 두 번째 인자 = transferList).
 */
export type ToWorker =
  /** 데이터 원천 시작. 지금은 미리보기(목 데이터)만 있고, 라이브(WebSocket)는 같은 자리에 붙습니다 */
  | { type: 'start'; source: 'preview'; robotCount: number; activeCount: number }
  /** 탭 보임 · 숨김 (protocol/ws-v1.md VIEW와 같은 뜻) */
  | { type: 'view'; visible: boolean }
  | { type: 'stop' };

export type FromWorker =
  | { type: 'frame'; frame: TelemetryFrame; bytes: number }
  /** 시간이 건너뛰었음 — 받는 쪽은 보간 버퍼를 비웁니다 */
  | { type: 'reset' }
  | { type: 'error'; message: string };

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
