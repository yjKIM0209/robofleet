import type { Application, Container } from 'pixi.js';
import {
  clampView,
  fitView,
  focusView,
  panBy,
  scaleLimits,
  zoomAt,
  type Size,
  type View,
} from './viewport';

/** 맵 둘레 여백(m) */
export const FIT_MARGIN_M = 1;
const WHEEL_PIXEL_SPEED = 0.0015;
const WHEEL_LINE_SPEED = 0.05;
const BUTTON_ZOOM = 1.25;

/**
 * 맵 카메라: 휠 줌(커서 기준) · 드래그 이동 · 맞춤 (화면설계서 M01-3 · M01-4).
 * 사용자가 줌 · 이동하기 전에는 창 크기가 바뀌면 다시 맞춥니다. "맞춤"을 누르면 다시 그 상태로 돌아갑니다.
 * 이벤트는 캔버스 DOM에 직접 겁니다 (PixiJS 이벤트 시스템을 거치지 않아 1,000개 스프라이트 판정 비용이 없음).
 */
export class MapCamera {
  private view: View = { scale: 1, x: 0, y: 0 };
  private autoFit = true;
  private dragId: number | null = null;
  private lastX = 0;
  private lastY = 0;

  constructor(
    private readonly app: Application,
    private readonly world: Container,
    private readonly mapSize: Size,
  ) {}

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
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.app.canvas.setPointerCapture(e.pointerId);
    this.app.canvas.style.cursor = 'grabbing';
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (e.pointerId !== this.dragId) return;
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
  };

  private readonly onResize = () => {
    if (this.autoFit) this.fit();
    else this.set(clampView(this.view, this.screen(), this.mapSize));
  };
}
