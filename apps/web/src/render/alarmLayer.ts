import { Container, Graphics, Rectangle, Sprite, Texture, type Renderer } from 'pixi.js';
import type { AlarmOverlayData } from './alarmOverlay';
import type { FleetSample } from './fleetBuffer';
import { SEVERITY_COLORS } from './palette';
import { ROBOT_DIAMETER_M } from './robotLayer';

/**
 * 맵 알람 표시 (화면설계서 M01-3 · M03-2): 알람이 걸린 로봇 둘레에 심각도 색 고리, 데드락이면 서로 기다리는 방향 화살표.
 * - 확인 전 CRITICAL 고리는 1초 주기로 깜박이고, 움직임 줄이기 설정이면 깜박이는 대신 굵은 고리로 그립니다.
 * - 고리는 미리 만든 텍스처 2장(보통 · 굵게) + tint로 그리고, 스프라이트는 모자랄 때만 늘려 재사용합니다.
 */
export const ALARM_RING_DIAMETER_M = 1.1;
const R = 64; // 텍스처 안 고리 반지름(px)
const CELL = R * 2 + 8;
const BLINK_PERIOD_MS = 1000;
/** 깜박일 때 가장 옅은 불투명도 */
const BLINK_MIN_ALPHA = 0.2;
/** 화살표: 두 줄을 이만큼(m) 옆으로 벌려 서로 반대 방향이 보이게 */
const LINK_OFFSET_M = 0.14;
const LINK_WIDTH_M = 0.07;
const ARROW_HEAD_M = 0.2;

export type AlarmRingTextures = { atlas: Texture; normal: Texture; bold: Texture };

export function createAlarmRingTextures(renderer: Renderer): AlarmRingTextures {
  const g = new Graphics();
  const normalWidth = R * 0.14;
  const boldWidth = R * 0.3;
  g.circle(CELL / 2, CELL / 2, R - normalWidth / 2).stroke({ width: normalWidth, color: 0xffffff });
  g.circle(CELL + CELL / 2, CELL / 2, R - boldWidth / 2).stroke({
    width: boldWidth,
    color: 0xffffff,
  });
  const atlas = renderer.generateTexture({
    target: g,
    frame: new Rectangle(0, 0, CELL * 2, CELL),
    resolution: 2,
    antialias: true,
  });
  g.destroy();
  const frame = (i: number) =>
    new Texture({ source: atlas.source, frame: new Rectangle(i * CELL, 0, CELL, CELL) });
  return { atlas, normal: frame(0), bold: frame(1) };
}

/** 깜박임 불투명도 (1초 주기, 1 → 옅게 → 1). 순수 함수라 테스트합니다 */
export function blinkAlpha(nowMs: number): number {
  const phase = (nowMs % BLINK_PERIOD_MS) / BLINK_PERIOD_MS;
  return BLINK_MIN_ALPHA + (1 - BLINK_MIN_ALPHA) * (0.5 + 0.5 * Math.cos(phase * Math.PI * 2));
}

export class AlarmLayer {
  private readonly rings: Sprite[] = [];
  private readonly links = new Graphics();
  private linksDrawn = false;
  private readonly scale = ALARM_RING_DIAMETER_M / (R * 2);

  constructor(
    private readonly textures: AlarmRingTextures,
    private readonly container: Container,
    /** 움직임 줄이기 설정 (prefers-reduced-motion) */
    private readonly reducedMotion: () => boolean,
  ) {
    container.addChild(this.links);
  }

  update(sample: FleetSample, overlay: AlarmOverlayData, nowMs: number): void {
    const { marks, links } = overlay;
    while (this.rings.length < marks.length) {
      const ring = new Sprite(this.textures.normal);
      ring.anchor.set(0.5);
      ring.scale.set(this.scale);
      this.container.addChild(ring);
      this.rings.push(ring);
    }
    const reduced = this.reducedMotion();
    const alpha = reduced ? 1 : blinkAlpha(nowMs);
    for (let k = 0; k < this.rings.length; k++) {
      const ring = this.rings[k];
      const mark = marks[k];
      if (!mark || mark.robot >= sample.count) {
        ring.visible = false;
        continue;
      }
      ring.visible = true;
      ring.position.set(sample.x[mark.robot], sample.y[mark.robot]);
      ring.tint = SEVERITY_COLORS[mark.severity];
      ring.texture = mark.blink && reduced ? this.textures.bold : this.textures.normal;
      ring.alpha = mark.blink ? alpha : 1;
    }
    this.drawLinks(sample, overlay.links.length > 0 ? links : null);
  }

  destroy(): void {
    for (const ring of this.rings) ring.destroy();
    this.rings.length = 0;
    this.links.destroy();
  }

  private drawLinks(sample: FleetSample, links: AlarmOverlayData['links'] | null): void {
    if (!links) {
      if (this.linksDrawn) this.links.clear();
      this.linksDrawn = false;
      return;
    }
    const g = this.links;
    g.clear();
    const gap = ROBOT_DIAMETER_M / 2 + 0.08;
    for (const link of links) {
      if (link.from >= sample.count || link.to >= sample.count) continue;
      const ax = sample.x[link.from];
      const ay = sample.y[link.from];
      const dx = sample.x[link.to] - ax;
      const dy = sample.y[link.to] - ay;
      const length = Math.hypot(dx, dy);
      if (length < gap * 2 + ARROW_HEAD_M) continue; // 너무 붙어 있으면 고리만
      const ux = dx / length;
      const uy = dy / length;
      // 진행 방향 오른쪽으로 벌림 → A→B와 B→A가 나란히 보임
      const ox = -uy * LINK_OFFSET_M;
      const oy = ux * LINK_OFFSET_M;
      const sx = ax + ux * gap + ox;
      const sy = ay + uy * gap + oy;
      const ex = ax + ux * (length - gap) + ox;
      const ey = ay + uy * (length - gap) + oy;
      const color = SEVERITY_COLORS[link.severity];
      g.moveTo(sx, sy)
        .lineTo(ex - ux * ARROW_HEAD_M, ey - uy * ARROW_HEAD_M)
        .stroke({ width: LINK_WIDTH_M, color, cap: 'round' });
      const hx = -uy * ARROW_HEAD_M * 0.6;
      const hy = ux * ARROW_HEAD_M * 0.6;
      g.poly([
        ex,
        ey,
        ex - ux * ARROW_HEAD_M + hx,
        ey - uy * ARROW_HEAD_M + hy,
        ex - ux * ARROW_HEAD_M - hx,
        ey - uy * ARROW_HEAD_M - hy,
      ]).fill(color);
    }
    this.linksDrawn = true;
  }
}
