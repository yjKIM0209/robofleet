import { Container, Graphics } from 'pixi.js';
import type { WarehouseMapV1 } from '@/protocol/map';
import type { FleetSample } from './fleetBuffer';
import { isOnRack } from './robotLayer';
import type { SelectionState } from './selection';

/**
 * 선택 표시 · 경로선 (화면설계서 M02-9).
 * - 선택 링: 로봇 둘레 청록 고리 + 어두운 테두리 (어느 상태색 위에서도 보이게). 한 번 그려 두고 위치만 옮깁니다.
 * - 경로선: 로봇 → 지날 칸들 → 목적지. 선반 밑 구간(칸 하나라도 선반)은 짧은 점선, 통로는 긴 점선, 끝에 목적지 고리.
 *   지난 칸은 잘라 내고(`trimRoute`), 칸 사이 선은 경로가 바뀌거나 칸을 지날 때만, 로봇 → 다음 칸 한 구간만 매 프레임 다시 그립니다.
 */
export const SELECTION_COLOR = 0x2dd4bf;
const OUTLINE_COLOR = 0x0b1018;
const RING_RADIUS_M = 0.55;
const LINE_WIDTH_M = 0.08;
/** 통로: 긴 점선 (m) */
export const AISLE_DASH = { on: 0.5, off: 0.25 } as const;
/** 선반 밑: 짧은 점선 (m) */
export const UNDER_RACK_DASH = { on: 0.15, off: 0.15 } as const;

type Point = { x: number; y: number };
type Dash = { on: number; off: number };

/** 지난 칸을 찾을 때 볼 앞쪽 칸 수 (경로를 1초마다 받는 사이 1.5m/s로 지날 수 있는 칸보다 넉넉히) */
const TRIM_WINDOW = 4;
/** 칸을 이만큼(m) 넘어서야 지난 것으로 봄 (위치 흔들림에 꺾이는 칸을 미리 자르지 않게) */
const PASSED_M = 0.05;

/**
 * 로봇이 이미 지난 칸을 건너뛴 시작 위치. 앞쪽 몇 칸 중 로봇에 가장 가까운 칸을 찾고, 로봇이 그 칸을 지나 다음 칸 쪽으로 가 있으면 다음 칸부터.
 * 경로는 1초마다 새로 받으므로 그 사이 지난 칸 때문에 선이 뒤로 꺾이지 않게 합니다. 시작 위치는 뒤로 가지 않습니다.
 */
export function trimRoute(points: readonly Point[], x: number, y: number, from = 0): number {
  const start = Math.max(0, from);
  if (start >= points.length) return start;
  let nearest = start;
  let best = Number.POSITIVE_INFINITY;
  for (let i = start; i < Math.min(points.length, start + TRIM_WINDOW); i++) {
    const d = Math.hypot(points[i].x - x, points[i].y - y);
    if (d < best) {
      best = d;
      nearest = i;
    }
  }
  if (nearest + 1 >= points.length) return nearest;
  const a = points[nearest];
  const b = points[nearest + 1];
  const span = Math.hypot(b.x - a.x, b.y - a.y);
  if (span === 0) return nearest + 1;
  const along = ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / span;
  return along > PASSED_M ? nearest + 1 : nearest;
}

/**
 * 선분 (x0, y0) → (x1, y1)을 점선으로 그릴 조각들. `phase`는 앞 선분에서 이어지는 점선 위치(m)이고, 다음 선분에 넘길 위치를 돌려줍니다.
 * 조각은 out에 [x0, y0, x1, y1] 순서로 붙입니다.
 */
export function dashSegment(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  dash: Dash,
  phase: number,
  out: number[],
): number {
  const length = Math.hypot(x1 - x0, y1 - y0);
  if (length === 0) return phase;
  const period = dash.on + dash.off;
  const ux = (x1 - x0) / length;
  const uy = (y1 - y0) / length;
  const offset = ((phase % period) + period) % period;
  // k번째 점선은 선분 위 [k·period − offset, … + on] (선분 밖은 잘라 냄). 위치를 누적하지 않아 부동소수 오차로 멈추지 않습니다
  for (let from = -offset; from < length; from += period) {
    const a = Math.max(0, from);
    const b = Math.min(length, from + dash.on);
    if (b - a > 1e-6) out.push(x0 + ux * a, y0 + uy * a, x0 + ux * b, y0 + uy * b);
  }
  return (offset + length) % period;
}

