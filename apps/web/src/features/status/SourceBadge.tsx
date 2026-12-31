import { useSyncExternalStore } from 'react';
import { fleetStats, type FleetStats } from '@/render/fleetStats';

const BADGE: Record<FleetStats['source'], { label: string; title: string; className: string }> = {
  live: {
    label: '라이브',
    title: '서버 시뮬레이터에서 100ms마다 받는 실시간 데이터입니다.',
    className: 'bg-accent/15 text-accent',
  },
  preview: {
    label: '미리보기 데이터',
    title:
      '서버 없이 브라우저에서 만든 목 데이터입니다. 실제 시뮬레이터 녹화 재생으로 바뀔 예정입니다.',
    className: 'bg-notice/15 text-notice',
  },
  demo: {
    label: '녹화 재생',
    title: '서버 시뮬레이터를 녹화한 데이터를 재생하고 있습니다.',
    className: 'bg-notice/15 text-notice',
  },
};

const n = (value: number) => value.toLocaleString('ko-KR');

/** 헤더의 데이터 원천 배지 (라이브 · 미리보기 · 녹화 재생). 첫 스냅샷을 그리기 전에는 보이지 않습니다. */
export function SourceBadge() {
  const s = useSyncExternalStore(fleetStats.subscribe, fleetStats.getSnapshot);
  if (s.total === 0) return null;
  const badge = BADGE[s.source];
  return (
    <span
      className={`rounded px-2 py-0.5 text-xs font-medium ${badge.className}`}
      title={badge.title}
    >
      {badge.label}
    </span>
  );
}

/** 헤더의 규모 표시: 보유 대수 · 동시 운행 상한 (원천이 알려 준 값) */
export function FleetScale() {
  const s = useSyncExternalStore(fleetStats.subscribe, fleetStats.getSnapshot);
  if (s.total === 0) return null;
  return (
    <span className="text-xs text-muted">
      로봇 {n(s.total)}대 ·{' '}
      {s.stressMode ? '전부 이동 (부하 측정)' : `동시 운행 ${n(s.maxActive)}대`}
    </span>
  );
}
