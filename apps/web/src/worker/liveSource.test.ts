import { describe, expect, it } from 'vitest';
import { encodeTelemetry } from '@/protocol/telemetry';
import {
  CLOSE_FULL,
  CLOSE_IDLE,
  LiveSource,
  RECONNECT_DELAYS_MS,
  type LiveDeps,
  type SocketLike,
} from './liveSource';
import type { FromWorker, LiveEndReason } from './messages';

class FakeSocket implements SocketLike {
  binaryType: BinaryType = 'blob';
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  readonly sent: unknown[] = [];
  closedWith: number | null = null;

  private opened = false;

  send(data: string) {
    // 브라우저 WebSocket처럼 연결 전에는 보낼 수 없음
    if (!this.opened) throw new DOMException('still connecting', 'InvalidStateError');
    this.sent.push(JSON.parse(data));
  }
  close(code?: number) {
    this.closedWith = code ?? 1000;
  }
  /** 서버 쪽 동작 */
  open() {
    this.opened = true;
    this.onopen?.(new Event('open'));
  }
  message(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
  hello(robotCount = 1000, maxActive = 100, stressMode = false, seq = 0) {
    const sim = { robotCount, maxActive, stressMode };
    const payload = { protocolVersion: 1, tickHz: 10, seq, sim };
    this.message(JSON.stringify({ type: 'HELLO', seq, ts: 1, payload }));
  }
  frame(tick: number) {
    const robots = [{ robotIndex: 0, x: 1, y: 2, headingRad: 0, battery: 80, status: 1, flags: 1 }];
    this.message(encodeTelemetry(tick, 1_000_000 + tick * 100, robots));
  }
  drop(code = 1006) {
    this.onclose?.({ code } as CloseEvent);
  }
}

function harness() {
  const posted: { message: FromWorker; transfer: ArrayBuffer[] }[] = [];
  const sockets: FakeSocket[] = [];
  const ends: LiveEndReason[] = [];
  let timer: { fn: () => void; ms: number } | null = null;
  const deps: LiveDeps = {
    post: (message, transfer = []) => posted.push({ message, transfer }),
    connect: () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    },
    setTimeout: (fn, ms) => (timer = { fn, ms }),
    clearTimeout: () => (timer = null),
    onEnd: (reason) => ends.push(reason),
  };
  return {
    deps,
    posted,
    ends,
    socket: () => sockets[sockets.length - 1],
    sockets,
    timer: () => timer,
    fire() {
      const t = timer;
      timer = null;
      t?.fn();
    },
    types: () => posted.map((p) => p.message.type),
  };
}

const URL = 'ws://localhost:18080/ws/fleet';