export class SelectionLayer {
  private readonly root = new Container();
  private readonly ring = new Graphics();
  private readonly rest = new Graphics();
  private readonly head = new Graphics();
  private readonly goal = new Graphics();
  private readonly pieces: number[] = [];
  /** 그려 둔 경로 (selection.route 객체가 바뀌면 다시 만듦) */
  private route: SelectionState['route'] = null;
  private points: Point[] = [];
  private underRack: boolean[] = [];
  private start = -1;

  constructor(
    private readonly map: WarehouseMapV1,
    parent: Container,
  ) {
    this.ring
      .circle(0, 0, RING_RADIUS_M)
      .stroke({ width: LINE_WIDTH_M * 2.2, color: OUTLINE_COLOR, alpha: 0.85 })
      .circle(0, 0, RING_RADIUS_M)
      .stroke({ width: LINE_WIDTH_M * 1.2, color: SELECTION_COLOR });
    this.goal
      .circle(0, 0, 0.32)
      .stroke({ width: LINE_WIDTH_M * 2, color: OUTLINE_COLOR, alpha: 0.7 })
      .circle(0, 0, 0.32)
      .stroke({ width: LINE_WIDTH_M, color: SELECTION_COLOR });
    this.root.addChild(this.rest, this.head, this.goal, this.ring);
    this.root.visible = false;
    parent.addChild(this.root);
  }

  update(s: FleetSample, state: Pick<SelectionState, 'robot' | 'route'>): void {
    const robot = state.robot;
    if (robot === null || robot >= s.count) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    const x = s.x[robot];
    const y = s.y[robot];
    this.ring.position.set(x, y);

    const route = state.route?.robot === robot ? state.route : null;
    if (route !== this.route) this.setRoute(route);
    if (this.points.length === 0) {
      this.head.clear();
      return;
    }
    const start = trimRoute(this.points, x, y, this.start);
    if (start !== this.start) {
      this.start = start;
      this.drawRest();
    }
    this.head.clear();
    const first = this.points[start];
    this.pieces.length = 0;
    const headRack = this.underRack[start] || isOnRack(this.map, x, y);
    dashSegment(x, y, first.x, first.y, headRack ? UNDER_RACK_DASH : AISLE_DASH, 0, this.pieces);
    this.strokePieces(this.head);
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }

  private setRoute(route: SelectionState['route']): void {
    this.route = route;
    this.start = -1;
    const nodes = route?.nodes ?? [];
    this.points = [];
    this.underRack = [];
    let prevRack = false;
    for (const id of nodes) {
      const node = this.map.nodes[id];
      if (!node) continue;
      const rack = node.type === 'RACK';
      this.points.push({ x: node.x, y: node.y });
      // i번째 점으로 들어가는 구간이 선반 밑인지 (둘 중 한 칸이라도 선반)
      this.underRack.push(rack || prevRack);
      prevRack = rack;
    }
    this.rest.clear();
    this.goal.visible = this.points.length > 0;
    if (this.points.length > 0) {
      const last = this.points[this.points.length - 1];
      this.goal.position.set(last.x, last.y);
    }
  }

  private drawRest(): void {
    this.rest.clear();
    this.pieces.length = 0;
    let phase = 0;
    for (let i = this.start + 1; i < this.points.length; i++) {
      const a = this.points[i - 1];
      const b = this.points[i];
      phase = dashSegment(
        a.x,
        a.y,
        b.x,
        b.y,
        this.underRack[i] ? UNDER_RACK_DASH : AISLE_DASH,
        phase,
        this.pieces,
      );
    }
    this.strokePieces(this.rest);
  }

  private strokePieces(g: Graphics): void {
    const p = this.pieces;
    if (p.length === 0) return;
    for (let k = 0; k < p.length; k += 4) g.moveTo(p[k], p[k + 1]).lineTo(p[k + 2], p[k + 3]);
    g.stroke({ width: LINE_WIDTH_M, color: SELECTION_COLOR, cap: 'round' });
  }
}
