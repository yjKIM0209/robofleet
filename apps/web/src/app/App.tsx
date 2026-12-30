import { FleetCanvas } from '@/render/FleetCanvas';

export function App() {
  return (
    <div className="flex h-screen flex-col bg-page text-ink">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-4">
        <div className="flex items-center gap-3">
          <h1 className="text-sm font-semibold tracking-wide">RoboFleet 2D</h1>
          <span
            className="rounded bg-notice/15 px-2 py-0.5 text-xs font-medium text-notice"
            title="서버 없이 브라우저에서 만든 목 데이터입니다. 실제 시뮬레이터 녹화 재생으로 바뀔 예정입니다."
          >
            미리보기 데이터
          </span>
        </div>
        <span className="text-xs text-muted">로봇 1,000대 · 동시 운행 100대</span>
      </header>
      <main className="relative min-h-0 flex-1">
        <FleetCanvas />
      </main>
    </div>
  );
}
