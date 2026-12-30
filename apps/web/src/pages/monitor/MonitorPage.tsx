import { MapTools } from '@/features/map';
import { StatusBar } from '@/features/status';
import { isDebugView } from '@/lib/debug';
import { FleetCanvas } from '@/render/FleetCanvas';

const showStatusBar = isDebugView();

/** 관제 메인 (화면설계서 M01, 경로 /). 조립만 합니다 — 맵 캔버스, 맵 도구, 개발 모드 상태줄. */
export function MonitorPage() {
  return (
    <>
      <main className="relative min-h-0 flex-1">
        <FleetCanvas />
        <MapTools />
      </main>
      {showStatusBar && <StatusBar />}
    </>
  );
}
