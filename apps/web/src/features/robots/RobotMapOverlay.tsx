import { useEffect } from 'react';
import { EMPTY_ARRAY } from '@/lib/empty';
import { RobotStatusCode } from '@/protocol/telemetry';
import { selection } from '@/render/selection';
import {
  useCommandFeed,
  useFollow,
  useRobotDetail,
  useSelectedIndex,
  useSelectedTelemetry,
} from './hooks';
import { parseRobotCode, robotCodeOf } from './model';

/** 주소 검색 파라미터 이름 (화면설계서 M02 경로 /?robot=AMR-0123) */
export const ROBOT_PARAM = 'robot';
/** 주소에서 받는 코드의 최대 번호. 렌더러는 아직 없는 번호면 그 로봇이 그려질 때까지 기다립니다 */
const MAX_CODE = 9999;

/**
 * 맵 화면에 항상 붙어 있는 로봇 선택 연결 (패널 탭과 무관): 명령 이벤트 합치기, 선택 로봇 경로를 렌더러에 넘기기,
 * 주소 ?robot= 읽기 · 맞추기, Esc로 따라가기 끄기, "따라가는 중" 칩 (화면설계서 D-9 · M02-9).
 */
export function RobotMapOverlay() {
  const robot = useSelectedIndex();
  const follow = useFollow();
  const code = robot === null ? null : robotCodeOf(robot);
  const detail = useRobotDetail(code).data;
  const t = useSelectedTelemetry();
  const status = t !== null && t.robot === robot ? t.status : null;
  useCommandFeed(code, detail);
  useUrlSelection(code);

  // 경로선: 상세 응답이 이 로봇 것일 때만. 장애 · 통신 끊김이면 가던 길이 의미 없어 그리지 않음
  const stopped = status === RobotStatusCode.ERROR || status === RobotStatusCode.OFFLINE;
  useEffect(() => {
    if (robot === null || !detail || detail.code !== code) return;
    selection.getState().setRoute(robot, stopped ? EMPTY_ARRAY : detail.route);
  }, [robot, code, detail, stopped]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') selection.getState().setFollow(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!follow || code === null) return null;
  return (
    <div
      className="absolute top-14 right-3 z-10 flex items-center gap-2 rounded-full border border-accent/60 bg-surface/95 py-1 pr-1 pl-3 text-xs shadow-sm backdrop-blur"
      role="status"
    >
      <span className="size-1.5 rounded-full bg-accent" aria-hidden />
      <span className="font-semibold text-ink tabular-nums">{code}</span>
      <span className="text-muted">따라가는 중</span>
      <button
        type="button"
        className="rounded-full border border-line px-2 py-0.5 text-ink hover:bg-line/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        onClick={() => selection.getState().setFollow(false)}
      >
        해제 (Esc)
      </button>
    </div>
  );
}

/** 처음 열 때 주소의 ?robot=을 고르고, 그 뒤로는 선택이 바뀔 때 주소를 맞춥니다 (새로고침 · 공유 시 그대로) */
function useUrlSelection(code: string | null): void {
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get(ROBOT_PARAM);
    if (param === null) return;
    const robot = parseRobotCode(param, MAX_CODE);
    if (robot !== null && selection.getState().robot === null) selection.getState().select(robot);
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if ((url.searchParams.get(ROBOT_PARAM) ?? null) === code) return;
    if (code === null) url.searchParams.delete(ROBOT_PARAM);
    else url.searchParams.set(ROBOT_PARAM, code);
    window.history.replaceState(window.history.state, '', url);
  }, [code]);
}
