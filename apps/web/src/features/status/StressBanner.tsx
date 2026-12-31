import { useSyncExternalStore } from 'react';
import { fleetStats } from '@/render/fleetStats';

const n = (value: number) => value.toLocaleString('ko-KR');

/**
 * "부하 측정 중" 띠 (설계서 9-2): 서버가 부하 측정 모드면 헤더 아래에 표시합니다.
 * 이 모드는 렌더링 측정용이라 통행 규칙 · 운행 상한 · 규칙 검사를 끄고 모든 로봇을 움직입니다.
 */
export function StressBanner() {
  const s = useSyncExternalStore(fleetStats.subscribe, fleetStats.getSnapshot);
  if (!s.stressMode || s.total === 0) return null;
  return (
    <div
      role="status"
      className="shrink-0 border-b border-notice/40 bg-notice/15 px-4 py-1 text-xs text-notice"
    >
      <span className="font-semibold">부하 측정 중</span> — 통행 규칙 · 운행 상한을 끄고 로봇{' '}
      {n(s.total)}대를 모두 움직이는 렌더링 측정 모드입니다. 규칙 검사는 하지 않습니다.
    </div>
  );
}
