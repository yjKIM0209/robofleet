import type { Application, Container } from 'pixi.js';
import {
  clampView,
  fitView,
  focusView,
  panBy,
  scaleLimits,
  toWorld,
  zoomAt,
  type Size,
  type View,
} from './viewport';

/** 맵 둘레 여백(m) */
export const FIT_MARGIN_M = 1;
const WHEEL_PIXEL_SPEED = 0.0015;
const WHEEL_LINE_SPEED = 0.05;
const BUTTON_ZOOM = 1.25;
/** 이만큼(px) 넘게 움직여야 드래그. 그보다 적으면 클릭(로봇 선택)으로 봅니다 */
export const DRAG_THRESHOLD_PX = 5;

export type CameraEvents = {
  /** 맵을 클릭함 (드래그 아님). 월드 좌표(m)와 지금 배율(1m당 px) */
  onTap?(x: number, y: number, scale: number): void;
  /** 사용자가 맵을 끌어 옮기기 시작함 (따라가기 끄기) */
  onPan?(): void;
};

/**
 * 맵 카메라: 휠 줌(커서 기준) · 드래그 이동 · 맞춤 (화면설계서 M01-3 · M01-4), 클릭 · 따라가기 (D-9).
 * 사용자가 줌 · 이동하기 전에는 창 크기가 바뀌면 다시 맞춥니다. "맞춤"을 누르면 다시 그 상태로 돌아갑니다.
 * 5px 안에서 눌렀다 떼면 클릭(onTap), 그보다 움직이면 드래그(onPan 한 번 + 이동)입니다.
 * 이벤트는 캔버스 DOM에 직접 겁니다 (PixiJS 이벤트 시스템을 거치지 않아 1,000개 스프라이트 판정 비용이 없음).
 */
export class MapCamera {
  private view: View = { scale: 1, x: 0, y: 0 };
  private autoFit = true;
  private dragId: number | null = null;
  private dragging = false;
  private downX = 0;
  private downY = 0;
  private lastX = 0;
  private lastY = 0;

  constructor(
    private readonly app: Application,
    private readonly world: Container,
    private readonly mapSize: Size,
    private readonly events: CameraEvents = {},
  ) {}

  /** 지금 배율 (1m당 px) */
  get scale(): number {
    return this.view.scale;
  }

  /** 이벤트를 걸고 해제 함수를 돌려줍니다. */
  attach(): () => void {
    const canvas = this.app.canvas;
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'none';
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    this.app.renderer.on('resize', this.onResize);
    this.fit();
    return () => {
      canvas.removeEventListener('wheel', this.onWheel);
      canvas.removeEventListener('pointerdown', this.onPointerDown);
      canvas.removeEventListener('pointermove', this.onPointerMove);
      canvas.removeEventListener('pointerup', this.onPointerUp);
      canvas.removeEventListener('pointercancel', this.onPointerUp);
      this.app.renderer.off('resize', this.onResize);
    };
  }

  fit(): void {
    this.autoFit = true;
    this.set(fitView(this.screen(), this.mapSize, FIT_MARGIN_M));
  }

  /** 월드 점 (m)을 화면 가운데로 (위치 보기). 지금보다 작게 보고 있었으면 확대합니다 */
  focusOn(x: number, y: number): void {
    const s = this.screen();
    this.autoFit = false;
    const limits = scaleLimits(s, this.mapSize, FIT_MARGIN_M);
    this.set(clampView(focusView(this.view, s, x, y, limits), s, this.mapSize));
  }

  /** 월드 점 (m)을 화면 가운데로, 배율은 그대로 (따라가기: 매 프레임) */
  centerOn(x: number, y: number): void {
    const s = this.screen();
    const v = this.view;
    const next = { scale: v.scale, x: s.width / 2 - x * v.scale, y: s.height / 2 - y * v.scale };
    this.autoFit = false;
    this.set(clampView(next, s, this.mapSize));
  }

  /** 화면 가운데를 기준으로 확대(factor > 1) · 축소 */
  zoomBy(factor: number): void {
    const s = this.screen();
    this.zoom(factor, s.width / 2, s.height / 2);
  }

  zoomIn(): void {
    this.zoomBy(BUTTON_ZOOM);
  }

  zoomOut(): void {
    this.zoomBy(1 / BUTTON_ZOOM);
  }

  private zoom(factor: number, sx: number, sy: number): void {
    const s = this.screen();
    this.autoFit = false;
    const next = zoomAt(this.view, factor, sx, sy, scaleLimits(s, this.mapSize, FIT_MARGIN_M));
    this.set(clampView(next, s, this.mapSize));
  }

  private screen(): Size {
    return { width: this.app.screen.width, height: this.app.screen.height };
  }

  private set(view: View): void {
    if (view.scale === this.view.scale && view.x === this.view.x && view.y === this.view.y) return;
    this.view = view;
    this.world.scale.set(view.scale);
    this.world.position.set(view.x, view.y);
  }

  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const speed = e.deltaMode === 1 ? WHEEL_LINE_SPEED : WHEEL_PIXEL_SPEED;
    this.zoom(Math.exp(-e.deltaY * speed), e.offsetX, e.offsetY);
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || this.dragId !== null) return;
    this.dragId = e.pointerId;
    this.dragging = false;
    this.downX = this.lastX = e.clientX;
    this.downY = this.lastY = e.clientY;
    this.app.canvas.setPointerCapture(e.pointerId);
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (e.pointerId !== this.dragId) return;
    if (!this.dragging) {
      if (Math.hypot(e.clientX - this.downX, e.clientY - this.downY) <= DRAG_THRESHOLD_PX) return;
      this.dragging = true;
      this.app.canvas.style.cursor = 'grabbing';
      this.events.onPan?.();
    }
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    if (dx === 0 && dy === 0) return;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.autoFit = false;
    this.set(clampView(panBy(this.view, dx, dy), this.screen(), this.mapSize));
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (e.pointerId !== this.dragId) return;
    this.dragId = null;
    if (this.app.canvas.hasPointerCapture(e.pointerId))
      this.app.canvas.releasePointerCapture(e.pointerId);
    this.app.canvas.style.cursor = 'grab';
    if (!this.dragging && e.type === 'pointerup') {
      const rect = this.app.canvas.getBoundingClientRect();
      const p = toWorld(this.view, e.clientX - rect.left, e.clientY - rect.top);
      this.events.onTap?.(p.x, p.y, this.view.scale);
    }
    this.dragging = false;
  };

  private readonly onResize = () => {
    if (this.autoFit) this.fit();
    else this.set(clampView(this.view, this.screen(), this.mapSize));
  };
}
