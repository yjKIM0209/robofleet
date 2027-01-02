import type { Schemas } from '@/api/schema';
import { createRandom } from '@/lib/random';
import { isPocket, type WarehouseMapV1 } from '@/protocol/map';
import {
  FLAG_ALARM,
  FLAG_COMMAND,
  FLAG_LOADED,
  RobotStatusCode,
  encodeTelemetry,
  type RobotTelemetryInput,
} from '@/protocol/telemetry';

/**
 * 서버 없이 화면을 만들 때 쓰는 시드 고정 목 로봇 무리입니다.
 *
 * 실제 시뮬레이터(sim-core)가 아니라 맵 위를 무작위로 걷는 단순한 흉내지만, 화면이 검사하는 규칙은 지킵니다:
 * 일방통행 방향, 짐 실은 로봇은 선반 칸에 들어가지 않음, 한 칸에 로봇 1대, 포켓 칸(스테이션 · 충전소)에는 지나가지 않음.
 * 같은 시드면 같은 프레임이 나옵니다. 프레임은 서버와 같은 인코더(encodeTelemetry)로 만듭니다.
 */

export const MOCK_MODEL: Schemas['RobotModel'] = {
  name: 'AMR-S200',
  widthM: 0.6,
  lengthM: 0.9,
  maxPayloadKg: 200,
  maxSpeedMps: 1.5,
};

/** 2027-01-15 09:00 KST. 기본 시작 시각을 고정해 결과를 재현할 수 있게 합니다. 화면에서는 Date.now()를 넘깁니다. */
export const MOCK_START_TIME_MS = Date.UTC(2027, 0, 15, 0, 0, 0);

export type MockFleetOptions = {
  seed?: number;
  /** 보유 대수 (기본 1,000) */
  robotCount?: number;
  /** 운행 대수 = 동시 운행 상한 (기본 100) */
  activeCount?: number;
  /** 틱 0의 serverTimeMs */
  startTimeMs?: number;
};

export type MockFleet = {
  /** GET /robots 순서 (= 텔레메트리 robotIndex) */
  readonly robots: readonly Schemas['RobotSummary'][];
  readonly model: Schemas['RobotModel'];
  readonly activeCount: number;
  /** 현재 틱 번호 */
  tick(): number;
  /** 현재 틱의 serverTimeMs */
  timeMs(): number;
  /** 100ms(한 틱) 진행 */
  step(): void;
  /** 현재 스냅샷. 객체를 재사용하므로 다음 step() 전까지만 유효합니다 */
  telemetry(): readonly RobotTelemetryInput[];
  /** 현재 스냅샷을 바이너리 v1 프레임으로. serverTimeMs를 주면 그 시각을 헤더에 씁니다 (실시간 피드용) */
  frame(serverTimeMs?: number): ArrayBuffer;
  /** 로봇별 현재 노드와 예약한 다음 노드(-1 = 없음)의 복사본 (테스트 · 규칙 검사용) */
  nodes(): { node: Int32Array; target: Int32Array };
  /** 장애(ERROR) 로봇의 고장 부위, 아니면 null */
  faultOf(index: number): Schemas['FaultComponent'] | null;
  /** 원격 명령을 보낼 수 없는 이유 (보낼 수 있으면 null). 서버 시뮬레이터(Simulator.rejectReason)와 같은 문구 */
  commandRejectReason(index: number, type: Schemas['RobotCommandType']): string | null;
  /** 원격 명령 실행 (로봇이 받은 순간). 그사이 상태가 바뀌어 할 수 없으면 이유, 성공하면 null */
  executeCommand(index: number, type: Schemas['RobotCommandType']): string | null;
  /** 처리 중인 명령 표시 (텔레메트리 flags bit2) */
  markCommand(index: number, pending: boolean): void;
};

/** 미리보기에서 흉내 내지 않는 명령의 거부 사유 */
export const MOCK_RETURN_HOME_REFUSAL =
  '미리보기 데이터에서는 복귀를 흉내 내지 않습니다 (라이브 서버에서 동작합니다)';