describe('라이브 데이터 원천 (protocol/ws-v1.md · 설계서 7-3)', () => {
  it('HELLO로 원천(로봇 수 · 운행 상한 · 부하 측정 모드)을 알리고, 바이너리 스냅샷을 디코딩해 배열을 복사 없이 넘긴다', () => {
    const h = harness();
    new LiveSource(URL, h.deps).start();
    const s = h.socket();
    expect(s.binaryType).toBe('arraybuffer');
    s.open();
    s.hello(2000, 80, true, 41);
    s.frame(5);
    expect(h.posted[0].message).toEqual({
      type: 'source',
      source: 'live',
      robotCount: 2000,
      maxActive: 80,
      stressMode: true,
      seq: 41,
    });
    const frame = h.posted[1];
    if (frame.message.type !== 'frame') throw new Error('frame 아님');
    expect(frame.message.frame).toMatchObject({ tick: 5, count: 1 });
    expect(frame.message.bytes).toBe(36);
    expect(frame.transfer).toHaveLength(7);
  });

  it('숨긴 탭: 서버에 VIEW를 알리고 최신 1개만 들고 있다가, 다시 보이면 reset 후 넘긴다', () => {
    const h = harness();
    const live = new LiveSource(URL, h.deps);
    live.start();
    const s = h.socket();
    s.open();
    s.hello();
    live.setVisible(false);
    s.frame(10);
    s.frame(20);
    expect(h.types()).toEqual(['source']);
    live.setVisible(true);
    expect(s.sent).toEqual([
      { type: 'VIEW', visible: false },
      { type: 'VIEW', visible: true },
    ]);
    expect(h.types()).toEqual(['source', 'reset', 'frame']);
    const last = h.posted[2].message;
    if (last.type !== 'frame') throw new Error('frame 아님');
    expect(last.frame.tick).toBe(20);
  });

  it('숨긴 채로 연결되면 접속 직후 VIEW false를 보내고, 조작 알림은 ACTIVE로 보낸다', () => {
    const h = harness();
    const live = new LiveSource(URL, h.deps);
    live.start();
    live.setVisible(false); // 아직 연결 전: 보내지 못함
    const s = h.socket();
    s.open();
    live.markActive();
    expect(s.sent).toEqual([{ type: 'VIEW', visible: false }, { type: 'ACTIVE' }]);
  });

  it('한 번도 연결되지 않으면(서버 없음) 바로 포기한다', () => {
    const h = harness();
    new LiveSource(URL, h.deps).start();
    h.socket().drop();
    expect(h.ends).toEqual(['unreachable']);
    expect(h.timer()).toBeNull();
  });

  it('연결된 뒤 끊기면 1 → 2 → 4 → 8 → 16초 간격으로 다섯 번 다시 연결하고, 그래도 안 되면 포기한다', () => {
    const h = harness();
    new LiveSource(URL, h.deps).start();
    h.socket().open();
    h.socket().hello();
    h.socket().drop();
    const delays: number[] = [];
    for (let i = 0; i < RECONNECT_DELAYS_MS.length; i++) {
      delays.push(h.timer()?.ms ?? -1);
      h.fire();
      h.socket().drop(); // 다시 연결 실패
    }
    expect(delays).toEqual([...RECONNECT_DELAYS_MS]);
    expect(h.sockets).toHaveLength(6);
    expect(h.ends).toEqual(['lost']);
  });

  it('다시 연결되면 reset을 보내고 실패 횟수를 처음부터 센다', () => {
    const h = harness();
    new LiveSource(URL, h.deps).start();
    h.socket().hello();
    h.socket().drop();
    h.fire();
    h.socket().drop();
    expect(h.timer()?.ms).toBe(2000);
    h.fire();
    h.socket().hello();
    expect(h.types()).toEqual(['source', 'reset', 'source']);
    h.socket().drop();
    expect(h.timer()?.ms).toBe(1000);
  });

  it('접속자 상한(4001) · 무조작(4002)으로 끊기면 다시 연결하지 않는다', () => {
    for (const [code, reason] of [
      [CLOSE_FULL, 'full'],
      [CLOSE_IDLE, 'idle'],
    ] as const) {
      const h = harness();
      new LiveSource(URL, h.deps).start();
      h.socket().hello();
      h.socket().drop(code);
      expect(h.ends).toEqual([reason]);
      expect(h.timer()).toBeNull();
    }
  });

  it('멈추면 연결을 닫고 이후 끊김 · 메시지를 무시한다', () => {
    const h = harness();
    const live = new LiveSource(URL, h.deps);
    live.start();
    const s = h.socket();
    s.hello();
    live.stop();
    expect(s.closedWith).toBe(1000);
    s.drop();
    expect(h.ends).toEqual([]);
    expect(h.timer()).toBeNull();
  });

  it('버전이 다른 스냅샷은 그리지 않고 오류를 한 번만 알린다', () => {
    const h = harness();
    new LiveSource(URL, h.deps).start();
    const s = h.socket();
    s.hello();
    const bad = new ArrayBuffer(20);
    s.message(bad);
    s.message(bad);
    expect(h.types()).toEqual(['source', 'error']);
  });

  it('알람 · 명령 이벤트는 해석하지 않고 순번과 함께 그대로 넘기고(숨긴 탭에서도), 모르는 이벤트 · 깨진 JSON은 버린다', () => {
    const h = harness();
    const live = new LiveSource(URL, h.deps);
    live.start();
    const s = h.socket();
    s.open();
    s.hello(1000, 100, false, 7);
    live.setVisible(false);
    const alarm = { id: 3, type: 'DEADLOCK', status: 'ACTIVE' };
    s.message(JSON.stringify({ type: 'ALARM_RAISED', seq: 8, ts: 2, payload: alarm }));
    const command = { id: 'c1', status: 'SENT' };
    s.message(JSON.stringify({ type: 'COMMAND_UPDATED', seq: 9, ts: 3, payload: command }));
    s.message(JSON.stringify({ type: 'MISSION_UPDATED', seq: 10, ts: 3, payload: {} }));
    s.message(JSON.stringify({ type: 'ALARM_UPDATED', seq: 'x', ts: 3, payload: alarm }));
    s.message('{not json');
    expect(h.posted.filter((p) => p.message.type === 'event').map((p) => p.message)).toEqual([
      { type: 'event', event: { type: 'ALARM_RAISED', seq: 8, ts: 2, payload: alarm } },
      { type: 'event', event: { type: 'COMMAND_UPDATED', seq: 9, ts: 3, payload: command } },
    ]);
  });
});
