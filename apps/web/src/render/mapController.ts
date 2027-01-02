/**
 * 화면(React)이 PixiJS 카메라를 움직이는 창구입니다 (화면설계서 M01-4 맵 도구).
 * 맵 캔버스가 붙을 때 실제 카메라를 등록하고, 떨어질 때 지웁니다. 등록 전에는 아무 일도 하지 않습니다.
 * 로봇으로 옮겨 가기(위치 보기 · 따라가기)는 카메라를 직접 부르지 않고 `selection`으로 로봇을 고르면 렌더 티커가 합니다.
 */
export type MapController = {
  zoomIn(): void;
  zoomOut(): void;
  /** 맵 전체를 화면에 맞춤 (따라가기를 끔) */
  fit(): void;
};

let current: MapController | null = null;

export function setMapController(controller: MapController | null): void {
  current = controller;
}

export const mapController: MapController = {
  zoomIn: () => current?.zoomIn(),
  zoomOut: () => current?.zoomOut(),
  fit: () => current?.fit(),
};
