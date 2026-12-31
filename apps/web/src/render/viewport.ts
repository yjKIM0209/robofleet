/**
 * 맵 카메라 계산 (화면설계서 M01-3 · M01-4: 휠 줌, 드래그 이동, 맞춤). 순수 함수라 브라우저 없이 테스트합니다.
 * 화면 좌표(px) = 월드 좌표(m) × scale + (x, y).
 */
export type View = { scale: number; x: number; y: number };
export type Size = { width: number; height: number };
export type ScaleLimits = { min: number; max: number };

/** 가장 크게 확대했을 때 1m당 px (로봇 0.6m ≈ 48px) */
export const MAX_SCALE = 80;
/** 맞춤 배율의 몇 배까지 축소할 수 있는지 */
const MIN_FIT_RATIO = 0.5;
/** 이동해도 맵이 화면에 최소 이만큼(px)은 남게 합니다 (맵을 잃어버리지 않게) */
export const KEEP_VISIBLE_PX = 80;

/** 맵 전체가 여백을 두고 가운데 오는 배율 · 위치 */
export function fitView(screen: Size, world: Size, marginM: number): View {
  const scale = Math.min(
    screen.width / (world.width + marginM * 2),
    screen.height / (world.height + marginM * 2),
  );
  return {
    scale,
    x: (screen.width - world.width * scale) / 2,
    y: (screen.height - world.height * scale) / 2,
  };
}

export function scaleLimits(screen: Size, world: Size, marginM: number): ScaleLimits {
  const fit = fitView(screen, world, marginM).scale;
  return { min: fit * MIN_FIT_RATIO, max: Math.max(MAX_SCALE, fit) };
}

/** (sx, sy) 화면 점 아래의 월드 점이 그대로 있도록 factor배 확대 · 축소 (배율은 limits 안으로) */
export function zoomAt(
  view: View,
  factor: number,
  sx: number,
  sy: number,
  limits: ScaleLimits,
): View {
  const scale = Math.min(limits.max, Math.max(limits.min, view.scale * factor));
  const k = scale / view.scale;
  return { scale, x: sx - (sx - view.x) * k, y: sy - (sy - view.y) * k };
}

export function panBy(view: View, dx: number, dy: number): View {
  return { scale: view.scale, x: view.x + dx, y: view.y + dy };
}

/** 맵이 가로 · 세로로 최소 KEEP_VISIBLE_PX만큼 화면에 걸치게 위치를 제한합니다. */
export function clampView(view: View, screen: Size, world: Size): View {
  const keepX = Math.min(KEEP_VISIBLE_PX, screen.width / 2);
  const keepY = Math.min(KEEP_VISIBLE_PX, screen.height / 2);
  const w = world.width * view.scale;
  const h = world.height * view.scale;
  return {
    scale: view.scale,
    x: Math.min(screen.width - keepX, Math.max(keepX - w, view.x)),
    y: Math.min(screen.height - keepY, Math.max(keepY - h, view.y)),
  };
}

/** 위치 보기(화면설계서 M01-6 · M03)로 옮길 때 최소 배율 (1m당 px, 로봇 0.6m ≈ 19px) */
export const FOCUS_SCALE = 32;

/** 월드 점 (x, y)가 화면 가운데 오게. 지금보다 작게 보고 있었으면 FOCUS_SCALE까지 확대합니다 (배율은 limits 안으로). */
export function focusView(
  view: View,
  screen: Size,
  x: number,
  y: number,
  limits: ScaleLimits,
): View {
  const scale = Math.min(limits.max, Math.max(limits.min, view.scale, FOCUS_SCALE));
  return { scale, x: screen.width / 2 - x * scale, y: screen.height / 2 - y * scale };
}

/** 화면 점 → 월드 점 (m) */
export function toWorld(view: View, sx: number, sy: number): { x: number; y: number } {
  return { x: (sx - view.x) / view.scale, y: (sy - view.y) / view.scale };
}
