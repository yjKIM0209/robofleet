import type { FleetSample } from './fleetBuffer';

/**
 * 맵 클릭 판정: (x, y)(m)에서 maxDistM 안에 있는 가장 가까운 로봇 번호, 없으면 null.
 * 클릭은 가끔 일어나 1,000대를 한 번 훑어도 0.1ms가 안 걸립니다. 마우스를 올릴 때마다 판정하게 되면(호버) 공간 해시로 바꿉니다
 * (docs/guide/web-realtime.md 5장).
 */
export function pickRobot(s: FleetSample, x: number, y: number, maxDistM: number): number | null {
  let best: number | null = null;
  let bestD2 = maxDistM * maxDistM;
  for (let i = 0; i < s.count; i++) {
    const dx = s.x[i] - x;
    const dy = s.y[i] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  return best;
}
