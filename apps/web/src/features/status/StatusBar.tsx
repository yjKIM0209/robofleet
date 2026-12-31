import { useSyncExternalStore } from 'react';
import { fleetStats, type FleetStats } from '@/render/fleetStats';

const SOURCE_LABEL: Record<FleetStats['source'], string> = {
  preview: '미리보기 데이터',
  live: '라이브',
  demo: '녹화 재생',
};

const n = (value: number) => value.toLocaleString('ko-KR');

/**
 * 하단 상태줄 (화면설계서 M01-7, 개발 모드). 값은 렌더 티커가 250ms마다 내보내는 요약만 구독합니다 —
 * 텔레메트리 자체는 React를 거치지 않습니다 (설계서 8-1). 배포 화면에서는 ?debug=1일 때만 보입니다.
 */
export function StatusBar() {
  const s = useSyncExternalStore(fleetStats.subscribe, fleetStats.getSnapshot);
  const items: [string, string, boolean?][] = [
    ['원천', SOURCE_LABEL[s.source]],
    ['FPS', n(s.fps)],
    ['지연', `${n(s.staleMs)}ms`],
    ['수신', `${n(Math.round(s.bytesPerSec / 1024))}KB/s`],
    ['보유', n(s.total)],
    // "이동"은 움직이는 로봇 전부(충전 · 정리 이동 포함)라 미션 로봇만 세는 운행 상한을 잠깐 넘을 수 있습니다 — 분수(101 / 100)로 쓰지 않습니다.
    // 부하 측정 모드는 운행 상한 · 규칙 검사를 끈 모델이라 상한 "없음", 위반 대신 "검사 안 함" (설계서 9-2)
    ['이동', `${n(s.active)} · 상한 ${s.stressMode ? '없음' : n(s.maxActive)}`],
    ['대기', n(s.idle)],
    ['주차', n(s.parked)],
    ['충전', n(s.charging)],
    ['장애', n(s.error)],
    ['통신 끊김', n(s.offline)],
    s.stressMode ? ['규칙 위반', '검사 안 함'] : ['규칙 위반', n(s.violations), s.violations > 0],
  ];
  return (
    <footer
      className="flex h-7 shrink-0 items-center gap-4 overflow-x-auto border-t border-line bg-surface px-4 text-xs text-muted"
      aria-label="상태줄"
    >
      {items.map(([label, value, alert]) => (
        <span key={label} className="shrink-0 whitespace-nowrap">
          {label}{' '}
          <span
            className={`font-mono tabular-nums ${alert ? 'font-semibold text-danger' : 'text-ink'}`}
          >
            {value}
          </span>
        </span>
      ))}
    </footer>
  );
}
