import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import { ApiError } from '@/api/client';
import { useFleetSource } from '@/features/alarms';
import { EMPTY_ARRAY } from '@/lib/empty';
import { uuidV4 } from '@/lib/uuid';
import type { FleetLinkSource } from '@/render/fleetLink';
import { loadBundledMapV1 } from '@/protocol/map';
import { fleetLink } from '@/render/fleetLink';
import { selectedRobot } from '@/render/selectedRobot';
import { selection } from '@/render/selection';
import {
  getCommand,
  getRobotCommands,
  getRobotDetail,
  robotKeys,
  sendRobotCommand,
  type Command,
  type RobotCommandType,
  type RobotDetail,
} from './api';
import { applyCommand, applyCommands, pendingCommand, robotCodeOf } from './model';
import { loadPreviewDetail, sendPreviewCommand } from './preview';

/** 라이브 상세를 다시 받는 간격: 경로선 · 하는 일 · 처리 중 명령 (미션 이벤트가 생기기 전까지) */
export const DETAIL_REFRESH_MS = 1000;
/** 명령 기록 건수 (화면설계서 M02-7) */
export const HISTORY_SIZE = 5;
/** 처리 중으로 알고 있는 명령이 상세에 없으면, 이만큼 지난 뒤 한 번 직접 조회해 맞춤 (이벤트를 놓쳤을 때) */
const RECONCILE_AFTER_MS = 2000;

/** 선택한 로봇 번호 (없으면 null) */
export function useSelectedIndex(): number | null {
  return useStore(selection, (s) => s.robot);
}

export function useFollow(): boolean {
  return useStore(selection, (s) => s.follow);
}

/** 선택한 로봇의 실시간 값 (4Hz) */
export function useSelectedTelemetry() {
  return useSyncExternalStore(selectedRobot.subscribe, selectedRobot.getSnapshot);
}

/** 번들 맵 (스테이션 코드 찾기용). 라이브도 같은 맵 v1을 씁니다 */
export function useBundledMap() {
  return useQuery({
    queryKey: ['map', 'bundled'],
    queryFn: loadBundledMapV1,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  }).data;
}

/**
 * 로봇 상세. 라이브는 1초마다 다시 받아 경로선 · 하는 일 · 처리 중 명령을 맞춥니다 (숨긴 탭에서는 멈춤).
 * 같은 쿼리를 맵 표시(경로선)와 패널이 함께 써도 요청은 한 번입니다.
 */
export function useRobotDetail(code: string | null) {
  const source = useFleetSource();
  const live = source === 'live';
  return useQuery<RobotDetail | null>({
    queryKey: robotKeys.detail(source, code ?? ''),
    queryFn: ({ signal }) =>
      code === null ? null : live ? getRobotDetail(code, signal) : loadPreviewDetail(code),
    enabled: code !== null && source !== 'pending',
    refetchInterval: live ? DETAIL_REFRESH_MS : false,
    staleTime: live ? 0 : Number.POSITIVE_INFINITY,
  });
}

/**
 * 이 로봇의 최근 명령 (최신순, 최대 5건). 쿼리 캐시 한 칸에 접수 응답 · COMMAND_UPDATED 이벤트 · 조회 결과를 모아
 * 단계가 앞서는 쪽만 남깁니다 (applyCommand). 라이브면 선택할 때 한 번 조회해 캐시에 있던 것과 합칩니다.
 */
export function useRobotCommands(code: string | null): readonly Command[] {
  const source = useFleetSource();
  const client = useQueryClient();
  const key = robotKeys.commands(source, code ?? '');
  const { data } = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const fetched =
        source === 'live' ? await getRobotCommands(code ?? '', HISTORY_SIZE, signal) : [];
      // 조회하는 동안 접수 응답 · 이벤트로 먼저 들어온 것과 합침 (조회 결과가 그보다 먼저 만들어졌을 수 있음)
      return applyCommands(client.getQueryData<Command[]>(key) ?? [], fetched, HISTORY_SIZE);
    },
    enabled: code !== null && source !== 'pending',
    staleTime: Number.POSITIVE_INFINITY,
  });
  return data ?? EMPTY_ARRAY;
}

/**
 * 명령 한 건을 그 로봇의 명령 목록 캐시에 반영합니다. `create`면 캐시가 없어도 만듭니다 (보고 있는 로봇의 접수 응답 · 처리 중 명령).
 * 이벤트처럼 아무 로봇 것이나 오는 것은 캐시가 있을 때만 고칩니다 — 빈 캐시를 만들면 그 로봇을 고를 때 조회를 건너뛰게 됩니다.
 */
function putCommand(
  client: QueryClient,
  source: FleetLinkSource,
  command: Command,
  create: boolean,
) {
  if (!command.robotCode) return; // 전체 명령(FLEET)은 로봇 상세에 쓰지 않음
  client.setQueryData<Command[]>(robotKeys.commands(source, command.robotCode), (old) =>
    old ? applyCommand(old, command, HISTORY_SIZE) : create ? [command] : old,
  );
}

export type SendCommandInput = {
  robot: number;
  code: string;
  type: RobotCommandType;
  /** 같은 요청을 다시 보낼 때(응답을 못 받음) 같은 키를 씁니다 */
  key: string;
};

export function newCommandInput(robot: number, type: RobotCommandType): SendCommandInput {
  return { robot, code: robotCodeOf(robot), type, key: uuidV4() };
}

/** 원격 명령 보내기. 낙관적 업데이트 없이 접수 응답 · 이벤트로만 상태를 바꿉니다 (화면설계서 M02-6) */
export function useSendCommand() {
  const source = useFleetSource();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: SendCommandInput) =>
      source === 'live'
        ? sendRobotCommand(input.code, input.type, input.key)
        : Promise.resolve(sendPreviewCommand(input.robot, input.code, input.type)),
    onSuccess: (command) => putCommand(client, source, command, true),
  });
}

/** 접수 전 실패의 HTTP 상태 (연결 실패면 null) */
export function errorStatus(error: unknown): number | null {
  return error instanceof ApiError ? error.status : null;
}

/**
 * 명령 이벤트를 명령 목록 캐시에 합칩니다. 맵 화면에 한 번만 붙입니다 (RobotMapOverlay).
 * 상세에 처리 중 명령이 있으면 합치고, 처리 중으로 알고 있던 명령이 상세에서 사라졌으면 한 번 조회해 맞춥니다 (끊긴 동안 이벤트를 놓쳤을 때).
 */
export function useCommandFeed(code: string | null, detail: RobotDetail | null | undefined): void {
  const source = useFleetSource();
  const client = useQueryClient();
  useEffect(
    () =>
      fleetLink.onMessage((message) => {
        if (message.kind === 'event' && message.event.type === 'COMMAND_UPDATED') {
          putCommand(client, source, message.event.payload, false);
        }
      }),
    [client, source],
  );

  useEffect(() => {
    if (!detail || code === null || detail.code !== code) return;
    if (detail.pendingCommand) {
      putCommand(client, source, detail.pendingCommand, true);
      return;
    }
    const list = client.getQueryData<Command[]>(robotKeys.commands(source, code)) ?? EMPTY_ARRAY;
    const pending = pendingCommand(list);
    if (!pending || source !== 'live') return;
    if (Date.now() - Date.parse(pending.requestedAt) < RECONCILE_AFTER_MS) return;
    const controller = new AbortController();
    getCommand(pending.id, controller.signal)
      .then((command) => putCommand(client, source, command, true))
      .catch(() => undefined); // 다음 상세 응답 때 다시 맞춤
    return () => controller.abort();
  }, [client, code, detail, source]);
}
