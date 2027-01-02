import { AlarmMapOverlay } from '@/features/alarms';
import { MapTools } from '@/features/map';
import { RobotMapOverlay } from '@/features/robots';
import { StatusBar } from '@/features/status';
import { isDebugView } from '@/lib/debug';
import { FleetCanvas } from '@/render/FleetCanvas';
import { SidePanel } from './SidePanel';

const showStatusBar = isDebugView();

/**
 * 관제 메인 (화면설계서 M01, 경로 /). 조립만 합니다 — 맵 캔버스 · 맵 도구 · 알람 표시(배너 · 고리) · 로봇 선택(따라가는 중 칩 · 경로),
 * 오른쪽 패널(알람 콘솔 · 로봇 상세), 개발 모드 상태줄.
 */
export function MonitorPage() {
  return (
    <>
      <div className="flex min-h-0 flex-1">
        <main className="relative min-h-0 min-w-0 flex-1">
          <FleetCanvas />
          <MapTools />
          <AlarmMapOverlay />
          <RobotMapOverlay />
        </main>
        <SidePanel />
      </div>
      {showStatusBar && <StatusBar />}
    </>
  );
}
