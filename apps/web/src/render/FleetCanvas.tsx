import { Application, Container } from 'pixi.js';
import { useEffect, useRef } from 'react';
import { createMockFeed } from '@/mock/feed';
import { loadBundledMapV1, type WarehouseMapV1 } from '@/protocol/map';
import { decodeTelemetry } from '@/protocol/telemetry';
import { FleetBuffer, createFleetSample } from './fleetBuffer';
import { createMapBase, createRackFrames } from './mapLayer';
import { MAP_PALETTE, type MapPalette } from './palette';
import { RobotLayer, createRobotTextures } from './robotLayer';

/** 맵 둘레 여백(m) */
const FIT_MARGIN_M = 1;
/** 로컬 시계(epoch ms, 밀리초 아래까지) */
const wallClock = () => performance.timeOrigin + performance.now();

/**
 * 관제 맵 캔버스 (화면설계서 M01-3). 지금은 목 데이터(미리보기)로 그리고, 이후 Worker · WebSocket으로 바꿉니다.
 * React는 캔버스 자리만 만들고, 텔레메트리는 React 상태를 거치지 않고 티커가 FleetBuffer에서 직접 읽어 그립니다.
 * StrictMode에서 effect가 두 번 실행돼도 PixiJS 앱이 하나만 남도록 생성 · 해제를 짝지어 둡니다.
 */
export function FleetCanvas() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const app = new Application();
    let disposed = false;
    let ready = false;
    let unmount: (() => void) | undefined;
    const palette = MAP_PALETTE.dark;

    const start = async () => {
      const mapPromise = loadBundledMapV1();
      await app.init({
        resizeTo: host,
        background: palette.floor,
        antialias: true,
        preference: 'webgl',
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      });
      ready = true;
      if (disposed) {
        app.destroy(true, { children: true, texture: true });
        return;
      }
      const map = await mapPromise;
      if (disposed) return; // 정리 함수가 이미 앱을 해제함
      host.appendChild(app.canvas);
      unmount = mountScene(app, map, palette);
    };
    start().catch((error: unknown) =>
      console.error('[FleetCanvas] 맵 화면을 시작하지 못했습니다', error),
    );

    return () => {
      disposed = true;
      unmount?.();
      if (ready) app.destroy(true, { children: true, texture: true });
    };
  }, []);

  return <div ref={hostRef} className="absolute inset-0" />;
}

/** 맵 · 로봇 레이어를 붙이고 티커를 돌립니다. 해제 함수를 돌려줍니다. */
function mountScene(app: Application, map: WarehouseMapV1, palette: MapPalette): () => void {
  // 그리는 순서 = 의미: 바닥 · 선반 → 선반 아래 로봇(반투명) → 선반 틀 → 통로 위 로봇 (설계서 8-3)
  const world = new Container();
  const underRack = new Container();
  const aboveRack = new Container();
  world.addChild(createMapBase(map, palette), underRack, createRackFrames(map, palette), aboveRack);
  app.stage.addChild(world);

  const fit = () => {
    const { width, height } = app.screen;
    const scale = Math.min(
      width / (map.width + FIT_MARGIN_M * 2),
      height / (map.height + FIT_MARGIN_M * 2),
    );
    world.scale.set(scale);
    world.position.set((width - map.width * scale) / 2, (height - map.height * scale) / 2);
  };
  fit();
  app.renderer.on('resize', fit);

  const feed = createMockFeed(map, { startTimeMs: wallClock() });
  const buffer = new FleetBuffer();
  const sample = createFleetSample(feed.robots.length);
  const textures = createRobotTextures(app.renderer);
  const robots = new RobotLayer(map, textures, underRack, aboveRack);

  const tick = () => {
    const now = wallClock();
    const { frames, resynced } = feed.poll(now);
    if (resynced) buffer.clear(); // 숨긴 탭이 다시 보임 — 오래된 스냅샷과 보간하지 않음
    for (const frame of frames) buffer.push(decodeTelemetry(frame), now);
    if (buffer.sample(now, sample)) robots.update(sample);
  };
  app.ticker.add(tick);

  return () => {
    app.ticker.remove(tick);
    app.renderer.off('resize', fit);
    robots.destroy();
    textures.atlas.destroy(true);
  };
}