const TICK_MS = 100;
const CHARGING_COUNT = 12;
const ERROR_COUNT = 3;
const OFFLINE_COUNT = 1;
const FIXED_COUNT = CHARGING_COUNT + ERROR_COUNT + OFFLINE_COUNT;
/** 이동 중 도착한 칸에서 적재 · 하역을 시작할 확률 */
const LOADING_CHANCE = 0.01;
const LOADING_TICKS = 30;
const DRAIN_EVERY_TICKS = 300;
const CHARGE_EVERY_TICKS = 20;
const LOW_BATTERY = 20;
const FAULT_COMPONENTS: readonly Schemas['FaultComponent'][] = [
  'LIDAR',
  'DRIVE_L',
  'DRIVE_R',
  'BUMPER',
  'BATTERY',
];

type Hop = { to: number; underRack: boolean };

export function robotCode(index: number): string {
  return `AMR-${String(index + 1).padStart(4, '0')}`;
}

export function createMockFleet(map: WarehouseMapV1, options: MockFleetOptions = {}): MockFleet {
  const seed = options.seed ?? 1;
  const robotCount = options.robotCount ?? 1000;
  const activeCount = options.activeCount ?? 100;
  const startTimeMs = options.startTimeMs ?? MOCK_START_TIME_MS;
  const rng = createRandom(seed);

  const parkable = map.nodes.filter((n) => n.type === 'RACK' && n.parkable).map((n) => n.id);
  const aisles = map.nodes.filter((n) => n.type === 'AISLE').map((n) => n.id);
  const parkedCount = robotCount - activeCount - CHARGING_COUNT;
  if (!Number.isInteger(robotCount) || robotCount < FIXED_COUNT + 1 || robotCount > 1000) {
    throw new RangeError(`robotCount는 ${FIXED_COUNT + 1}~1000이어야 합니다: ${robotCount}`);
  }
  if (!Number.isInteger(activeCount) || activeCount < 0 || activeCount > robotCount - FIXED_COUNT) {
    throw new RangeError(
      `activeCount는 0~${robotCount - FIXED_COUNT}이어야 합니다: ${activeCount}`,
    );
  }
  if (parkedCount > parkable.length || activeCount > aisles.length) {
    throw new RangeError('맵에 로봇을 놓을 칸이 부족합니다');
  }

  // 갈 수 있는 이웃 칸 (일방통행 방향 반영, 포켓 칸 제외)
  const hops: Hop[][] = map.nodes.map(() => []);
  for (const e of map.edges) {
    const underRack = e.kind === 'UNDER_RACK';
    if (!isPocket(map.nodes[e.to].type)) hops[e.from].push({ to: e.to, underRack });
    if (!e.oneway && !isPocket(map.nodes[e.from].type)) hops[e.to].push({ to: e.from, underRack });
  }

  const owner = new Int32Array(map.nodes.length).fill(-1);
  const node = new Int32Array(robotCount);
  const target = new Int32Array(robotCount).fill(-1);
  const prev = new Int32Array(robotCount).fill(-1);
  const progress = new Float32Array(robotCount);
  const heading = new Float32Array(robotCount);
  const battery = new Uint8Array(robotCount);
  const status = new Uint8Array(robotCount);
  const loaded = new Uint8Array(robotCount);
  const work = new Uint16Array(robotCount);
  const pausedFrom = new Uint8Array(robotCount);
  const commanding = new Uint8Array(robotCount);
  const fault: (Schemas['FaultComponent'] | null)[] = new Array<Schemas['FaultComponent'] | null>(
    robotCount,
  ).fill(null);

  const place = (i: number, at: number) => {
    node[i] = at;
    owner[at] = i;
    heading[i] = (rng.int(0, 3) * Math.PI) / 2 - Math.PI / 2;
  };

  // 배치: 0..active-1 운행, 그다음 충전 · 장애 · 통신 끊김, 나머지는 선반 아래 주차
  const aislePool = rng.shuffle([...aisles]);
  const rackPool = rng.shuffle([...parkable]);
  const chargerPool = rng.shuffle(map.chargers.map((c) => c.node));
  let i = 0;
  for (; i < activeCount; i++) {
    place(i, aislePool[i]);
    status[i] = RobotStatusCode.MOVING;
    loaded[i] = rng.chance(0.5) ? 1 : 0;
    battery[i] = rng.chance(0.05) ? rng.int(8, 19) : rng.int(30, 100);
  }
  for (let k = 0; k < CHARGING_COUNT; k++, i++) {
    place(i, chargerPool[k]);
    status[i] = RobotStatusCode.CHARGING;
    battery[i] = rng.int(15, 70);
  }
  let rack = 0;
  for (let k = 0; k < ERROR_COUNT; k++, i++) {
    place(i, rackPool[rack++]);
    status[i] = RobotStatusCode.ERROR;
    battery[i] = rng.int(30, 90);
    fault[i] = rng.pick(FAULT_COMPONENTS);
  }
  for (let k = 0; k < OFFLINE_COUNT; k++, i++) {
    place(i, rackPool[rack++]);
    status[i] = RobotStatusCode.OFFLINE;
    battery[i] = rng.int(30, 90);
  }
  for (; i < robotCount; i++) {
    place(i, rackPool[rack++]);
    status[i] = RobotStatusCode.IDLE;
    battery[i] = rng.int(40, 100);
  }

  const robots: Schemas['RobotSummary'][] = Array.from({ length: robotCount }, (_, k) => ({
    index: k,
    code: robotCode(k),
    model: MOCK_MODEL.name,
    homeNodeId: k >= activeCount + CHARGING_COUNT ? node[k] : null,
  }));

  const step = MOCK_MODEL.maxSpeedMps * (TICK_MS / 1000);
  let tick = 0;

  /** 다음 칸을 골라 예약합니다. 못 고르면 false. */
  const chooseNext = (r: number): boolean => {
    const free = hops[node[r]].filter((h) => owner[h.to] === -1 && !(loaded[r] && h.underRack));
    if (free.length === 0) return false;
    const forward = free.filter((h) => h.to !== prev[r]);
    const hop = rng.pick(forward.length > 0 ? forward : free);
    target[r] = hop.to;
    owner[hop.to] = r;
    const from = map.nodes[node[r]];
    const to = map.nodes[hop.to];
    heading[r] = Math.atan2(to.y - from.y, to.x - from.x);
    return true;
  };

  const moveActive = (r: number) => {
    if (status[r] === RobotStatusCode.PAUSED || status[r] === RobotStatusCode.ERROR) return;
    if (status[r] === RobotStatusCode.LOADING) {
      if (--work[r] === 0) {
        loaded[r] ^= 1;
        status[r] = RobotStatusCode.MOVING;
      }
      return;
    }
    if (target[r] === -1) {
      status[r] = chooseNext(r) ? RobotStatusCode.MOVING : RobotStatusCode.WAITING;
      return;
    }
    progress[r] += step;
    if (progress[r] < 1) return;
    // 도착: 떠난 칸을 풀고, 남은 이동량으로 바로 다음 칸을 고름
    const leftover = progress[r] - 1;
    owner[node[r]] = -1;
    prev[r] = node[r];
    node[r] = target[r];
    target[r] = -1;
    progress[r] = 0;
    if (map.nodes[node[r]].type === 'AISLE' && rng.chance(LOADING_CHANCE)) {
      status[r] = RobotStatusCode.LOADING;
      work[r] = LOADING_TICKS;
      return;
    }
    if (chooseNext(r)) {
      progress[r] = leftover;
      status[r] = RobotStatusCode.MOVING;
    } else {
      status[r] = RobotStatusCode.WAITING;
    }
  };

  const inputs: RobotTelemetryInput[] = robots.map((r) => ({
    robotIndex: r.index,
    x: 0,
    y: 0,
    headingRad: 0,
    battery: 0,
    status: 0,
    flags: 0,
  }));

  const telemetry = (): readonly RobotTelemetryInput[] => {
    for (let r = 0; r < robotCount; r++) {
      const at = map.nodes[node[r]];
      const input = inputs[r];
      if (target[r] === -1) {
        input.x = at.x;
        input.y = at.y;
      } else {
        const to = map.nodes[target[r]];
        input.x = at.x + (to.x - at.x) * progress[r];
        input.y = at.y + (to.y - at.y) * progress[r];
      }
      input.headingRad = heading[r];
      input.battery = battery[r];
      input.status = status[r];
      const alarm =
        status[r] === RobotStatusCode.ERROR ||
        (battery[r] < LOW_BATTERY && status[r] !== RobotStatusCode.CHARGING);
      input.flags =
        (loaded[r] ? FLAG_LOADED : 0) |
        (alarm ? FLAG_ALARM : 0) |
        (commanding[r] ? FLAG_COMMAND : 0);
    }
    return inputs;
  };

  const commandRejectReason = (r: number, type: Schemas['RobotCommandType']): string | null => {
    if (r < 0 || r >= robotCount) return '없는 로봇입니다';
    if (status[r] === RobotStatusCode.OFFLINE) return '통신이 끊긴 로봇입니다';
    switch (type) {
      case 'PAUSE':
        if (status[r] === RobotStatusCode.ERROR) return '장애 상태입니다. 리셋을 먼저 하세요';
        return status[r] === RobotStatusCode.PAUSED ? '이미 일시정지 상태입니다' : null;
      case 'RESUME':
        return status[r] === RobotStatusCode.PAUSED ? null : '일시정지 상태가 아닙니다';
      case 'RETURN_HOME':
        if (status[r] === RobotStatusCode.ERROR) return '장애 상태입니다. 리셋을 먼저 하세요';
        return MOCK_RETURN_HOME_REFUSAL;
      case 'RESET':
        return status[r] === RobotStatusCode.ERROR ? null : '장애 상태가 아닙니다';
    }
  };

  const executeCommand = (r: number, type: Schemas['RobotCommandType']): string | null => {
    const refused = commandRejectReason(r, type);
    if (refused !== null) return refused;
    switch (type) {
      case 'PAUSE':
        pausedFrom[r] = status[r];
        status[r] = RobotStatusCode.PAUSED;
        break;
      case 'RESUME':
        status[r] = pausedFrom[r];
        break;
      case 'RESET':
        fault[r] = null;
        status[r] = RobotStatusCode.IDLE;
        break;
      case 'RETURN_HOME':
        break; // commandRejectReason이 항상 거부
    }
    return null;
  };

  return {
    robots,
    model: MOCK_MODEL,
    activeCount,
    tick: () => tick,
    timeMs: () => startTimeMs + tick * TICK_MS,
    step() {
      tick++;
      for (let r = 0; r < activeCount; r++) {
        moveActive(r);
        if ((tick + r) % DRAIN_EVERY_TICKS === 0 && battery[r] > 5) battery[r]--;
      }
      for (let r = activeCount; r < activeCount + CHARGING_COUNT; r++) {
        if ((tick + r) % CHARGE_EVERY_TICKS === 0 && battery[r] < 100) battery[r]++;
      }
    },
    telemetry,
    frame: (serverTimeMs = startTimeMs + tick * TICK_MS) =>
      encodeTelemetry(tick, serverTimeMs, telemetry()),
    nodes: () => ({ node: node.slice(), target: target.slice() }),
    faultOf: (index) => fault[index] ?? null,
    commandRejectReason,
    executeCommand,
    markCommand(index, pending) {
      if (index >= 0 && index < robotCount) commanding[index] = pending ? 1 : 0;
    },
  };
}
