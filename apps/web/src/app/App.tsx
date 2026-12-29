import { FleetCanvas } from '../render/FleetCanvas';

export function App() {
  const apiBase = import.meta.env.VITE_API_BASE ?? '미설정';

  return (
    <div className="flex h-screen flex-col bg-slate-950 text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-800 px-4 py-2">
        <h1 className="text-sm font-semibold tracking-wide">RoboFleet 2D</h1>
        <span className="text-xs text-slate-400">0단계 뼈대 · API {apiBase}</span>
      </header>
      <main className="relative flex-1">
        <FleetCanvas />
      </main>
    </div>
  );
}
