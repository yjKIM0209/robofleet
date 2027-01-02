import { api } from '@/api/client';
import type { Schemas } from '@/api/schema';
import type { FleetLinkSource } from '@/render/fleetLink';

/** 로봇 · 명령 REST 호출 (protocol/openapi-v1.yaml robots · commands). 컴포넌트는 이 함수들을 쿼리 · 변경 훅으로만 씁니다 */
export type RobotDetail = Schemas['RobotDetail'];
export type Command = Schemas['Command'];
export type RobotCommandType = Schemas['RobotCommandType'];

/** 로봇 상세: 제원 · 장애 부위 · 처리 중 명령 · 최근 알람 · 하는 일 · 경로 */
export function getRobotDetail(code: string, signal?: AbortSignal): Promise<RobotDetail> {
  return api.get<RobotDetail>(`/api/v1/robots/${encodeURIComponent(code)}`, { signal });
}

/**
 * 원격 명령 접수 (202, REQUESTED 또는 바로 REJECTED). 결과는 WebSocket COMMAND_UPDATED로 옵니다.
 * 같은 Idempotency-Key로 다시 보내면 서버는 처음 명령을 돌려줍니다 (네트워크 오류로 응답을 못 받았을 때 안전하게 다시 보냄).
 */
export function sendRobotCommand(
  code: string,
  type: RobotCommandType,
  idempotencyKey: string,
): Promise<Command> {
  return api.post<Command>(`/api/v1/robots/${encodeURIComponent(code)}/commands`, {
    body: { type },
    headers: { 'Idempotency-Key': idempotencyKey },
  });
}

/** 이 로봇의 최근 명령 (최신순) */
export async function getRobotCommands(
  code: string,
  size: number,
  signal?: AbortSignal,
): Promise<Command[]> {
  const page = await api.get<Schemas['CommandPage']>('/api/v1/commands', {
    query: { robotCode: code, size },
    signal,
  });
  return page.content;
}

export function getCommand(id: string, signal?: AbortSignal): Promise<Command> {
  return api.get<Command>(`/api/v1/commands/${encodeURIComponent(id)}`, { signal });
}

/** 쿼리 키 (docs/guide/web-api.md 3장). 데이터 원천(라이브 · 미리보기)마다 따로 둡니다 */
export const robotKeys = {
  all: ['robots'] as const,
  detail: (source: FleetLinkSource, code: string) =>
    [...robotKeys.all, 'detail', source, code] as const,
  commands: (source: FleetLinkSource, code: string) =>
    [...robotKeys.all, 'commands', source, code] as const,
};
