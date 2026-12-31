import { Application, Container } from 'pixi.js';
import { useEffect, useRef } from 'react';
import { loadBundledMapV1, type WarehouseMapV1 } from '@/protocol/map';
import { MapCamera } from './camera';
import { FleetBuffer, createFleetSample } from './fleetBuffer';
import { countFleet, fleetStats, type FleetStats } from './fleetStats';
import { startFleetWorker } from './fleetWorker';
import { setMapController } from './mapController';
import { createMapBase, createRackFrames } from './mapLayer';
import { MAP_PALETTE, type MapPalette } from './palette';
import { RobotLayer, createRobotTextures } from './robotLayer';

/** 미리보기(목 데이터) 규모: 보유 1,000대 · 동시 운행 상한 100대 (설계서 6-6 기본값) */
const PREVIEW = { robotCount: 1000, activeCount: 100 };
/** 라이브 서버 WebSocket 주소 (.env의 VITE_WS_URL). 비어 있으면 미리보기 데이터만 씁니다 (정적 배포) */
const LIVE_URL = import.meta.env.VITE_WS_URL?.trim() || null;
/** 이 조작이 있으면 서버에 ACTIVE를 알립니다 (30분 무조작 종료 방지) */
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel'] as const;
/** React에 요약을 넘기는 주기 (설계서 8-1: 4Hz) */
const STATS_INTERVAL_MS = 250;
/** FPS · 수신량을 재는 구간 */
const RATE_WINDOW_MS = 1000;
/** 로컬 시계(epoch ms, 밀리초 아래까지) */
const wallClock = () => performance.timeOrigin + performance.now();

/**
 * 관제 맵 캔버스 (화면설계서 M01-3). 데이터는 fleet.worker가 받아(라이브 WebSocket, 없으면 미리보기 목 데이터) 디코딩해 넘깁니다.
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

/** 맵 · 로봇 레이어와 카메라를 붙이고 티커를 돌립니다. 해제 함수를 돌려줍니다. */
function mountScene(app: Application, map: WarehouseMapV1, palette: MapPalette): () => void {
  // 그리는 순서 = 의미: 바닥 · 선반 → 선반 아래 로봇(반투명) → 선반 틀 → 통로 위 로봇 (설계서 8-3)
  const world = new Container();
  const underRack = new Container();
  const aboveRack = new Container();
  world.addChild(createMapBase(map, palette), underRack, createRackFrames(map, palette), aboveRack);
  app.stage.addChild(world);

  const camera = new MapCamera(app, world, { width: map.width, height: map.height });
  const detachCamera = camera.attach();
  setMapController(camera);

  const buffer = new FleetBuffer();
  let sample = createFleetSample(PREVIEW.robotCount);
  const textures = createRobotTextures(app.renderer);
  const robots = new RobotLayer(map, textures, underRack, aboveRack);

  let nextStatsAt = 0;
  let windowStart = wallClock();
  let windowFrames = 0;
  let windowBytes = 0;
  let fps = 0;
  let bytesPerSec = 0;

  let source: FleetStats['source'] = 'preview';
  let maxActive = PREVIEW.activeCount;
  let stressMode = false;

  // 프레임은 Worker 메시지로 오고(티커와 무관), 티커는 그리는 순간 FleetBuffer에서 보간해 읽습니다.
  const worker = startFleetWorker(
    { liveUrl: LIVE_URL, ...PREVIEW },
    {
      onFrame(frame, bytes, receivedAtMs) {
        if (frame.count > sample.x.length) sample = createFleetSample(frame.count);
        buffer.push(frame, receivedAtMs);
        windowBytes += bytes;
      },
      onReset: () => buffer.clear(), // 오래된 스냅샷과 보간하지 않음
      onSource(info) {
        source = info.source;
        maxActive = info.maxActive;
        stressMode = info.stressMode;
      },
    },
  );
  const onActivity = () => worker.markActive();
  for (const type of ACTIVITY_EVENTS) window.addEventListener(type, onActivity, { passive: true });
  const onVisibility = () => {
    const visible = document.visibilityState === 'visible';
    if (visible) buffer.clear();
    worker.setVisible(visible);
  };
  document.addEventListener('visibilitychange', onVisibility);
  if (document.visibilityState !== 'visible') worker.setVisible(false);

  const tick = () => {
    const now = wallClock();
    const drawn = buffer.sample(now, sample);
    if (drawn) robots.update(sample);

    windowFrames++;
    if (now - windowStart >= RATE_WINDOW_MS) {
      const seconds = (now - windowStart) / 1000;
      fps = Math.round(windowFrames / seconds);
      bytesPerSec = windowBytes / seconds;
      windowStart = now;
      windowFrames = 0;
      windowBytes = 0;
    }
    if (drawn && now >= nextStatsAt) {
      nextStatsAt = now + STATS_INTERVAL_MS;
      fleetStats.publish({
        ...countFleet(sample, map),
        source,
        fps,
        staleMs: Math.round(sample.staleMs / 10) * 10,
        bytesPerSec: Math.round(bytesPerSec / 1024) * 1024,
        maxActive,
        stressMode,
      });
    }
  };
  app.ticker.add(tick);

  return () => {
    app.ticker.remove(tick);
    document.removeEventListener('visibilitychange', onVisibility);
    for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, onActivity);
    worker.stop();
    setMapController(null);
    detachCamera();
    fleetStats.reset();
    robots.destroy();
    textures.atlas.destroy(true);
  };
}
