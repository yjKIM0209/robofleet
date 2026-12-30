import { mapController } from '@/render/mapController';

const BUTTON =
  'flex h-8 min-w-8 items-center justify-center px-2 text-sm text-ink hover:bg-line/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';

/**
 * 맵 도구 (화면설계서 M01-4): 줌 + / − / 맞춤. 휠 줌 · 드래그 이동은 캔버스에서 직접 합니다.
 * 레이어 토글 · 로봇 코드 검색은 같은 자리에 이어서 붙입니다.
 */
export function MapTools() {
  return (
    <div className="absolute top-3 right-3 flex overflow-hidden rounded-md border border-line bg-surface/90 shadow-sm">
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
        title="맵 전체를 화면에 맞춤"
      >
        맞춤
      </button>
    </div>
  );
}
