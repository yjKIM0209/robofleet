import { Graphics } from 'pixi.js';
import type { WarehouseMapV1 } from '@/protocol/map';
import type { MapPalette } from './palette';

/**
 * 정적 맵 레이어 (설계서 8-3, 화면설계서 M01-3). 월드 좌표 1 = 1m, 노드 x · y는 칸 중심입니다.
 * 바뀌지 않으므로 한 번만 만듭니다 — PixiJS 8 Graphics는 처음 그릴 때 한 번 변환해 두고 매 프레임 다시 계산하지 않습니다.
 *
 * 그리는 순서가 곧 의미입니다: base(바닥 · 선반 바닥 · 통행 방향 · 스테이션) → 선반 아래 로봇 → frames(선반 틀) → 통로 위 로봇.
 * 그래서 선반 틀은 base와 따로 만들어 로봇 레이어 사이에 끼웁니다.
 */
const FRAME_INSET = 0.1;
const LINE = 0.05;
const DASH = 0.18;
const GAP = 0.14;

export function createMapBase(map: WarehouseMapV1, p: MapPalette): Graphics {
  const g = new Graphics();
  g.rect(0, 0, map.width, map.height).fill(p.aisle);

  for (const n of map.nodes)
    if (n.type === 'RACK' && n.parkable) g.rect(n.x - 0.5, n.y - 0.5, 1, 1);
  g.fill(p.rack);
  for (const n of map.nodes)
    if (n.type === 'RACK' && !n.parkable) g.rect(n.x - 0.5, n.y - 0.5, 1, 1);
  g.fill(p.passThrough);

  drawDirectionArrows(g, map);
  g.stroke({
    width: 0.06,
    color: p.direction,
    alpha: p.directionAlpha,
    cap: 'round',
    join: 'round',
  });

  const box = 0.8;
  for (const s of map.stations) {
    const n = map.nodes[s.node];
    g.rect(n.x - box / 2, n.y - box / 2, box, box).fill(
      s.type === 'STATION_PICK' ? p.pick : p.drop,
    );
  }
  for (const c of map.chargers) {
    const n = map.nodes[c.node];
    g.rect(n.x - box / 2, n.y - box / 2, box, box);
  }
  g.stroke({ width: 0.08, color: p.charger });
  return g;
}

export function createRackFrames(map: WarehouseMapV1, p: MapPalette): Graphics {
  const g = new Graphics();
  const size = 1 - FRAME_INSET * 2;
  for (const n of map.nodes) {
    if (n.type === 'RACK' && n.parkable)
      g.rect(n.x - 0.5 + FRAME_INSET, n.y - 0.5 + FRAME_INSET, size, size);
  }
  g.stroke({ width: LINE, color: p.rackLine });

  // 통과 전용 열: 청록 점선 틀 (PixiJS에는 점선이 없어 짧은 선으로 나눠 그림)
  for (const n of map.nodes) {
    if (n.type !== 'RACK' || n.parkable) continue;
    const x0 = n.x - 0.5 + FRAME_INSET;
    const y0 = n.y - 0.5 + FRAME_INSET;
    dashedLine(g, x0, y0, x0 + size, y0);
    dashedLine(g, x0 + size, y0, x0 + size, y0 + size);
    dashedLine(g, x0 + size, y0 + size, x0, y0 + size);
    dashedLine(g, x0, y0 + size, x0, y0);
  }
  g.stroke({ width: LINE, color: p.passThroughLine });
  return g;
}

/** 일방통행 통로에 진행 방향 꺾쇠(>)를 띄엄띄엄 그립니다. 가로는 5칸, 세로는 4칸마다. */
function drawDirectionArrows(g: Graphics, map: WarehouseMapV1): void {
  const s = 0.2;
  for (const e of map.edges) {
    if (!e.oneway || e.kind !== 'AISLE') continue;
    const a = map.nodes[e.from];
    const b = map.nodes[e.to];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const pick =
      dy === 0
        ? Math.floor(Math.min(a.x, b.x)) % 5 === 0
        : Math.floor(Math.min(a.y, b.y)) % 4 === 0;
    if (!pick) continue;
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const px = -dy;
    const py = dx;
    g.moveTo(cx - dx * s + px * s, cy - dy * s + py * s)
      .lineTo(cx + dx * s, cy + dy * s)
      .lineTo(cx - dx * s - px * s, cy - dy * s - py * s);
  }
}

function dashedLine(g: Graphics, x1: number, y1: number, x2: number, y2: number): void {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  for (let d = 0; d < len; d += DASH + GAP) {
    const e = Math.min(d + DASH, len);
    g.moveTo(x1 + ux * d, y1 + uy * d).lineTo(x1 + ux * e, y1 + uy * e);
  }
}
