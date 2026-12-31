import { FleetScale, SourceBadge, StressBanner } from '@/features/status';
import { MonitorPage } from '@/pages/monitor/MonitorPage';

export function App() {
  return (
    <div className="flex h-screen flex-col bg-page text-ink">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-4">
        <div className="flex items-center gap-3">
          <h1 className="text-sm font-semibold tracking-wide">RoboFleet 2D</h1>
          <SourceBadge />
        </div>
        <FleetScale />
      </header>
      <StressBanner />
      <MonitorPage />
    </div>
  );
}
