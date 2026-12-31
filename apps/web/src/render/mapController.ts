/**
 * 화면(React)이 PixiJS 카메라를 움직이는 창구입니다 (화면설계서 M01-4 맵 도구, M01-6 · M03 위치 보기).
 * 맵 캔버스가 붙을 때 실제 카메라를 등록하고, 떨어질 때 지웁니다. 등록 전에는 아무 일도 하지 않습니다.
 */
export type MapController = {
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
  /** 로봇(텔레메트리 robotIndex)이 지금 있는 곳을 화면 가운데로. 그 로봇이 아직 그려지지 않았으면 false */
  focusRobot(robot: number): boolean;
};

let current: MapController | null = null;

export function setMapController(controller: MapController | null): void {
  current = controller;
}

export const mapController: MapController = {
  zoomIn: () => current?.zoomIn(),
  zoomOut: () => current?.zoomOut(),
  fit: () => current?.fit(),
  focusRobot: (robot) => current?.focusRobot(robot) ?? false,
};
