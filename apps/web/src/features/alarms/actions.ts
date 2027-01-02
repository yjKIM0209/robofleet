import { ApiError } from '@/api/client';
import { selection } from '@/render/selection';
import { robotIndex, type Alarm } from './model';

/**
 * 위치 보기: 알람의 주 로봇(robotCode)을 고릅니다 (화면설계서 D-9) — 맵이 그 로봇으로 옮겨 가 따라가고, 오른쪽 패널은 로봇 상세 탭이 됩니다.
 * 코드 형식이 틀리면 false
 */
export function focusAlarm(alarm: Alarm): boolean {
  const robot = robotIndex(alarm.robotCode);
  if (robot === null) return false;
  selection.getState().select(robot);
  return true;
}

/** 확인 실패 안내 문구 (공통 오류 안내 계층이 생기기 전까지 카드 · 배너에 직접 표시) */
export function ackErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409) return '이미 확인됐거나 해소된 알람입니다. 목록을 다시 맞췄습니다.';
    if (error.status === 404) return '알람을 찾을 수 없습니다. 목록을 다시 맞췄습니다.';
    return `확인하지 못했습니다 (${error.status}). 잠시 후 다시 시도해 주세요.`;
  }
  return '서버에 연결하지 못해 확인하지 못했습니다.';
}
