import type { Schemas } from '@/api/schema';
import { createMockFeed, MOCK_TICK_MS, type MockFeed } from '@/mock/feed';
import type { WarehouseMapV1 } from '@/protocol/map';
import { decodeTelemetry, type TelemetryFrame } from '@/protocol/telemetry';
import { transferList, type FromWorker } from './messages';
import { PreviewCommandRelay } from './previewCommands';

/** 숨긴 탭에서는 1Hz (설계서 8-7 · 13-3: 서버도 숨긴 세션에는 1Hz로 보냄) */
export const HIDDEN_INTERVAL_MS = 1000;

export type SourceDeps = {
  post(message: FromWorker, transfer?: ArrayBuffer[]): void;
  now(): number;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
};

/**
 * Worker 안의 미리보기 데이터 원천: 목 피드 → 바이너리 프레임 → 디코딩 → 메인 스레드로 전달.
 * 라이브 서버가 없을 때 씁니다. 보임 · 숨김 처리와 전달 방식은 라이브 원천(`liveSource.ts`)과 같습니다.
 * - 보이는 동안: 10Hz로 프레임마다 바로 넘깁니다.
 * - 숨긴 동안: 1Hz로 진행하되 넘기지 않고 최신 프레임 1개만 들고 있습니다 (메인 스레드에 쌓이지 않게).
 * - 다시 보이면: reset을 보내고 지금 시각의 프레임부터 넘깁니다.
 * - 원격 명령: 목 함대로 흉내 내 라이브와 같은 COMMAND_UPDATED 이벤트를 보냅니다 (순번은 이 원천 안에서 1부터).
 * 타이머 · 시계 · 전송은 주입받아 브라우저 없이 테스트합니다.
 */
export class PreviewSource {
  private readonly feed: MockFeed;
  private timer: unknown = null;
  private visible = true;
  private latest: { frame: TelemetryFrame; bytes: number } | null = null;
  private readonly commands: PreviewCommandRelay;
  private seq = 0;

  constructor(
    map: WarehouseMapV1,
    config: { robotCount: number; activeCount: number },
    private readonly deps: SourceDeps & { random?: () => number },
  ) {
    this.feed = createMockFeed(map, { ...config, startTimeMs: deps.now() });
    this.commands = new PreviewCommandRelay(this.feed.fleet, deps.random);
  }

  /** 미리보기 원격 명령 접수 (다음 단계에 SENT 또는 REJECTED) */
  command(robot: number, command: Schemas['Command']): void {
    this.commands.submit(command, robot);
  }

  start(): void {
    this.pump();
    this.schedule();
  }

  setVisible(visible: boolean): void {
    if (visible === this.visible) return;
    this.visible = visible;
    if (visible) {
      this.deps.post({ type: 'reset' });
      this.pump();
      this.flush();
    }
    this.schedule();
  }

  stop(): void {
    if (this.timer !== null) this.deps.clearInterval(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    this.stop();
    this.timer = this.deps.setInterval(
      () => this.pump(),
      this.visible ? MOCK_TICK_MS : HIDDEN_INTERVAL_MS,
    );
  }

  private pump(): void {
    const now = this.deps.now();
    const { frames, resynced } = this.feed.poll(now);
    if (resynced && this.visible) this.deps.post({ type: 'reset' });
    if (frames.length > 0) {
      for (const payload of this.commands.step(now)) {
        this.seq++;
        this.deps.post({
          type: 'event',
          event: { type: 'COMMAND_UPDATED', seq: this.seq, ts: Math.round(now), payload },
        });
      }
    }
    for (const buffer of frames) {
      this.latest = { frame: decodeTelemetry(buffer), bytes: buffer.byteLength };
      if (this.visible) this.flush();
    }
  }

  private flush(): void {
    if (!this.latest) return;
    const { frame, bytes } = this.latest;
    this.latest = null;
    this.deps.post({ type: 'frame', frame, bytes }, transferList(frame));
  }
}
