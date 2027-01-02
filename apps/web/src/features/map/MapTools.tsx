import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { parseRobotCode } from '@/features/robots';
import { fleetStats } from '@/render/fleetStats';
import { mapController } from '@/render/mapController';
import { selection } from '@/render/selection';

const BUTTON =
  'flex h-8 min-w-8 items-center justify-center px-2 text-sm text-ink hover:bg-line/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';

/**
 * 맵 도구 (화면설계서 M01-4): 로봇 코드 검색 · 줌 + / − / 맞춤. 휠 줌 · 드래그 이동은 캔버스에서 직접 합니다.
 * 검색은 "123" · "0123" · "AMR-0123" 모두 받고, 찾으면 그 로봇을 고릅니다 (상세 탭 + 따라가기, D-9). 레이어 토글은 같은 자리에 이어서 붙입니다.
 */
export function MapTools() {
  return (
    <div className="absolute top-3 right-3 flex items-start gap-2">
      <RobotSearch />
      <div className="flex overflow-hidden rounded-md border border-line bg-surface/90 shadow-sm">
        <button
          type="button"
          className={BUTTON}
          onClick={mapController.zoomIn}
          aria-label="확대"
          title="확대"
        >
          +
        </button>
        <button
          type="button"
          className={`${BUTTON} border-l border-line`}
          onClick={mapController.zoomOut}
          aria-label="축소"
          title="축소"
        >
          −
        </button>
        <button
          type="button"
          className={`${BUTTON} border-l border-line`}
          onClick={mapController.fit}
          title="맵 전체를 화면에 맞춤 (따라가기 끔)"
        >
          맞춤
        </button>
      </div>
    </div>
  );
}

const readTotal = () => fleetStats.getSnapshot().total;

function RobotSearch() {
  const total = useSyncExternalStore(fleetStats.subscribe, readTotal);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim() === '') return;
    const robot = parseRobotCode(text, total);
    if (robot === null) {
      setError(
        total > 0
          ? `AMR-0001 ~ AMR-${String(total).padStart(4, '0')} 중에서 찾으세요`
          : '로봇을 받는 중입니다',
      );
      return;
    }
    setError(null);
    setText('');
    selection.getState().select(robot);
  };

  return (
    <form role="search" onSubmit={submit} className="relative">
      <input
        type="search"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (error) setError(null);
        }}
        placeholder="로봇 코드 검색 (예: 0123)"
        aria-label="로봇 코드 검색"
        aria-invalid={error !== null || undefined}
        aria-describedby={error ? 'robot-search-error' : undefined}
        className="h-8 w-52 rounded-md border border-line bg-surface/90 px-2.5 text-sm text-ink shadow-sm placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      />
      {error && (
        <p
          id="robot-search-error"
          role="alert"
          className="absolute top-9 right-0 w-max rounded border border-danger/60 bg-surface px-2 py-1 text-xs text-danger shadow"
        >
          {error}
        </p>
      )}
    </form>
  );
}
