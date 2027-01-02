import { useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { AlarmConsole, AlarmCountBadge } from '@/features/alarms';
import { RobotDetailPanel, robotCodeOf } from '@/features/robots';
import { selection } from '@/render/selection';

const TAB =
  'flex flex-1 items-center justify-center gap-2 border-b-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';

type Tab = 'alarms' | 'robot';

/**
 * 관제 화면 오른쪽 패널 420px (화면설계서 M01-1 확정: 탭 — 알람 콘솔 · 로봇 상세). 조립만 합니다.
 * 로봇을 고르면(맵 클릭 · 코드 검색 · 위치 보기 · 주소) 로봇 상세 탭으로, 선택을 풀면 알람 콘솔로 돌아갑니다 (D-9).
 */
export function SidePanel() {
  const robot = useStore(selection, (s) => s.robot);
  const seq = useStore(selection, (s) => s.seq);
  const [tab, setTab] = useState<Tab>(robot === null ? 'alarms' : 'robot');
  // 고를 때마다(seq) 탭을 맞춥니다 — 렌더링 중 이전 값과 비교해 바꾸는 방식 (effect 없이, docs/guide/web-react.md 4장)
  const [seenSeq, setSeenSeq] = useState(seq);
  if (seq !== seenSeq) {
    setSeenSeq(seq);
    setTab(robot === null ? 'alarms' : 'robot');
  }

  return (
    <aside
      className="hidden w-[420px] shrink-0 flex-col border-l border-line bg-surface md:flex"
      aria-label="오른쪽 패널"
    >
      <div role="tablist" className="flex h-11 shrink-0 border-b border-line">
        <TabButton id="alarms" current={tab} onSelect={setTab}>
          알람 콘솔 <AlarmCountBadge />
        </TabButton>
        <TabButton id="robot" current={tab} onSelect={setTab}>
          로봇 상세
          {robot !== null && <span className="tabular-nums"> · {robotCodeOf(robot).slice(4)}</span>}
        </TabButton>
      </div>
      <div
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className="min-h-0 flex-1"
      >
        {tab === 'alarms' ? <AlarmConsole /> : <RobotDetailPanel />}
      </div>
    </aside>
  );
}

function TabButton({
  id,
  current,
  onSelect,
  children,
}: {
  id: Tab;
  current: Tab;
  onSelect(tab: Tab): void;
  children: ReactNode;
}) {
  const selected = id === current;
  return (
    <button
      type="button"
      role="tab"
      id={`tab-${id}`}
      aria-selected={selected}
      aria-controls={`panel-${id}`}
      onClick={() => onSelect(id)}
      className={`${TAB} ${selected ? 'border-accent font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}
    >
      {children}
    </button>
  );
}
