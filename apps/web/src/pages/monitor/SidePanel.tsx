import { AlarmConsole, AlarmCountBadge } from '@/features/alarms';

const TAB =
  'flex flex-1 items-center justify-center gap-2 border-b-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';

/**
 * 관제 화면 오른쪽 패널 420px (화면설계서 M01-1 확정: 탭 — 알람 콘솔 · 로봇 상세). 조립만 합니다.
 * 로봇 상세 탭은 맵에서 로봇을 고르는 기능(M02)과 함께 열립니다.
 */
export function SidePanel() {
  return (
    <aside
      className="hidden w-[420px] shrink-0 flex-col border-l border-line bg-surface md:flex"
      aria-label="오른쪽 패널"
    >
      <div role="tablist" className="flex h-11 shrink-0 border-b border-line">
        <button
          type="button"
          role="tab"
          id="tab-alarms"
          aria-selected="true"
          aria-controls="panel-alarms"
          className={`${TAB} border-accent font-semibold text-ink`}
        >
          알람 콘솔 <AlarmCountBadge />
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="false"
          disabled
          title="맵에서 로봇을 고르는 기능과 함께 열립니다"
          className={`${TAB} cursor-not-allowed border-transparent text-muted/60`}
        >
          로봇 상세
        </button>
      </div>
      <div
        role="tabpanel"
        id="panel-alarms"
        aria-labelledby="tab-alarms"
        className="min-h-0 flex-1"
      >
        <AlarmConsole />
      </div>
    </aside>
  );
}
