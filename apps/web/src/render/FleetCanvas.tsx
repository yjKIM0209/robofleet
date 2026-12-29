import { Application, Graphics } from 'pixi.js';
import { useEffect, useRef } from 'react';

/** 기본 창고 맵 크기 (설계서 6-1: 약 60m × 40m). */
const WAREHOUSE_WIDTH_M = 60;
const WAREHOUSE_HEIGHT_M = 40;
const PIXELS_PER_METER = 20;

/**
 * PixiJS 캔버스 자리입니다. 1주차에 정적 맵 · 로봇 · 오버레이 레이어로 교체합니다.
 * 렌더 코드는 render/ 아래에만 둡니다 (apps/web/CLAUDE.md).
 */
export function FleetCanvas() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const app = new Application();
    let disposed = false;
    let ready = false;

    void app.init({ resizeTo: host, background: '#0b1220', antialias: true }).then(() => {
      ready = true;
      if (disposed) {
        app.destroy(true);
        return;
      }
      host.appendChild(app.canvas);
      app.stage.addChild(drawGrid(WAREHOUSE_WIDTH_M, WAREHOUSE_HEIGHT_M, PIXELS_PER_METER));
    });

    return () => {
      disposed = true;
      if (ready) app.destroy(true);
    };
  }, []);

  return <div ref={hostRef} className="absolute inset-0" />;
}

/** 1m 간격 격자를 그립니다. */
function drawGrid(widthM: number, heightM: number, scale: number): Graphics {
  const grid = new Graphics();
  for (let x = 0; x <= widthM; x += 1) {
    grid.moveTo(x * scale, 0).lineTo(x * scale, heightM * scale);
  }
  for (let y = 0; y <= heightM; y += 1) {
    grid.moveTo(0, y * scale).lineTo(widthM * scale, y * scale);
  }
  grid.stroke({ width: 1, color: 0x1e293b });
  return grid;
}
