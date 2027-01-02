import type { Schemas } from '@/api/schema';
import type { WarehouseMapV1 } from '@/protocol/map';
import { createMockFleet, type MockFleet, type MockFleetOptions } from './fleet';

/**
 * 목 로봇 무리를 10Hz 텔레메트리 프레임 흐름으로 바꿉니다. 서버 WebSocket 대신 쓰는 미리보기 데이터 원천입니다.
 * 따로 타이머를 돌리지 않고, 렌더 티커가 매 프레임 poll(now)을 부르면 그동안 지난 틱만큼 진행합니다
 * (docs/guide/web-realtime.md "티커 외에 루프를 따로 만들지 않음").
 */
export const MOCK_TICK_MS = 100;
/** 한 번에 따라잡는 최대 틱 수. 이보다 오래 멈췄으면(숨긴 탭 등) 건너뛰고 지금 시각부터 다시 셉니다 */
const MAX_CATCH_UP_TICKS = 10;

export type MockFeedPoll = {
  /** 새 스냅샷 (전체 스냅샷이라 마지막 것만 보냅니다) */
  frames: ArrayBuffer[];
  /** 시간이 건너뛰었음 — 받는 쪽은 보간 버퍼를 비웁니다 */
  resynced: boolean;
};

export type MockFeed = {
  readonly robots: readonly Schemas['RobotSummary'][];
  /** 목 함대 (미리보기 원격 명령을 흉내 낼 때 씀) */
  readonly fleet: MockFleet;
  poll(nowMs: number): MockFeedPoll;
};

export function createMockFeed(
  map: WarehouseMapV1,
  options: Omit<MockFleetOptions, 'startTimeMs'> & { startTimeMs: number },
): MockFeed {
  const fleet = createMockFleet(map, options);
  let nextAt = options.startTimeMs;
  let started = false;

  return {
    robots: fleet.robots,
    fleet,
    poll(nowMs) {
      if (!started) {
        started = true;
        nextAt = options.startTimeMs + MOCK_TICK_MS;
        return { frames: [fleet.frame(options.startTimeMs)], resynced: false };
      }
      let steps = 0;
      let at = nextAt - MOCK_TICK_MS;
      while (nowMs >= nextAt && steps < MAX_CATCH_UP_TICKS) {
        fleet.step();
        at = nextAt;
        nextAt += MOCK_TICK_MS;
        steps++;
      }
      let resynced = false;
      if (nowMs >= nextAt) {
        // 너무 오래 멈춤: 밀린 시간은 버리고 지금부터 다시 10Hz
        resynced = true;
        at = nowMs;
        nextAt = nowMs + MOCK_TICK_MS;
      }
      return { frames: steps > 0 ? [fleet.frame(at)] : [], resynced };
    },
  };
}
