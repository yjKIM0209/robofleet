import { Container, Graphics, Rectangle, Sprite, Texture, type Renderer } from 'pixi.js';
import type { WarehouseMapV1 } from '@/protocol/map';
import { FLAG_LOADED, RobotStatusCode } from '@/protocol/telemetry';
import type { FleetSample } from './fleetBuffer';
import { statusColor } from './palette';

/**
 * 로봇 레이어 (설계서 8-3, 화면설계서 D-8 · M01-3).
 * - 색 = 상태 8종, 모양 = 짐 여부: 꽉 찬 원 = 짐 있음, 테두리만 = 빈 로봇, 점선 테두리 = 통신 끊김(짐 여부 모름).
 * - 선반 칸 위 로봇은 반투명(50%)으로 선반 틀 아래 레이어에 그립니다. 선반 아래 여부는 맵 칸 종류로 계산합니다 (바이너리 변경 없음).
 * - 텍스처 아틀라스 1장 + tint로 그려 1,000대를 드로 콜 몇 번에 그립니다. 프레임마다 객체를 새로 만들지 않습니다.
 */
export const ROBOT_DIAMETER_M = 0.6;
const R = 32; // 아틀라스 안 원 반지름(px)
const CELL = R * 2 + 4;

/** 아틀라스 안 모양 번호. 선반 아래(반투명) 빈 로봇은 방향선 없이 그려 선반 구역이 어지럽지 않게 합니다 (프로토타입과 같음) */
export const RobotLook = { Filled: 0, Ring: 1, Dashed: 2, RingPlain: 3 } as const;
export type RobotLook = (typeof RobotLook)[keyof typeof RobotLook];

export function robotLook(status: number, flags: number, onRack = false): RobotLook {
  if (status === RobotStatusCode.OFFLINE) return RobotLook.Dashed;
  if (flags & FLAG_LOADED) return RobotLook.Filled;
  return onRack ? RobotLook.RingPlain : RobotLook.Ring;
}

/** 좌표(m)가 선반 칸 위인지 */
export function isOnRack(map: WarehouseMapV1, x: number, y: number): boolean {
  const col = Math.floor(x);
  const row = Math.floor(y);
  if (col < 0 || row < 0 || col >= map.width || row >= map.height) return false;
  return map.nodes[row * map.width + col].type === 'RACK';
}

export type RobotTextures = { atlas: Texture; looks: readonly Texture[] };

/** 흰색 원 네 가지(채움 · 테두리 · 점선 테두리 · 방향선 없는 테두리)를 한 장에 그려 아틀라스로 만듭니다. +x 방향에 진행 방향 표시선. */
export function createRobotTextures(renderer: Renderer): RobotTextures {
  const g = new Graphics();
  const lw = R * 0.34;
  const center = (i: number) => i * CELL + CELL / 2;

  // 0: 짐 있음 — 채운 원 + 어두운 방향선 (tint는 곱셈이라 검은 선은 검게 남음)
  g.circle(center(0), CELL / 2, R).fill(0xffffff);
  g.moveTo(center(0), CELL / 2)
    .lineTo(center(0) + R * 0.95, CELL / 2)
    .stroke({ width: R * 0.22, color: 0x000000, cap: 'round' });
  // 1: 빈 로봇 — 테두리 + 방향선
  g.circle(center(1), CELL / 2, R - lw / 2).stroke({ width: lw, color: 0xffffff });
  g.moveTo(center(1), CELL / 2)
    .lineTo(center(1) + R - lw, CELL / 2)
    .stroke({ width: lw * 0.6, color: 0xffffff, cap: 'round' });
  // 2: 통신 끊김 — 점선 테두리
  const segments = 10;
  for (let k = 0; k < segments; k++) {
    const a0 = (k / segments) * Math.PI * 2;
    const a1 = a0 + (Math.PI * 2) / segments / 2;
    g.moveTo(center(2) + Math.cos(a0) * (R - lw / 2), CELL / 2 + Math.sin(a0) * (R - lw / 2));
    g.arc(center(2), CELL / 2, R - lw / 2, a0, a1);
  }
  g.stroke({ width: lw * 0.8, color: 0xffffff });
  // 3: 선반 아래 빈 로봇 — 방향선 없는 테두리
  g.circle(center(3), CELL / 2, R - lw / 2).stroke({ width: lw, color: 0xffffff });

  const atlas = renderer.generateTexture({
    target: g,
    frame: new Rectangle(0, 0, CELL * 4, CELL),
    resolution: 2,
    antialias: true,
  });
  g.destroy();
  const looks = [0, 1, 2, 3].map(
    (i) => new Texture({ source: atlas.source, frame: new Rectangle(i * CELL, 0, CELL, CELL) }),
  );
  return { atlas, looks };
}

export class RobotLayer {
  private sprites: Sprite[] = [];
  private onRack = new Uint8Array(0);
  private look = new Uint8Array(0);
  private readonly scale = ROBOT_DIAMETER_M / (R * 2);

  constructor(
    private readonly map: WarehouseMapV1,
    private readonly textures: RobotTextures,
    /** 선반 틀보다 아래 (반투명) */
    private readonly under: Container,
    /** 선반 틀보다 위 */
    private readonly over: Container,
  ) {}

  update(s: FleetSample): void {
    if (s.count !== this.sprites.length) this.resize(s.count);
    for (let i = 0; i < s.count; i++) {
      const sprite = this.sprites[i];
      const x = s.x[i];
      const y = s.y[i];
      const rack = isOnRack(this.map, x, y) ? 1 : 0;
      if (rack !== this.onRack[i]) {
        this.onRack[i] = rack;
        (rack ? this.under : this.over).addChild(sprite);
        sprite.alpha = rack ? 0.5 : 1;
      }
      const look = robotLook(s.status[i], s.flags[i], rack === 1);
      if (look !== this.look[i]) {
        this.look[i] = look;
        sprite.texture = this.textures.looks[look];
      }
      sprite.position.set(x, y);
      sprite.rotation = s.heading[i];
      sprite.tint = statusColor(s.status[i]);
    }
  }

  destroy(): void {
    for (const sprite of this.sprites) sprite.destroy();
    this.sprites = [];
  }

  private resize(count: number): void {
    this.destroy();
    this.onRack = new Uint8Array(count);
    this.look = new Uint8Array(count).fill(255);
    for (let i = 0; i < count; i++) {
      const sprite = new Sprite(this.textures.looks[RobotLook.Ring]);
      sprite.anchor.set(0.5);
      sprite.scale.set(this.scale);
      this.over.addChild(sprite);
      this.sprites.push(sprite);
    }
  }
}
