import { uuidV4 } from '@/lib/uuid';
import { PREVIEW_FLEET } from '@/mock/previewFleet';
import { loadBundledMapV1 } from '@/protocol/map';
import { fleetLink } from '@/render/fleetLink';
import type { Command, RobotCommandType, RobotDetail } from './api';
import { parseRobotCode } from './model';

/**
 * 미리보기(서버 없음)의 로봇 상세 · 원격 명령 (docs/guide/web-api.md 7장 — 목 데이터는 "데이터 원천" 자리에만).
 * - 상세: 맵 Worker의 목 피드와 같은 규모 · 시드로 만든 목 함대에서 제원 · 주차 칸 · 장애 부위를 씁니다. 하는 일 · 경로는 흉내 내지 않습니다
 *   (목 함대는 목적지 없이 맵을 걷기만 함). 실시간 값(상태 · 배터리 · 위치)은 라이브와 똑같이 텔레메트리에서 읽습니다.
 * - 명령: 접수된 명령(REQUESTED)을 만들어 Worker의 목 함대로 넘기고, 결과는 라이브와 같은 COMMAND_UPDATED 이벤트로 받습니다.
 * 목 함대 코드는 이때만 불러옵니다.
 */
type PreviewFleetInfo = {
  detail(index: number): RobotDetail;
};

let cached: Promise<PreviewFleetInfo> | null = null;

function loadPreviewFleet(): Promise<PreviewFleetInfo> {
  cached ??= (async () => {
    const [map, { createMockFleet }] = await Promise.all([
      loadBundledMapV1(),
      import('@/mock/fleet'),
    ]);
    const fleet = createMockFleet(map, { ...PREVIEW_FLEET, startTimeMs: Date.now() });
    return {
      detail: (index) => ({
        ...fleet.robots[index],
        modelSpec: fleet.model,
        faultComponent: fleet.faultOf(index),
        currentMission: null,
        pendingCommand: null,
        recentAlarms: [],
        status: null,
        task: null,
        parked: false,
        loaded: false,
        goalNodeId: null,
        route: [],
      }),
    };
  })();
  return cached;
}

export async function loadPreviewDetail(code: string): Promise<RobotDetail | null> {
  const index = parseRobotCode(code, PREVIEW_FLEET.robotCount);
  if (index === null) return null;
  return (await loadPreviewFleet()).detail(index);
}

/** 미리보기 명령 접수: 접수 응답(REQUESTED)을 돌려주고 Worker로 넘깁니다. 맵이 아직 없으면 바로 REJECTED */
export function sendPreviewCommand(
  robot: number,
  code: string,
  type: RobotCommandType,
  nowMs: number = Date.now(),
): Command {
  const id = uuidV4();
  const command: Command = {
    id,
    target: 'ROBOT',
    robotCode: code,
    type,
    status: 'REQUESTED',
    requestedBy: '미리보기',
    requestedAt: new Date(nowMs).toISOString(),
    sentAt: null,
    ackedAt: null,
    completedAt: null,
    latencyMs: null,
    failureReason: null,
    idempotencyKey: id,
  };
  if (fleetLink.previewCommand(robot, command)) return command;
  return {
    ...command,
    status: 'REJECTED',
    completedAt: command.requestedAt,
    failureReason: '맵이 아직 준비되지 않았습니다',
  };
}
